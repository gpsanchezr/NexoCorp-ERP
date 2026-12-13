import { NextResponse } from "next/server";

// -----------------------------------------------------------------------------
// Escáner de Facturas — extracción real con Google Gemini Vision (free tier).
//
// IMPORTANTE sobre el nombre del modelo: Google renombra y retira modelos de
// Gemini cada pocas semanas (gemini-1.5-flash y gemini-2.0-flash ya están
// retirados; gemini-2.5-flash se apaga el 16 de octubre de 2026). Por eso el
// modelo NO está fijo en el código — se lee de GEMINI_MODEL y cae a un valor
// por defecto razonable a la fecha de esta entrega. Antes de depender de esto
// en producción, confirma el nombre vigente en:
//   https://ai.google.dev/gemini-api/docs/models
//   https://ai.google.dev/gemini-api/docs/deprecations
// y actualiza GEMINI_MODEL en tu .env.local si hace falta — no necesitas
// tocar este archivo para cambiar de modelo.
// -----------------------------------------------------------------------------

const DEFAULT_MODEL = "gemini-3.5-flash";
const GEMINI_ENDPOINT = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const EXTRACTION_PROMPT = `Eres un asistente que lee facturas de proveedores para un sistema de inventario colombiano.
Analiza la imagen de la factura y devuelve ÚNICAMENTE un JSON (sin texto adicional, sin markdown, sin \`\`\`) con esta forma exacta:

{
  "supplierName": string,
  "invoiceDate": string | null,   // formato AAAA-MM-DD si es legible, si no null
  "items": [
    { "productName": string, "quantity": number, "unitCost": number, "expirationDate": string | null }
  ]
}

Reglas:
- "unitCost" es el costo unitario en pesos colombianos (COP), como número sin símbolos ($, puntos de miles, comas). Si la factura solo trae el subtotal de la línea, divide entre la cantidad.
- Si no puedes leer con certeza una fecha de vencimiento para un producto, usa null — no inventes fechas.
- Si un campo no es legible, usa tu mejor estimación razonable a partir del contexto de la factura; nunca inventes proveedores o productos que no aparezcan en la imagen.
- Si la imagen no parece una factura o no se puede leer, devuelve { "supplierName": "", "invoiceDate": null, "items": [] }.`;

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

interface ExtractedItem {
  productName: string;
  quantity: number;
  unitCost: number;
  expirationDate: string | null;
}

interface ExtractedInvoice {
  supplierName: string;
  invoiceDate: string | null;
  items: ExtractedItem[];
}

function isValidExtraction(value: unknown): value is ExtractedInvoice {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (typeof v.supplierName !== "string") return false;
  if (!Array.isArray(v.items)) return false;
  return v.items.every(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof (item as ExtractedItem).productName === "string" &&
      typeof (item as ExtractedItem).quantity === "number" &&
      typeof (item as ExtractedItem).unitCost === "number"
  );
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY no está configurada en el servidor. Agrégala a .env.local y reinicia." },
      { status: 500 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No se recibió ninguna imagen." }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "El archivo debe ser una imagen (foto de la factura)." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const base64Image = bytes.toString("base64");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const parts: GeminiPart[] = [
    { text: EXTRACTION_PROMPT },
    { inlineData: { mimeType: file.type, data: base64Image } },
  ];

  let geminiResponse: Response;
  try {
    geminiResponse = await fetch(GEMINI_ENDPOINT(model), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      }),
    });
  } catch {
    return NextResponse.json(
      { error: "No se pudo contactar la API de Gemini. Revisa tu conexión e inténtalo de nuevo." },
      { status: 502 }
    );
  }

  if (!geminiResponse.ok) {
    const status = geminiResponse.status;
    const bodyText = await geminiResponse.text().catch(() => "");
    if (status === 404) {
      return NextResponse.json(
        {
          error: `El modelo "${model}" no existe o fue retirado. Revisa https://ai.google.dev/gemini-api/docs/models y actualiza GEMINI_MODEL en .env.local.`,
        },
        { status: 502 }
      );
    }
    if (status === 429) {
      return NextResponse.json(
        { error: "Se alcanzó el límite gratuito de solicitudes a Gemini por ahora. Espera un minuto e inténtalo de nuevo." },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: `Gemini respondió con un error (${status}). ${bodyText.slice(0, 300)}` },
      { status: 502 }
    );
  }

  const payload = await geminiResponse.json();
  const rawText: string | undefined = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    return NextResponse.json({ error: "Gemini no devolvió contenido legible para esta imagen." }, { status: 502 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "La respuesta de Gemini no vino en el formato JSON esperado. Intenta con una foto más clara." },
      { status: 502 }
    );
  }

  if (!isValidExtraction(parsed)) {
    return NextResponse.json({ error: "La extracción no tiene la forma esperada (proveedor/productos)." }, { status: 502 });
  }

  return NextResponse.json({
    supplierName: parsed.supplierName || "Proveedor sin identificar",
    invoiceDate: parsed.invoiceDate,
    items: parsed.items.map((item) => ({
      productName: item.productName,
      quantity: Math.max(1, Math.round(item.quantity) || 1),
      unitCost: Math.max(0, item.unitCost || 0),
      expirationDate: item.expirationDate || undefined,
    })),
  });
}
