"use client";

import { useCallback, useEffect, useState } from "react";
import { Cloud, Loader2, MailPlus, ShieldCheck, UserCog } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AvatarUploader } from "@/components/shared/avatar-uploader";
import { ImportMasterDialog } from "@/components/shared/import-master-dialog";
import { getSector } from "@/lib/config";
import { createClient } from "@/utils/supabase/client";
import type { SectorKey, UserRole } from "@/lib/types";

const ROLE_LABEL: Record<UserRole, string> = { owner: "Propietario", admin: "Administrador", cashier: "Cajero" };
const ROLE_BADGE: Record<UserRole, "brand" | "violet" | "neutral"> = { owner: "brand", admin: "violet", cashier: "neutral" };

type Profile = { userId: string; userName: string; role: UserRole; avatarUrl: string | null };
type Business = { name: string; sector: SectorKey; city: string };
type TeamMember = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  status: "active" | "invited" | "suspended";
  created_at: string;
};

const MEMBER_STATUS_LABEL: Record<TeamMember["status"], string> = {
  active: "Activo",
  invited: "Invitación pendiente",
  suspended: "Suspendido",
};

function isTeamMember(value: unknown): value is TeamMember {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const member = value as Record<string, unknown>;
  return (
    typeof member.id === "string" &&
    (typeof member.email === "string" || member.email === null) &&
    (typeof member.full_name === "string" || member.full_name === null) &&
    (member.role === "owner" || member.role === "admin" || member.role === "cashier") &&
    (member.status === "active" || member.status === "invited" || member.status === "suspended") &&
    typeof member.created_at === "string"
  );
}

async function readApiPayload(response: Response): Promise<Record<string, unknown>> {
  const payload: unknown = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  return payload as Record<string, unknown>;
}

function apiError(payload: Record<string, unknown>, fallback: string): string {
  return typeof payload.error === "string" ? payload.error : fallback;
}

function clientError(error: unknown, fallback: string): string {
  return error instanceof Error && error.name !== "TypeError" ? error.message : fallback;
}

export default function ConfiguracionPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("cashier");
  const [inviteLoading, setInviteLoading] = useState(false);
  const [roleSavingId, setRoleSavingId] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    setMembersLoading(true);
    setMembersError(null);
    try {
      const response = await fetch("/api/business/users", { cache: "no-store" });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(apiError(payload, "No se pudo cargar el equipo."));
      if (!Array.isArray(payload.members) || !payload.members.every(isTeamMember)) {
        throw new Error("El servidor devolvió una lista de usuarios no válida.");
      }
      setMembers(payload.members);
    } catch (error) {
      setMembersError(clientError(error, "No se pudo conectar para cargar el equipo."));
    } finally {
      setMembersLoading(false);
    }
  }, []);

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

  useEffect(() => {
    if (profile?.role === "owner") {
      void loadMembers();
    } else {
      setMembers([]);
      setMembersLoading(false);
    }
  }, [loadMembers, profile?.role]);

  async function handleInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTeamMessage(null);
    setMembersError(null);
    setInviteLoading(true);
    try {
      const response = await fetch("/api/business/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), fullName: inviteName.trim(), role: inviteRole }),
      });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(apiError(payload, "No se pudo enviar la invitación."));
      const invitedMember = payload.member;
      if (!isTeamMember(invitedMember)) throw new Error("El servidor no devolvió el miembro creado.");

      setMembers((current) => [...current.filter((member) => member.id !== invitedMember.id), invitedMember]);
      setInviteEmail("");
      setInviteName("");
      setInviteRole("cashier");
      setTeamMessage(`Invitación enviada a ${invitedMember.email ?? inviteEmail.trim()}.`);
    } catch (error) {
      setMembersError(clientError(error, "No se pudo conectar para enviar la invitación."));
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleRoleChange(memberId: string, role: UserRole) {
    const member = members.find((item) => item.id === memberId);
    if (!member || member.role === role) return;

    setTeamMessage(null);
    setMembersError(null);
    setRoleSavingId(memberId);
    try {
      const response = await fetch("/api/business/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: memberId, role }),
      });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(apiError(payload, "No se pudo actualizar el rol."));
      const updatedMember = payload.member;
      if (!isTeamMember(updatedMember)) throw new Error("El servidor no devolvió el miembro actualizado.");

      setMembers((current) => current.map((item) => item.id === memberId ? updatedMember : item));
      setTeamMessage(`Rol actualizado para ${updatedMember.full_name || updatedMember.email || "el usuario"}.`);
    } catch (error) {
      setMembersError(clientError(error, "No se pudo conectar para actualizar el rol."));
    } finally {
      setRoleSavingId(null);
    }
  }

  const sector = business ? getSector(business.sector) : null;
  const activeOwners = members.filter((member) => member.role === "owner" && member.status === "active").length;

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

      {profile?.role === "owner" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <UserCog className="h-4 w-4" />
              Equipo del negocio
            </CardTitle>
            <p className="text-sm text-ink-500">Invita personas con su propio correo y administra sus roles.</p>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleInvite} className="grid gap-3 rounded-xl bg-ink-50 p-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="team-invite-name" className="text-sm font-medium text-ink-700">Nombre (opcional)</label>
                <Input
                  id="team-invite-name"
                  autoComplete="name"
                  value={inviteName}
                  onChange={(event) => setInviteName(event.target.value)}
                  maxLength={120}
                  placeholder="Nombre del colaborador"
                  disabled={inviteLoading}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="team-invite-email" className="text-sm font-medium text-ink-700">Correo electrónico</label>
                <Input
                  id="team-invite-email"
                  type="email"
                  autoComplete="email"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  maxLength={254}
                  placeholder="persona@negocio.com"
                  required
                  disabled={inviteLoading}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="team-invite-role" className="text-sm font-medium text-ink-700">Rol inicial</label>
                <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as UserRole)} disabled={inviteLoading}>
                  <SelectTrigger id="team-invite-role" aria-label="Rol inicial">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="owner">Propietario</SelectItem>
                    <SelectItem value="admin">Administrador</SelectItem>
                    <SelectItem value="cashier">Cajero</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end">
                <Button type="submit" className="w-full sm:w-auto" disabled={inviteLoading || !inviteEmail.trim()}>
                  {inviteLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailPlus className="h-4 w-4" />}
                  {inviteLoading ? "Enviando…" : "Enviar invitación"}
                </Button>
              </div>
            </form>

            {teamMessage && <p className="text-sm text-success-700" role="status">{teamMessage}</p>}
            {membersError && <p className="text-sm text-danger-600" role="alert">{membersError}</p>}

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-ink-800">Miembros</h4>
                <Button type="button" variant="outline" size="sm" onClick={() => void loadMembers()} disabled={membersLoading}>
                  {membersLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Actualizar"}
                </Button>
              </div>

              {membersLoading ? (
                <p className="py-4 text-sm text-ink-500" role="status">Cargando miembros del negocio…</p>
              ) : members.length === 0 && !membersError ? (
                <p className="py-4 text-sm text-ink-500">No hay miembros para mostrar.</p>
              ) : (
                <div className="space-y-2">
                  {members.map((member) => {
                    const isOnlyActiveOwner =
                      member.id === profile.userId &&
                      member.role === "owner" &&
                      member.status === "active" &&
                      activeOwners <= 1;
                    const displayName = member.full_name || member.email || "Usuario";

                    return (
                      <div key={member.id} className="grid gap-3 rounded-xl border border-ink-100 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink-900">{displayName}</p>
                          {member.email && <p className="truncate text-xs text-ink-500">{member.email}</p>}
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <Badge variant={member.status === "active" ? "success" : member.status === "invited" ? "warning" : "neutral"}>
                              {MEMBER_STATUS_LABEL[member.status]}
                            </Badge>
                            {member.id === profile.userId && <span className="text-ink-400">Tú</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 sm:w-56">
                          <label htmlFor={`team-role-${member.id}`} className="shrink-0 text-xs text-ink-500">Rol</label>
                          <Select
                            value={member.role}
                            onValueChange={(value) => void handleRoleChange(member.id, value as UserRole)}
                            disabled={roleSavingId !== null || isOnlyActiveOwner}
                          >
                            <SelectTrigger id={`team-role-${member.id}`} aria-label={`Rol de ${displayName}`} className="h-9 text-sm">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="owner">Propietario</SelectItem>
                              <SelectItem value="admin">Administrador</SelectItem>
                              <SelectItem value="cashier">Cajero</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {roleSavingId !== null && <p className="text-xs text-ink-500" role="status">Guardando cambio de rol…</p>}
              <p className="text-xs text-ink-400">Solo un propietario puede gestionar el equipo. El negocio debe conservar al menos un propietario activo.</p>
            </div>
          </CardContent>
        </Card>
      ) : profile ? (
        <Card className="border-warning-100 bg-warning-50 p-4 text-sm text-warning-700">
          Solo el propietario del negocio puede administrar usuarios y roles.
        </Card>
      ) : null}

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
