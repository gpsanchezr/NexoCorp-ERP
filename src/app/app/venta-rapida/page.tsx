"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Loader2, Minus, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReceiptView } from "@/components/shared/receipt-view";
import { calcSaleTotals, formatCOP } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import type { DiscountType, Sale } from "@/lib/types";

// Misma forma defensiva que stock/page.tsx — el esquema tiene dos
// generaciones de nombres de columna conviviendo (ver supabase/migrations/
// 20260920_consolidate_schema.sql), así que leemos cualquiera de las dos.
type ProductRow = {
  id: string;
  name: string;
  category: string | null;
  price?: number | null;
  sale_price?: number | null;
  stock?: number | null;
  stock_quantity?: number | null;
};

type Product = { id: string; name: string; category: string; salePrice: number; stockQuantity: number };
type CartLine = { product: Product; quantity: number };
type Step = "carrito" | "cliente" | "recibo";
type ProfileContext = { businessId: string; businessName: string; whatsappNumber: string; city: string };
type SaleCustomer = { id: string; full_name: string; phone: string | null; email: string | null };

function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    category: row.category || "Sin categoría",
    salePrice: Number(row.price ?? row.sale_price ?? 0),
    stockQuantity: Number(row.stock ?? row.stock_quantity ?? 0),
  };
}

export default function VentaRapidaPage() {
  const supabase = useMemo(() => createClient(), []);

  const [context, setContext] = useState<ProfileContext | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>("carrito");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>("none");
  const [discountValue, setDiscountValue] = useState("");
  const [amountReceived, setAmountReceived] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("business_id, businesses(name, whatsapp_number, city)")
        .eq("id", user.id)
        .single();
      if (profileError) throw profileError;
      const businessId = profile?.business_id;
      if (!businessId) throw new Error("No encontramos un negocio asociado a tu usuario.");

      const business = profile.businesses as unknown as { name?: string; whatsapp_number?: string; city?: string } | null;
      setContext({
        businessId,
        businessName: business?.name || "Tu negocio",
        whatsappNumber: business?.whatsapp_number || "",
        city: business?.city || "",
      });

      const { data: productRows, error: productsError } = await supabase
        .from("products")
        .select("id, name, category, price, sale_price, stock, stock_quantity")
        .eq("business_id", businessId)
        .order("name", { ascending: true });
      if (productsError) throw productsError;
      setProducts((productRows ?? []).map(mapProduct));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "No se pudo cargar el inventario.");
    }
  }, [supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const results = useMemo(() => {
    if (!query.trim()) return products.slice(0, 8);
    const q = query.trim().toLowerCase();
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)).slice(0, 8);
  }, [products, query]);

  const totals = useMemo(
    () => calcSaleTotals(cart.map((l) => ({ quantity: l.quantity, unitPrice: l.product.salePrice })), discountType, Number(discountValue) || 0),
    [cart, discountType, discountValue]
  );

  const change = Math.max((Number(amountReceived) || 0) - totals.total, 0);

  function addToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stockQuantity) return prev;
        return prev.map((l) => (l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      if (product.stockQuantity <= 0) return prev;
      return [...prev, { product, quantity: 1 }];
    });
  }

  function changeQuantity(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) =>
          l.product.id === productId
            ? { ...l, quantity: Math.max(0, Math.min(l.quantity + delta, l.product.stockQuantity)) }
            : l
        )
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(productId: string) {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  }

  async function findOrCreateCustomer(businessId: string): Promise<SaleCustomer | null> {
    const fullName = customerName.trim();
    const phone = customerPhone.trim();
    const email = customerEmail.trim();

    if (phone) {
      const { data: existing, error } = await supabase
        .from("customers")
        .select("id, full_name, phone, email")
        .eq("business_id", businessId)
        .eq("phone", phone)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (existing) return existing;
    }

    if (email) {
      const { data: existing, error } = await supabase
        .from("customers")
        .select("id, full_name, phone, email")
        .eq("business_id", businessId)
        .eq("email", email)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (existing) return existing;
    }

    if (!fullName) return null;

    const { data: created, error } = await supabase
      .from("customers")
      .insert({
        business_id: businessId,
        full_name: fullName,
        phone: phone || null,
        email: email || null,
      })
      .select("id, full_name, phone, email")
      .single();
    if (error) throw error;
    return created;
  }

  async function handleFinalize() {
    if (!context) return;
    setFinalizing(true);
    setFinalizeError(null);
    try {
      const customer = await findOrCreateCustomer(context.businessId);

      const itemsPayload = cart.map((l) => ({
        product_id: l.product.id,
        product_name: l.product.name,
        quantity: l.quantity,
        unit_price: l.product.salePrice,
        subtotal: l.quantity * l.product.salePrice,
      }));

      // Una sola llamada RPC — la venta, sus ítems, el descuento de stock y
      // el acumulado DIAN pasan o fallan juntos (ver supabase/migrations/
      // 20260921_atomic_sale_transaction.sql). Nada de venta huérfana si
      // algo falla a mitad de camino.
      const { data: rpcRows, error: rpcError } = await supabase.rpc("register_sale_transaction", {
        p_business_id: context.businessId,
        p_customer_id: customer?.id ?? null,
        p_discount_type: discountType,
        p_discount_value: Number(discountValue) || 0,
        p_subtotal: totals.subtotal,
        p_total_amount: totals.total,
        p_created_offline: !navigator.onLine,
        p_items: itemsPayload,
      });
      if (rpcError) throw rpcError;
      const saleRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!saleRow) throw new Error("La venta no devolvió confirmación del servidor.");

      const sale: Sale = {
        id: saleRow.id,
        businessId: context.businessId,
        receiptNumber: saleRow.receipt_number,
        customerId: customer?.id,
        customer: customer
          ? {
              name: customer.full_name,
              phone: customer.phone ?? undefined,
              email: customer.email ?? undefined,
            }
          : undefined,
        items: cart.map((l, i) => ({
          id: `${saleRow.id}-${i}`,
          saleId: saleRow.id,
          productId: l.product.id,
          productName: l.product.name,
          quantity: l.quantity,
          unitPrice: l.product.salePrice,
          subtotal: l.quantity * l.product.salePrice,
        })),
        discountType,
        discountValue: Number(discountValue) || 0,
        subtotal: totals.subtotal,
        totalAmount: totals.total,
        createdAt: saleRow.created_at,
        createdOffline: !navigator.onLine,
      };

      setCompletedSale(sale);
      setStep("recibo");
    } catch (err) {
      setFinalizeError(err instanceof Error ? err.message : "No se pudo registrar la venta.");
    } finally {
      setFinalizing(false);
    }
  }

  function resetFlow() {
    setCart([]);
    setDiscountType("none");
    setDiscountValue("");
    setAmountReceived("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setCompletedSale(null);
    setQuery("");
    setStep("carrito");
    loadData();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex items-center gap-2">
        <Link
          href="/app/mobile"
          className="flex h-9 w-9 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-ink-900">Venta Rápida</h1>
          <p className="text-xs text-ink-400">
            {step === "carrito" && "Paso 1 de 3 · Agrega productos"}
            {step === "cliente" && "Paso 2 de 3 · Cobro y datos del cliente"}
            {step === "recibo" && "Paso 3 de 3 · Recibo"}
          </p>
        </div>
      </div>

      {loadError && (
        <Card className="mb-4 border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>
      )}

      {step === "carrito" && (
        <div className="space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              className="pl-10"
              placeholder="Buscar producto por nombre o categoría…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            {results.map((product) => {
              const inCart = cart.find((l) => l.product.id === product.id);
              const soldOut = product.stockQuantity <= 0;
              return (
                <Card key={product.id} className="flex items-center justify-between p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-900">{product.name}</p>
                    <p className="text-xs text-ink-400">
                      {formatCOP(product.salePrice)} · {soldOut ? "Agotado" : `${product.stockQuantity} disp.`}
                    </p>
                  </div>
                  <Button size="sm" variant={inCart ? "secondary" : "default"} disabled={soldOut} onClick={() => addToCart(product)}>
                    {inCart ? `+ (${inCart.quantity})` : "Agregar"}
                  </Button>
                </Card>
              );
            })}
            {products.length === 0 && !loadError && (
              <p className="py-6 text-center text-sm text-ink-400">Cargando inventario…</p>
            )}
            {results.length === 0 && products.length > 0 && (
              <p className="py-6 text-center text-sm text-ink-400">Sin resultados para &ldquo;{query}&rdquo;</p>
            )}
          </div>

          {cart.length > 0 && (
            <Card className="p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-800">
                <ShoppingCart className="h-4 w-4" />
                Carrito ({cart.length})
              </div>
              <div className="space-y-3">
                {cart.map((line) => (
                  <div key={line.product.id} className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink-800">{line.product.name}</p>
                      <p className="text-xs text-ink-400">{formatCOP(line.product.salePrice)} c/u</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => changeQuantity(line.product.id, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-100 text-ink-600"
                        aria-label="Restar"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
                      <button
                        onClick={() => changeQuantity(line.product.id, 1)}
                        disabled={line.quantity >= line.product.stockQuantity}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-100 text-ink-600 disabled:opacity-40"
                        aria-label="Sumar"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="w-20 shrink-0 text-right text-sm font-semibold text-ink-800">
                      {formatCOP(line.product.salePrice * line.quantity)}
                    </p>
                    <button onClick={() => removeLine(line.product.id)} className="text-ink-300 hover:text-danger-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-ink-100 pt-4">
                <Select value={discountType} onValueChange={(v) => setDiscountType(v as DiscountType)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Descuento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin descuento</SelectItem>
                    <SelectItem value="percent">Descuento %</SelectItem>
                    <SelectItem value="fixed">Descuento $</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  inputMode="numeric"
                  placeholder={discountType === "percent" ? "10" : "5000"}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  disabled={discountType === "none"}
                />
              </div>

              <div className="mt-4 space-y-1 border-t border-ink-100 pt-3 text-sm">
                <div className="flex justify-between text-ink-500">
                  <span>Subtotal</span>
                  <span>{formatCOP(totals.subtotal)}</span>
                </div>
                {totals.discount > 0 && (
                  <div className="flex justify-between text-ink-500">
                    <span>Descuento</span>
                    <span>-{formatCOP(totals.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-ink-900">
                  <span>Total</span>
                  <span>{formatCOP(totals.total)}</span>
                </div>
              </div>
            </Card>
          )}

          <Button size="xl" className="w-full" disabled={cart.length === 0} onClick={() => setStep("cliente")}>
            Continuar {cart.length > 0 && `· ${formatCOP(totals.total)}`}
          </Button>
        </div>
      )}

      {step === "cliente" && (
        <div className="space-y-5">
          <Card className="space-y-4 p-5">
            <p className="text-sm font-semibold text-ink-800">Cobro en efectivo</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="amount-received">Monto recibido</Label>
                <Input
                  id="amount-received"
                  inputMode="numeric"
                  placeholder={String(totals.total)}
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cambio a devolver</Label>
                <div className="flex h-11 items-center rounded-xl border border-success-200 bg-success-50 px-3.5 text-base font-bold text-success-700">
                  {formatCOP(change)}
                </div>
              </div>
            </div>
            <p className="text-xs text-ink-400">Si pagan exacto o con tarjeta, deja &ldquo;Monto recibido&rdquo; en blanco.</p>
          </Card>

          <Card className="space-y-4 p-5">
            <p className="text-sm text-ink-500">
              Opcional — solo si el cliente quiere su recibo por WhatsApp o correo, o si es una venta fiada.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="c-name">Nombre</Label>
              <Input id="c-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nombre del cliente" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-phone">Teléfono</Label>
                <Input id="c-phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="573001234567" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-email">Correo</Label>
                <Input id="c-email" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="cliente@correo.com" />
              </div>
            </div>
          </Card>

          {finalizeError && <p className="text-center text-sm text-danger-600">{finalizeError}</p>}

          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setStep("carrito")} disabled={finalizing}>
              Atrás
            </Button>
            <Button className="flex-1" size="lg" onClick={handleFinalize} disabled={finalizing || !context}>
              {finalizing && <Loader2 className="h-4 w-4 animate-spin" />}
              Finalizar Venta
            </Button>
          </div>
        </div>
      )}

      {step === "recibo" && completedSale && context && (
        <ReceiptView
          sale={completedSale}
          business={{
            id: context.businessId,
            name: context.businessName,
            slug: "",
            sector: "otro",
            city: context.city,
            whatsappNumber: context.whatsappNumber,
            trialStartDate: new Date().toISOString(),
            currentUvtTotal: 0,
          }}
          onNewSale={resetFlow}
        />
      )}
    </div>
  );
}
