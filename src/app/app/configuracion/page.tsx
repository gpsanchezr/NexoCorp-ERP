"use client";

import { useEffect, useState } from "react";
import { Cloud, ShieldCheck, UserCog } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarUploader } from "@/components/shared/avatar-uploader";
import { ImportMasterDialog } from "@/components/shared/import-master-dialog";
import { getSector } from "@/lib/config";
import { createClient } from "@/utils/supabase/client";
import type { SectorKey, UserRole } from "@/lib/types";

const ROLE_LABEL: Record<UserRole, string> = { owner: "Propietario", admin: "Administrador", cashier: "Cajero" };
const ROLE_BADGE: Record<UserRole, "brand" | "violet" | "neutral"> = { owner: "brand", admin: "violet", cashier: "neutral" };

type Profile = { userId: string; userName: string; role: UserRole; avatarUrl: string | null };
type Business = { name: string; sector: SectorKey; city: string };

export default function ConfiguracionPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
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

        const { data: row, error: profileError } = await supabase
          .from("profiles")
          .select("full_name, role, avatar_url, businesses(name, sector, city)")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        if (!active) return;

        const rawRole = row?.role;
        setProfile({
          userId: user.id,
          userName: row?.full_name || user.email || "Usuario",
          role: rawRole === "owner" || rawRole === "admin" || rawRole === "cashier" ? rawRole : "cashier",
          avatarUrl: row?.avatar_url ?? null,
        });

        const biz = row?.businesses as unknown as { name?: string; sector?: string; city?: string } | null;
        setBusiness({
          name: biz?.name || "Tu negocio",
          sector: (biz?.sector as SectorKey) || "otro",
          city: biz?.city || "",
        });
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "No se pudo cargar tu perfil.");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const sector = business ? getSector(business.sector) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold text-ink-900">Configuración</h1>
        <p className="text-sm text-ink-500">Tu perfil, tu negocio y la importación de datos.</p>
      </div>

      {loadError && <Card className="border-danger-100 bg-danger-50 p-4 text-sm text-danger-600">{loadError}</Card>}

      <Card>
        <CardHeader>
          <CardTitle>Mi perfil</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-5">
          {profile && (
            <AvatarUploader
              userId={profile.userId}
              value={profile.avatarUrl}
              fallbackInitial={profile.userName.charAt(0).toUpperCase()}
              onChange={(url) => setProfile((p) => (p ? { ...p, avatarUrl: url } : p))}
            />
          )}
          <div>
            <p className="font-semibold text-ink-900">{profile?.userName ?? "Cargando…"}</p>
            {profile && (
              <Badge variant={ROLE_BADGE[profile.role]} className="mt-1">
                {ROLE_LABEL[profile.role]}
              </Badge>
            )}
            <p className="mt-2 text-xs text-ink-400">Toca tu foto para cambiarla — se guarda al instante.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tu negocio</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-ink-400">Nombre</p>
            <p className="font-semibold text-ink-900">{business?.name ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-ink-400">Sector</p>
            <p className="font-semibold text-ink-900">{sector?.label ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-ink-400">Ciudad</p>
            <p className="font-semibold text-ink-900">{business?.city || "—"}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <UserCog className="h-3.5 w-3.5" />
            Roles de Usuario
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-ink-100 p-4">
            <Badge variant="brand" className="mb-2">owner</Badge>
            <p className="text-xs text-ink-500">Acceso total: Dashboard, Radar DIAN, Finanzas y Configuración.</p>
          </div>
          <div className="rounded-xl border border-ink-100 p-4">
            <Badge variant="violet" className="mb-2">admin</Badge>
            <p className="text-xs text-ink-500">Acceso operativo amplio, incluye Caja &amp; DIAN.</p>
          </div>
          <div className="rounded-xl border border-ink-100 p-4">
            <Badge variant="neutral" className="mb-2">cashier</Badge>
            <p className="text-xs text-ink-500">Solo ventas e inventario. Sin acceso a datos financieros.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <Cloud className="h-3.5 w-3.5" />
            Backend y seguridad
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-ink-600">
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-500" />
            Cada negocio ve solo sus propios datos (Row Level Security por <code className="rounded bg-ink-100 px-1">business_id</code>), conectado en vivo a Supabase.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Importación maestra</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-ink-500">
            Importa tu archivo Excel maestro para cargar clientes, inventario, ventas y más directamente a tu base de datos.
          </p>
          <ImportMasterDialog />
        </CardContent>
      </Card>
    </div>
  );
}
