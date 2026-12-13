"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, LayoutDashboard, ShoppingBag, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DianGauge } from "@/components/shared/dian-gauge";
import { formatCOP } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

function startOfMonthIso() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export default function CajaDianPage() {
  const [uvtAccumulated, setUvtAccumulated] = useState(0);
  const [ventas, setVentas] = useState(0);
  const [compras, setCompras] = useState(0);
  const [gastosFijos, setGastosFijos] = useState(0);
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

        const monthStart = startOfMonthIso();
        const [businessResult, salesResult, purchasesResult, expensesResult] = await Promise.all([
          supabase.from("businesses").select("current_uvt_total").eq("id", businessId).single(),
          supabase.from("sales").select("total_amount").eq("business_id", businessId).gte("created_at", monthStart),
          supabase.from("purchases").select("total_amount").eq("business_id", businessId).gte("created_at", monthStart),
          supabase.from("operating_expenses").select("amount").eq("business_id", businessId).gte("created_at", monthStart),
        ]);
        if (!active) return;

        setUvtAccumulated(Number(businessResult.data?.current_uvt_total ?? 0));
        setVentas((salesResult.data ?? []).reduce((acc, s) => acc + Number(s.total_amount), 0));
        setCompras((purchasesResult.data ?? []).reduce((acc, p) => acc + Number(p.total_amount), 0));
        setGastosFijos((expensesResult.data ?? []).reduce((acc, e) => acc + Number(e.amount), 0));
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "No se pudo cargar la información de caja.");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const utilidad = ventas - compras - gastosFijos;

  return (
    <div className="mx-auto max-w-md px-4 py-6 sm:px-6">
      <div className="mb-5 flex items-center gap-2">
        <Link href="/app/mobile" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-bold text-ink-900">Caja & DIAN</h1>
      </div>

      {loadError && <Card className="mb-4 border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>}

      <Card className="mb-4 p-6">
        <DianGauge currentTotal={uvtAccumulated} />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-500">
            <TrendingUp className="h-3.5 w-3.5 text-success-500" />
            Ventas del mes
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink-900">{formatCOP(ventas)}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-500">
            <TrendingDown className="h-3.5 w-3.5 text-violet-500" />
            Compras del mes
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink-900">{formatCOP(compras)}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-500">
            <ShoppingBag className="h-3.5 w-3.5 text-warning-500" />
            Gastos fijos
          </div>
          <p className="mt-1.5 text-lg font-bold text-ink-900">{formatCOP(gastosFijos)}</p>
        </Card>
        <Card className="border-brand-100 bg-brand-50 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-brand-700">
            <Wallet className="h-3.5 w-3.5" />
            Utilidad neta
          </div>
          <p className="mt-1.5 text-lg font-bold text-brand-800">{formatCOP(utilidad)}</p>
        </Card>
      </div>

      <Button asChild variant="outline" className="mt-5 w-full">
        <Link href="/app/dashboard">
          <LayoutDashboard className="h-4 w-4" />
          Ver Dashboard completo
        </Link>
      </Button>
    </div>
  );
}
