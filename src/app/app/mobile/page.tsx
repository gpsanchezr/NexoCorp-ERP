"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SanitaryBanner } from "@/components/shared/sanitary-banner";
import { QUICK_ACTIONS } from "@/lib/config";
import { getSanitaryConflicts, getStockAlerts } from "@/lib/alerts";
import { formatCOP } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import type { Product, SafetyFlag, UserRole } from "@/lib/types";

type ProductRow = {
  id: string;
  name: string;
  category: string | null;
  price?: number | null;
  sale_price?: number | null;
  stock?: number | null;
  stock_quantity?: number | null;
  min_stock: number | null;
  expiration_date: string | null;
  safety_flags: SafetyFlag[] | string | null;
};

type SaleRow = { id: string; total_amount: number; created_at: string };

function mapProduct(row: ProductRow): Product {
  let flags: SafetyFlag[] = [];
  if (Array.isArray(row.safety_flags)) flags = row.safety_flags;
  else if (typeof row.safety_flags === "string") {
    try {
      const parsed = JSON.parse(row.safety_flags);
      if (Array.isArray(parsed)) flags = parsed;
    } catch {
      flags = [];
    }
  }
  return {
    id: row.id,
    businessId: "",
    name: row.name,
    category: row.category || "Sin categoría",
    costPrice: 0,
    salePrice: Number(row.price ?? row.sale_price ?? 0),
    stockQuantity: Number(row.stock ?? row.stock_quantity ?? 0),
    minStock: row.min_stock ?? 5,
    expirationDate: row.expiration_date ?? undefined,
    safetyFlags: flags,
  };
}

const ROLE_ORDER: Record<UserRole, number> = { owner: 3, admin: 2, cashier: 1 };

export default function MobileHomePage() {
  const supabase = useMemo(() => createClient(), []);
  const [userName, setUserName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [products, setProducts] = useState<Product[]>([]);
  const [todayTotal, setTodayTotal] = useState(0);
  const [todayCount, setTodayCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("full_name, role, business_id, businesses(name)")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        if (!active) return;

        const business = profile?.businesses as unknown as { name?: string } | null;
        setUserName(profile?.full_name || user.email || "Usuario");
        setBusinessName(business?.name || "Tu negocio");
        const rawRole = profile?.role;
        setRole(rawRole === "owner" || rawRole === "admin" || rawRole === "cashier" ? rawRole : "cashier");

        const businessId = profile?.business_id;
        if (!businessId) return;

        const { data: productRows } = await supabase
          .from("products")
          .select("id, name, category, price, sale_price, stock, stock_quantity, min_stock, expiration_date, safety_flags")
          .eq("business_id", businessId);
        if (active) setProducts((productRows ?? []).map(mapProduct));

        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const { data: saleRows } = await supabase
          .from("sales")
          .select("id, total_amount, created_at")
          .eq("business_id", businessId)
          .gte("created_at", startOfDay.toISOString());
        if (active) {
          const rows = (saleRows ?? []) as SaleRow[];
          setTodayTotal(rows.reduce((acc, s) => acc + Number(s.total_amount), 0));
          setTodayCount(rows.length);
        }
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "No se pudo cargar tu información.");
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [supabase]);

  const alerts = useMemo(() => getStockAlerts(products), [products]);
  const conflicts = useMemo(() => getSanitaryConflicts(products), [products]);
  const visibleActions = QUICK_ACTIONS.filter((a) => ROLE_ORDER[role] >= ROLE_ORDER[a.minRole]);

  return (
    <div className="mx-auto max-w-md px-4 py-6 sm:px-6">
      <div className="mb-6">
        <p className="text-sm text-ink-500">¡Hola{userName ? `, ${userName.split(" ")[0]}` : ""}!</p>
        <h1 className="text-2xl font-bold text-ink-900">¿Qué deseas hacer hoy?</h1>
      </div>

      {loadError && (
        <Card className="mb-4 border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>
      )}

      {alerts.length > 0 && (
        <div className="mb-4">
          <Badge variant="danger">{alerts.length} alertas de inventario</Badge>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3.5">
        {visibleActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className={`flex aspect-square flex-col items-center justify-center gap-2.5 rounded-2xl text-white shadow-pop transition-transform active:scale-[0.97] ${action.className}`}
            >
              <Icon className="h-9 w-9" strokeWidth={2.25} />
              <span className="px-2 text-center text-base font-bold leading-tight">{action.label}</span>
            </Link>
          );
        })}
      </div>

      <Card className="mb-4 p-4">
        <p className="text-sm font-semibold text-ink-700">Resumen del día</p>
        <div className="mt-2.5 grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-ink-400">Ventas</p>
            <p className="text-lg font-bold text-ink-900">{formatCOP(todayTotal)}</p>
          </div>
          <div>
            <p className="text-ink-400">Transacciones</p>
            <p className="text-lg font-bold text-ink-900">{todayCount}</p>
          </div>
        </div>
      </Card>

      <SanitaryBanner conflicts={conflicts} />

      <p className="mt-6 text-center text-xs text-ink-300">{businessName} · Modo Cajero / Móvil</p>
    </div>
  );
}
