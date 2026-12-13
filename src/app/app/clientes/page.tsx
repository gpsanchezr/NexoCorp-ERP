"use client";

import { useEffect, useMemo, useState } from "react";
import { Mail, MessageCircle, Phone, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buildWhatsAppLink, formatCOP } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

type Customer = {
  id: string;
  business_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  category: string | null;
  created_at: string;
};
type FiadoRow = { customer_id: string; total_debt: number; status: string };
type SaleRow = { customer_id: string | null };

export default function ClientesPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [debtByCustomer, setDebtByCustomer] = useState<Record<string, number>>({});
  const [purchaseCountByCustomer, setPurchaseCountByCustomer] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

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
          .select("business_id")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        const businessId = profile?.business_id;
        if (!businessId) throw new Error("No encontramos un negocio asociado a tu usuario.");

        const [customersResult, fiadosResult, salesResult] = await Promise.all([
          supabase
            .from("customers")
            .select("id, business_id, full_name, phone, email, city, category, created_at")
            .eq("business_id", businessId)
            .order("full_name"),
          supabase.from("fiados_cuaderno").select("customer_id, total_debt, status").eq("business_id", businessId),
          supabase.from("sales").select("customer_id").eq("business_id", businessId),
        ]);
        if (customersResult.error) throw customersResult.error;
        if (!active) return;

        setCustomers(
          (customersResult.data ?? []).map((c) => ({
            id: c.id,
            business_id: c.business_id,
            full_name: c.full_name,
            phone: c.phone,
            email: c.email,
            city: c.city,
            category: c.category,
            created_at: c.created_at,
          }))
        );

        const debts: Record<string, number> = {};
        for (const f of (fiadosResult.data ?? []) as FiadoRow[]) {
          if (f.status === "pagado") continue;
          debts[f.customer_id] = (debts[f.customer_id] ?? 0) + Number(f.total_debt);
        }
        setDebtByCustomer(debts);

        const counts: Record<string, number> = {};
        for (const s of (salesResult.data ?? []) as SaleRow[]) {
          if (!s.customer_id) continue;
          counts[s.customer_id] = (counts[s.customer_id] ?? 0) + 1;
        }
        setPurchaseCountByCustomer(counts);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "No se pudieron cargar los clientes.");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!query.trim()) return customers;
    const q = query.trim().toLowerCase();
    return customers.filter((customer) =>
      [customer.full_name, customer.phone, customer.email, customer.city, customer.category].some((value) =>
        value?.toLowerCase().includes(q)
      )
    );
  }, [customers, query]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">Clientes</h1>
          <p className="text-sm text-ink-500">{customers.length} clientes registrados</p>
        </div>
        <div className="relative w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
          <Input className="h-9 pl-8 text-sm" placeholder="Buscar…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loadError && (
        <Card className="border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {filtered.map((customer) => {
          const debt = debtByCustomer[customer.id] ?? 0;
          const purchaseCount = purchaseCountByCustomer[customer.id] ?? 0;
          return (
            <Card key={customer.id} className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-ink-900">{customer.full_name}</p>
                  {(customer.city || customer.category) && (
                    <p className="text-xs text-ink-400">
                      {[customer.city, customer.category].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                {debt > 0 && <Badge variant="warning">Debe {formatCOP(debt)}</Badge>}
              </div>
              <p className="mt-2 text-xs text-ink-400">{purchaseCount} compra(s) registradas</p>
              <div className="mt-3 flex gap-2">
                {customer.phone && (
                  <Button asChild size="sm" variant="success">
                    <a href={buildWhatsAppLink(customer.phone, `Hola ${customer.full_name.split(" ")[0]}, te saluda tu negocio de confianza.`)} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  </Button>
                )}
                {customer.email && (
                  <Button asChild size="sm" variant="outline">
                    <a href={`mailto:${customer.email}`}>
                      <Mail className="h-3.5 w-3.5" />
                      Correo
                    </a>
                  </Button>
                )}
                {customer.phone && (
                  <Button asChild size="sm" variant="ghost">
                    <a href={`tel:+${customer.phone}`}>
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
        {filtered.length === 0 && !loadError && (
          <CardContent className="col-span-2 py-10 text-center text-sm text-ink-400">
            {customers.length === 0 ? "Aún no tienes clientes registrados." : "Sin resultados."}
          </CardContent>
        )}
      </div>
    </div>
  );
}
