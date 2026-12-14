"use client";

import { useRef, useState } from "react";
import Papa from "papaparse";
import { unzip, type UnzipFileInfo, type Unzipped } from "fflate";
import { AlertCircle, CheckCircle2, Download, FileArchive, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createClient } from "@/utils/supabase/client";

const BUCKET = "product-images";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_MANIFEST_SIZE = 1024 * 1024;
const MAX_ARCHIVE_SIZE = 100 * 1024 * 1024;
const MAX_BATCH_IMAGE_SIZE = 100 * 1024 * 1024;

type ManifestRow = {
  line: number;
  sku: string;
  name: string;
  filename: string;
  filenameKey: string | null;
};

type RowFailure = {
  line: number;
  product: string;
  message: string;
};

type BatchSummary = {
  updated: number;
  failures: RowFailure[];
};

function normalizeHeader(value: string): string {
  return value
    .trim()
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeArchivePath(value: string): string | null {
  const path = value.replace(/\\/g, "/").replace(/^\.\/+/, "");
  const segments = path.split("/");
  if (!path || path.startsWith("/") || segments.some((segment) => !segment || segment === "..")) {
    return null;
  }
  return path.toLowerCase();
}

function extractZip(data: Uint8Array, filter: (file: UnzipFileInfo) => boolean): Promise<Unzipped> {
  return new Promise((resolve, reject) => {
    unzip(data, { filter }, (error, files) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(files);
    });
  });
}

function imageMimeType(filename: string, data: Uint8Array): string | null {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") {
    return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff ? "image/jpeg" : null;
  }
  if (extension === "png") {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return signature.every((byte, index) => data[index] === byte) ? "image/png" : null;
  }
  if (extension === "webp") {
    const riff = String.fromCharCode(...data.slice(0, 4));
    const webp = String.fromCharCode(...data.slice(8, 12));
    return riff === "RIFF" && webp === "WEBP" ? "image/webp" : null;
  }
  return null;
}

function getArchiveEntry<T>(entries: Record<string, T>, normalizedPath: string): T | undefined {
  const entryName = Object.keys(entries).find((name) => normalizeArchivePath(name) === normalizedPath);
  return entryName ? entries[entryName] : undefined;
}

function downloadManifestTemplate() {
  const content = [
    "sku,name,filename",
    "REEMPLAZAR-SKU,,imagenes/producto-sku.jpg",
    ',Nombre exacto del producto,imagenes/producto-sin-sku.png',
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "manifest.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BulkProductImageUpload({
  businessId,
  onImagesUploaded,
}: {
  businessId: string;
  onImagesUploaded: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [summary, setSummary] = useState<BatchSummary | null>(null);

  async function processArchive(file: File) {
    setErrorMessage("");
    setSummary(null);
    setProgress("");

    if (!file.name.toLowerCase().endsWith(".zip")) {
      setErrorMessage("Selecciona un archivo .zip.");
      return;
    }
    if (file.size > MAX_ARCHIVE_SIZE) {
      setErrorMessage("El ZIP no puede superar los 100 MB.");
      return;
    }

    setIsProcessing(true);
    try {
      const archiveData = new Uint8Array(await file.arrayBuffer());
      let manifestTooLarge = false;
      let unsupportedManifestCompression = false;
      const manifestArchive = await extractZip(archiveData, (entry) => {
        if (normalizeArchivePath(entry.name) !== "manifest.csv") return false;
        if (entry.originalSize > MAX_MANIFEST_SIZE) {
          manifestTooLarge = true;
          return false;
        }
        if (entry.compression !== 0 && entry.compression !== 8) {
          unsupportedManifestCompression = true;
          return false;
        }
        return true;
      });

      const manifestBytes = getArchiveEntry(manifestArchive, "manifest.csv");
      if (!manifestBytes) {
        if (manifestTooLarge) throw new Error("manifest.csv supera el límite de 1 MB.");
        if (unsupportedManifestCompression) throw new Error("manifest.csv usa una compresión ZIP no compatible.");
        throw new Error("El ZIP debe incluir manifest.csv en la raíz.");
      }

      const parsed = Papa.parse<Record<string, string>>(new TextDecoder().decode(manifestBytes), {
        header: true,
        skipEmptyLines: true,
        transformHeader: normalizeHeader,
      });
      const headers = parsed.meta.fields ?? [];
      if (!headers.includes("filename") || (!headers.includes("sku") && !headers.includes("name"))) {
        throw new Error("manifest.csv debe tener filename y al menos una columna sku o name.");
      }
      if (parsed.data.length === 0) throw new Error("manifest.csv no contiene filas de productos.");

      const failures: RowFailure[] = parsed.errors.map((parseError) => ({
        line: (parseError.row ?? 0) + 2,
        product: "manifest.csv",
        message: parseError.message,
      }));
      const rows: ManifestRow[] = parsed.data.map((record, index) => {
        const sku = String(record.sku ?? "").trim();
        const name = String(record.name ?? "").trim();
        const filename = String(record.filename ?? "").trim();
        return {
          line: index + 2,
          sku,
          name,
          filename,
          filenameKey: filename ? normalizeArchivePath(filename) : null,
        };
      });

      const requestedFiles = new Set<string>();
      const processableRows: ManifestRow[] = [];
      for (const row of rows) {
        const productKey = row.sku || row.name;
        if (!productKey) {
          failures.push({ line: row.line, product: "—", message: "Indica un SKU o el nombre exacto del producto." });
          continue;
        }
        if (!row.filenameKey) {
          failures.push({ line: row.line, product: productKey, message: "filename está vacío o contiene una ruta no permitida." });
          continue;
        }
        if (!/\.(jpe?g|png|webp)$/i.test(row.filenameKey)) {
          failures.push({ line: row.line, product: productKey, message: "Formato no permitido; usa JPG, PNG o WebP." });
          continue;
        }
        requestedFiles.add(row.filenameKey);
        processableRows.push(row);
      }

      const oversizedFiles = new Set<string>();
      const batchLimitFiles = new Set<string>();
      const unsupportedImageCompression = new Set<string>();
      let totalExtractedBytes = 0;
      const imageArchive = await extractZip(archiveData, (entry) => {
        const path = normalizeArchivePath(entry.name);
        if (!path || !requestedFiles.has(path)) return false;
        if (entry.compression !== 0 && entry.compression !== 8) {
          unsupportedImageCompression.add(path);
          return false;
        }
        if (entry.originalSize > MAX_IMAGE_SIZE) {
          oversizedFiles.add(path);
          return false;
        }
        if (totalExtractedBytes + entry.originalSize > MAX_BATCH_IMAGE_SIZE) {
          batchLimitFiles.add(path);
          return false;
        }
        totalExtractedBytes += entry.originalSize;
        return true;
      });

      const supabase = createClient();
      let updated = 0;
      for (let index = 0; index < processableRows.length; index += 1) {
        const row = processableRows[index];
        const productKey = row.sku || row.name;
        setProgress(`Procesando ${index + 1} de ${processableRows.length}: ${productKey}`);

        try {
          const imageData = getArchiveEntry(imageArchive, row.filenameKey!);
          if (!imageData) {
            if (oversizedFiles.has(row.filenameKey!)) {
              throw new Error("La imagen supera el límite de 5 MB.");
            }
            if (batchLimitFiles.has(row.filenameKey!)) {
              throw new Error("El lote supera el límite total descomprimido de 100 MB.");
            }
            if (unsupportedImageCompression.has(row.filenameKey!)) {
              throw new Error("El archivo usa una compresión ZIP no compatible.");
            }
            throw new Error(`No se encontró "${row.filename}" dentro del ZIP.`);
          }

          const mimeType = imageMimeType(row.filename, imageData);
          if (!mimeType) throw new Error("El contenido no coincide con una imagen JPG, PNG o WebP válida.");
          if (imageData.byteLength > MAX_IMAGE_SIZE) throw new Error("La imagen supera el límite de 5 MB.");

          let productQuery = supabase
            .from("products")
            .select("id, sku, name")
            .eq("business_id", businessId);
          productQuery = row.sku
            ? productQuery.eq("sku", row.sku)
            : productQuery.eq("name", row.name);

          const { data: product, error: productError } = await productQuery.maybeSingle();
          if (productError) {
            throw new Error(`No se pudo buscar el producto: ${productError.message}`);
          }
          if (!product) {
            throw new Error(`No se encontró ${row.sku ? `el SKU "${row.sku}"` : `el producto "${row.name}"`} en este negocio.`);
          }

          const extension = row.filename.split(".").pop()!.toLowerCase();
          const storagePath = `${businessId}/${product.id}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await supabase.storage.from(BUCKET).upload(
            storagePath,
            new Blob([imageData], { type: mimeType }),
            { cacheControl: "3600", contentType: mimeType, upsert: false }
          );
          if (uploadError) throw new Error(`No se pudo subir la imagen: ${uploadError.message}`);

          const { data: publicUrl } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
          const { error: updateError } = await supabase
            .from("products")
            .update({ image_url: publicUrl.publicUrl })
            .eq("id", product.id)
            .eq("business_id", businessId)
            .select("id")
            .single();

          if (updateError) {
            const { error: cleanupError } = await supabase.storage.from(BUCKET).remove([storagePath]);
            const cleanupNote = cleanupError ? ` No se pudo retirar el archivo temporal: ${cleanupError.message}` : "";
            throw new Error(`No se pudo actualizar el producto: ${updateError.message}.${cleanupNote}`);
          }
          updated += 1;
        } catch (error) {
          failures.push({
            line: row.line,
            product: productKey,
            message: error instanceof Error ? error.message : "Error desconocido al procesar esta fila.",
          });
        }
      }

      setSummary({ updated, failures });
      setProgress("");
      if (updated > 0) onImagesUploaded();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No se pudo procesar el archivo ZIP.");
      setProgress("");
    } finally {
      setIsProcessing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isProcessing) setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="gap-2">
          <FileArchive className="h-4 w-4" />
          Cargar imágenes en lote
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Carga masiva de imágenes</DialogTitle>
        <DialogDescription>
          Sube un ZIP con manifest.csv en la raíz y las imágenes indicadas. Cada imagen puede pesar hasta 5 MB; el lote admite
          hasta 100 MB descomprimidos.
        </DialogDescription>

        <div className="mt-4 space-y-4">
          <Button type="button" variant="outline" onClick={downloadManifestTemplate}>
            <Download className="h-4 w-4" />
            Descargar plantilla manifest.csv
          </Button>

          <div className="rounded-xl border border-ink-100 bg-ink-50 p-3 text-xs text-ink-600">
            <p className="font-semibold text-ink-800">Columnas</p>
            <p className="mt-1">
              Usa sku o name, junto con filename. Si llenas sku, se busca por SKU; si no, se usa el nombre exacto. Los archivos
              deben ser JPG, PNG o WebP.
            </p>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            disabled={isProcessing}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void processArchive(file);
            }}
          />
          <Button type="button" onClick={() => inputRef.current?.click()} disabled={isProcessing}>
            {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {isProcessing ? "Procesando ZIP…" : "Seleccionar archivo ZIP"}
          </Button>

          {progress && <p className="text-sm text-ink-500">{progress}</p>}
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-danger-200 bg-danger-50 px-3 py-2 text-sm text-danger-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {summary && (
            <div className="space-y-3 rounded-xl border border-ink-100 bg-white p-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-800">
                {summary.failures.length === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-success-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-warning-600" />
                )}
                {summary.updated} producto(s) actualizado(s); {summary.failures.length} fila(s) con error.
              </p>
              {summary.failures.length > 0 && (
                <ul className="max-h-56 space-y-2 overflow-y-auto text-xs text-danger-700">
                  {summary.failures.map((failure, index) => (
                    <li key={`${failure.line}-${failure.product}-${index}`}>
                      Fila {failure.line} · {failure.product}: {failure.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
