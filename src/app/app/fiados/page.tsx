"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Loader2, MessageCircle, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildWhatsAppLink, formatCOP, formatDate } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import type { FiadoStatus } from "@/lib/types";

const STATUS_VARIANT: Record<FiadoStatus, "success" | "warning" | "danger"> = {
  pagado: "success",
  pendiente: "warning",
  vencido: "danger",
};
const STATUS_LABEL: Record<FiadoStatus, string> = {
  pagado: "Pagado",
  pendiente: "Pendiente",
  vencido: "Vencido",
};

type Fiado = {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  totalDebt: number;
  dueDate: string;
  status: FiadoStatus;
};

export default function FiadosPage() {
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [fiados, setFiados] = useState<Fiado[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadFiados = async (bizId: string) => {
    const supabase = createClient();
    const { data: fiadoRows, error: fiadoError } = await supabase
      .from("fiados_cuaderno")
      .select("id, customer_id, total_debt, due_date, status")
      .eq("business_id", bizId)
      .order("due_date", { ascending: true });
    if (fiadoError) throw fiadoError;
    if (!fiadoRows || fiadoRows.length === 0) return setFiados([]);

    const customerIds = fiadoRows.map((f) => f.customer_id);
    const { data: customerRows, error: customerError } = await supabase
      .from("customers")
      .select("id, full_name, phone")
      .in("id", customerIds);
    if (customerError) throw customerError;

    setFiados(
      fiadoRows.map((f) => {
        const customer = customerRows?.find((c) => c.id === f.customer_id);
        return {
          id: f.id,
          customerId: f.customer_id,
          customerName: customer?.full_name?.trim() || (customer ? "Cliente sin nombre" : "Cliente no encontrado"),
          customerPhone: customer?.phone ?? null,
          totalDebt: Number(f.total_debt),
          dueDate: f.due_date,
          status: f.status,
        };
      })
    );
  };

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("business_id, businesses(name)")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        const bizId = profile?.business_id;
        if (!bizId) throw new Error("No encontramos un negocio asociado a tu usuario.");
        if (!active) return;

        const business = profile.businesses as unknown as { name?: string } | null;
        setBusinessId(bizId);
        setBusinessName(business?.name || "tu negocio");
        await loadFiados(bizId);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "No se pudieron cargar los fiados.");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const pending = useMemo(() => fiados.filter((f) => f.status !== "pagado"), [fiados]);
  const paid = useMemo(() => fiados.filter((f) => f.status === "pagado"), [fiados]);
  const totalPending = pending.reduce((acc, f) => acc + f.totalDebt, 0);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !amount || !businessId) return;
    setSaving(true);
    setFormError(null);
    try {
      const supabase = createClient();

      let customerId: string;
      let existing = null;
      if (phone.trim()) {
        const { data, error } = await supabase
          .from("customers")
          .select("id")
          .eq("business_id", businessId)
          .eq("phone", phone.trim())
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        existing = data;
      }

      if (existing) {
        customerId = existing.id;
      } else {
        const { data: created, error: createError } = await supabase
          .from("customers")
          .insert({ business_id: businessId, full_name: name.trim(), phone: phone.trim() || null })
          .select("id")
          .single();
        if (createError) throw createError;
        customerId = created.id;
      }

      const { error: fiadoError } = await supabase.from("fiados_cuaderno").insert({
        business_id: businessId,
        customer_id: customerId,
        client_name: name.trim(),
        total_debt: Number(amount),
        due_date: dueDate || new Date().toISOString().slice(0, 10),
        status: "pendiente",
      });
      if (fiadoError) throw fiadoError;

      await loadFiados(businessId);
      setName("");
      setPhone("");
      setAmount("");
      setDueDate("");
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo guardar la deuda.");
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkPaid(id: string) {
    if (!businessId) return;
    setUpdatingId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("fiados_cuaderno").update({ status: "pagado" }).eq("id", id);
      if (error) throw error;
      await loadFiados(businessId);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "No se pudo actualizar el fiado.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link href="/app/mobile" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 md:hidden">
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-ink-900">Fiados</h1>
            <p className="text-xs text-ink-400">Cuaderno digital de deudas por cobrar</p>
          </div>
        </div>
        <Button size="sm" onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          Nueva deuda
        </Button>
      </div>

      {loadError && <Card className="mb-4 border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>}

      {showForm && (
        <Card className="mb-5 p-4">
          <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="f-name">Cliente</Label>
              <Input id="f-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-phone">WhatsApp</Label>
              <Input id="f-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="573001234567" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-amount">Monto</Label>
              <Input id="f-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-due">Fecha límite</Label>
              <Input id="f-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            {formError && <p className="text-sm text-danger-600 sm:col-span-2">{formError}</p>}
            <Button type="submit" className="sm:col-span-2" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar deuda
            </Button>
          </form>
        </Card>
      )}

      <Card className="mb-5 border-warning-100 bg-warning-50 p-4">
        <p className="text-xs font-medium text-warning-600">Total pendiente por cobrar</p>
        <p className="text-2xl font-bold text-warning-700">{formatCOP(totalPending)}</p>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deudas activas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {pending.length === 0 && <p className="text-sm text-ink-400">No hay deudas pendientes. 🎉</p>}
          {pending.map((fiado) => {
            const message = `Hola ${fiado.customerName.split(" ")[0]}, te saluda ${businessName}. Te recordamos tu saldo pendiente de ${formatCOP(fiado.totalDebt)} con fecha límite ${formatDate(fiado.dueDate)}. ¡Gracias!`;
            return (
              <div key={fiado.id} className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 p-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink-800">{fiado.customerName}</p>
                  <p className="text-xs text-ink-400">Vence {formatDate(fiado.dueDate)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    <p className="text-sm font-bold text-ink-900">{formatCOP(fiado.totalDebt)}</p>
                    <Badge variant={STATUS_VARIANT[fiado.status]} className="mt-0.5">
                      {STATUS_LABEL[fiado.status]}
                    </Badge>
                  </div>
                  {fiado.customerPhone && (
                    <Button asChild size="icon" variant="success" title="Enviar recordatorio por WhatsApp">
                      <a href={buildWhatsAppLink(fiado.customerPhone, message)} target="_blank" rel="noopener noreferrer">
                        <MessageCircle className="h-4 w-4" />
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => handleMarkPaid(fiado.id)} disabled={updatingId === fiado.id}>
                    {updatingId === fiado.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Pagado"}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {paid.length > 0 && (
        <Card className="mt-5 opacity-70">
          <CardHeader>
            <CardTitle>Pagadas recientemente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {paid.map((fiado) => (
              <div key={fiado.id} className="flex items-center justify-between text-sm">
                <span className="text-ink-600">{fiado.customerName}</span>
                <span className="font-medium text-ink-500">{formatCOP(fiado.totalDebt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
