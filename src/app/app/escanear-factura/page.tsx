"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Camera, Check, ChevronLeft, Loader2, ScanLine, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCOP, formatDate } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

type ScanState = "idle" | "scanning" | "reviewing" | "saving" | "done";

interface DetectedItem {
  productName: string;
  quantity: number;
  unitCost: number;
  expirationDate?: string;
}

interface PurchaseHistoryRow {
  id: string;
  supplierName: string;
  createdAt: string;
  itemCount: number;
  totalAmount: number;
}

type ProfileContext = { businessId: string };

export default function EscanearFacturaPage() {
  const supabase = useMemo(() => createClient(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [scanState, setScanState] = useState<ScanState>("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState("");
  const [invoiceDate, setInvoiceDate] = useState<string | null>(null);
  const [items, setItems] = useState<DetectedItem[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lastTotal, setLastTotal] = useState(0);

  const [purchases, setPurchases] = useState<PurchaseHistoryRow[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const getContext = useCallback(async (): Promise<ProfileContext> => {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("business_id")
      .eq("id", user.id)
      .single();
    if (profileError) throw profileError;
    if (!profile?.business_id) throw new Error("No encontramos un negocio asociado a tu usuario.");

    return { businessId: profile.business_id };
  }, [supabase]);

  const loadHistory = useCallback(async () => {
    try {
      const { businessId } = await getContext();
      const { data: purchaseRows, error: purchaseError } = await supabase
        .from("purchases")
        .select("id, supplier_name, created_at, total_amount")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (purchaseError) throw purchaseError;

      const ids = (purchaseRows ?? []).map((p) => p.id);
      const { data: detailRows } = ids.length
        ? await supabase.from("purchase_details").select("purchase_id").in("purchase_id", ids)
        : { data: [] as { purchase_id: string }[] };

      setPurchases(
        (purchaseRows ?? []).map((p) => ({
          id: p.id,
          supplierName: p.supplier_name,
          createdAt: p.created_at,
          totalAmount: Number(p.total_amount),
          itemCount: (detailRows ?? []).filter((d) => d.purchase_id === p.id).length,
        }))
      );
    } catch {
      // El historial es informativo — si falla, la pantalla de escaneo sigue funcionando.
    } finally {
      setHistoryLoaded(true);
    }
  }, [getContext, supabase]);

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLoaded]);

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanError(null);
    setPreviewUrl(URL.createObjectURL(file));
    setScanState("scanning");

    try {
      const formData = new FormData();
      formData.append("image", file);
      const response = await fetch("/api/scan-invoice", { method: "POST", body: formData });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || "No se pudo analizar la factura.");
      }

      setSupplierName(data.supplierName || "");
      setInvoiceDate(data.invoiceDate ?? null);
      setItems(data.items ?? []);
      setScanState("reviewing");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "No se pudo analizar la factura.");
      setScanState("idle");
    } finally {
      e.target.value = "";
    }
  }

  function updateItem(index: number, patch: Partial<DetectedItem>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  const invoiceTotal = items.reduce((acc, it) => acc + it.quantity * it.unitCost, 0);

  async function handleConfirm() {
    setScanState("saving");
    setScanError(null);
    try {
      const { businessId } = await getContext();

      // 1) Registrar la compra.
      const { data: purchaseRow, error: purchaseError } = await supabase
        .from("purchases")
        .insert({
          business_id: businessId,
          supplier_name: supplierName || "Proveedor sin identificar",
          total_amount: invoiceTotal,
          date: invoiceDate,
          status: "completed",
        })
        .select()
        .single();
      if (purchaseError) throw purchaseError;

      // 2) Registrar el detalle de la compra.
      if (items.length > 0) {
        const { error: detailsError } = await supabase.from("purchase_details").insert(
          items.map((it) => ({
            business_id: businessId,
            purchase_id: purchaseRow.id,
            product_name: it.productName,
            quantity: it.quantity,
            unit_cost: it.unitCost,
            subtotal: it.quantity * it.unitCost,
          }))
        );
        if (detailsError) throw detailsError;
      }

      // 3) Sumar stock a productos existentes (por nombre) o crearlos si no existen.
      const { data: existingProducts } = await supabase
        .from("products")
        .select("id, name, price, cost, stock")
        .eq("business_id", businessId);

      for (const item of items) {
        const existing = existingProducts?.find((p) => p.name.toLowerCase() === item.productName.toLowerCase());
        if (existing) {
          await supabase
            .from("products")
            .update({
              stock: (existing.stock ?? 0) + item.quantity,
              cost: item.unitCost,
            })
            .eq("id", existing.id);
        } else {
          await supabase.from("products").insert({
            business_id: businessId,
            name: item.productName,
            category: "Sin categoría",
            cost: item.unitCost,
            price: item.unitCost, // sin margen todavía — ajústalo desde Inventario
            stock: item.quantity,
            min_stock: Math.max(5, Math.round(item.quantity * 0.2)),
          });
        }
      }

      setLastTotal(invoiceTotal);
      setScanState("done");
      setHistoryLoaded(false);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "No se pudo guardar la compra.");
      setScanState("reviewing");
    }
  }

  function reset() {
    setScanState("idle");
    setPreviewUrl(null);
    setSupplierName("");
    setInvoiceDate(null);
    setItems([]);
    setScanError(null);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex items-center gap-2">
        <Link href="/app/mobile" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 md:hidden">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-ink-900">Compras y Escáner de Facturas</h1>
          <p className="text-xs text-ink-400">Toma o sube la foto de una factura — la IA la lee por ti</p>
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelected} />

      <Card className="mb-6">
        <CardContent className="p-6">
          {scanState === "idle" && (
            <div className="flex flex-col items-center rounded-xl border-2 border-dashed border-ink-200 px-6 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <Camera className="h-6 w-6" />
              </div>
              <p className="mt-4 text-sm font-semibold text-ink-800">Sube la foto de la factura de tu proveedor</p>
              <p className="mt-1 max-w-sm text-xs text-ink-400">
                La IA (Google Gemini) detecta el proveedor, los productos, cantidades y costos automáticamente.
              </p>
              {scanError && (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-danger-600">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {scanError}
                </p>
              )}
              <Button className="mt-5" size="lg" onClick={openFilePicker}>
                <Upload className="h-4 w-4" />
                Subir o tomar foto de la factura
              </Button>
            </div>
          )}

          {scanState === "scanning" && (
            <div className="flex flex-col items-center px-6 py-10">
              {previewUrl && (
                <div className="relative mb-4 h-40 w-32 overflow-hidden rounded-xl border border-ink-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewUrl} alt="Factura" className="h-full w-full object-cover" />
                  <div className="absolute inset-x-0 h-1 animate-scan-sweep bg-brand-500/70" />
                </div>
              )}
              <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
              <p className="mt-3 text-sm font-semibold text-ink-800">Analizando factura con IA…</p>
              <p className="mt-1 text-xs text-ink-400">Puede tardar unos segundos según el tamaño de la foto.</p>
            </div>
          )}

          {scanState === "reviewing" && (
            <div>
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="supplier">Proveedor</Label>
                  <Input id="supplier" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-date">Fecha de la factura</Label>
                  <Input id="invoice-date" type="date" value={invoiceDate ?? ""} onChange={(e) => setInvoiceDate(e.target.value || null)} />
                </div>
              </div>

              <p className="mb-2 text-xs font-semibold uppercase text-ink-400">
                Productos detectados — revisa y corrige antes de confirmar
              </p>
              <div className="space-y-2">
                {items.length === 0 && (
                  <p className="rounded-xl bg-warning-50 px-3.5 py-3 text-sm text-warning-600">
                    La IA no detectó productos en esta imagen. Puedes cancelar e intentar con una foto más clara.
                  </p>
                )}
                {items.map((item, i) => (
                  <div key={i} className="grid grid-cols-12 items-center gap-2 rounded-xl bg-ink-50 px-3 py-2.5 text-sm">
                    <Input
                      className="col-span-5 h-9"
                      value={item.productName}
                      onChange={(e) => updateItem(i, { productName: e.target.value })}
                    />
                    <Input
                      className="col-span-2 h-9"
                      inputMode="numeric"
                      value={item.quantity}
                      onChange={(e) => updateItem(i, { quantity: Number(e.target.value) || 0 })}
                    />
                    <Input
                      className="col-span-3 h-9"
                      inputMode="numeric"
                      value={item.unitCost}
                      onChange={(e) => updateItem(i, { unitCost: Number(e.target.value) || 0 })}
                    />
                    <p className="col-span-1 text-right text-xs font-semibold text-ink-700">
                      {formatCOP(item.quantity * item.unitCost)}
                    </p>
                    <button onClick={() => removeItem(i)} className="col-span-1 text-right text-xs text-danger-500">
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-between border-t border-ink-100 pt-3 text-base font-bold text-ink-900">
                <span>Total factura</span>
                <span>{formatCOP(invoiceTotal)}</span>
              </div>
              {scanError && <p className="mt-3 text-sm text-danger-600">{scanError}</p>}
              <div className="mt-5 flex gap-3">
                <Button variant="outline" className="flex-1" onClick={reset}>
                  Cancelar
                </Button>
                <Button className="flex-1" onClick={handleConfirm} disabled={items.length === 0}>
                  Confirmar y Agregar
                </Button>
              </div>
            </div>
          )}

          {scanState === "saving" && (
            <div className="flex flex-col items-center px-6 py-10">
              <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
              <p className="mt-3 text-sm font-semibold text-ink-800">Guardando en tu inventario…</p>
            </div>
          )}

          {scanState === "done" && (
            <div className="flex flex-col items-center px-6 py-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-600">
                <Check className="h-6 w-6" />
              </div>
              <p className="mt-4 text-sm font-semibold text-ink-800">Inventario actualizado</p>
              <p className="mt-1 text-sm text-ink-500">
                Se sumaron los productos al stock y se registró una compra de {formatCOP(lastTotal)}.
              </p>
              <Button className="mt-5" variant="outline" onClick={reset}>
                <ScanLine className="h-4 w-4" />
                Escanear otra factura
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historial de Compras</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proveedor</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Ítems</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchases.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-ink-400">
                    Aún no hay compras registradas.
                  </TableCell>
                </TableRow>
              )}
              {purchases.map((purchase) => (
                <TableRow key={purchase.id}>
                  <TableCell className="font-medium text-ink-800">{purchase.supplierName}</TableCell>
                  <TableCell>{formatDate(purchase.createdAt)}</TableCell>
                  <TableCell>{purchase.itemCount}</TableCell>
                  <TableCell className="text-right font-semibold">{formatCOP(purchase.totalAmount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
