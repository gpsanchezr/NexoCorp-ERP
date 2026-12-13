import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

const USER_ROLES = ["owner", "admin", "cashier"] as const;
type UserRole = (typeof USER_ROLES)[number];
type OwnerContext = { userId: string; businessId: string };

function isUserRole(value: unknown): value is UserRole {
  return USER_ROLES.some((role) => role === value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function createAdminClient(): SupabaseClient | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function requireOwner(): Promise<{ context: OwnerContext } | { response: NextResponse }> {
  const supabase = createClient(await cookies());
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { response: NextResponse.json({ error: "Debes iniciar sesión." }, { status: 401 }) };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("business_id, role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("No se pudo validar el perfil para gestionar usuarios:", profileError.message);
    return { response: NextResponse.json({ error: "No se pudo validar el acceso." }, { status: 500 }) };
  }
  if (!profile || profile.status !== "active" || profile.role !== "owner" || !profile.business_id) {
    return { response: NextResponse.json({ error: "Solo un propietario activo puede gestionar usuarios." }, { status: 403 }) };
  }

  return { context: { userId: user.id, businessId: profile.business_id } };
}

function hasTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function GET() {
  const owner = await requireOwner();
  if ("response" in owner) return owner.response;

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor." }, { status: 503 });
  }

  const { data: members, error } = await admin
    .from("profiles")
    .select("id, email, full_name, role, status, created_at")
    .eq("business_id", owner.context.businessId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("No se pudo cargar el equipo del negocio:", error.message);
    return NextResponse.json({ error: "No se pudo cargar el equipo." }, { status: 500 });
  }

  return NextResponse.json({ members: members ?? [] });
}

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }

  const owner = await requireOwner();
  if ("response" in owner) return owner.response;

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "El cuerpo de la solicitud no es válido." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON válido." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const role = body.role;

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Ingresa un correo electrónico válido." }, { status: 400 });
  }
  if (fullName.length > 120) {
    return NextResponse.json({ error: "El nombre no puede superar 120 caracteres." }, { status: 400 });
  }
  if (!isUserRole(role)) {
    return NextResponse.json({ error: "El rol debe ser owner, admin o cashier." }, { status: 400 });
  }

  const { data: existingProfile, error: existingProfileError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existingProfileError) {
    console.error("No se pudo comprobar si el correo ya pertenece a un perfil:", existingProfileError.message);
    return NextResponse.json({ error: "No se pudo validar el correo." }, { status: 500 });
  }
  if (existingProfile) {
    return NextResponse.json({ error: "Este correo ya está asociado a un usuario del sistema." }, { status: 409 });
  }

  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: fullName,
      nexocorp_business_invitation: true,
    },
  });

  if (inviteError || !invitation.user?.id) {
    console.error("No se pudo enviar la invitación:", inviteError?.message ?? "Supabase no devolvió el usuario invitado.");
    return NextResponse.json(
      { error: "No se pudo enviar la invitación. Verifica el correo y la configuración de Auth." },
      { status: inviteError?.status === 422 ? 409 : 502 }
    );
  }

  const { data: member, error: memberError } = await admin.rpc("create_business_member", {
    p_actor_id: owner.context.userId,
    p_member_id: invitation.user.id,
    p_email: email,
    p_full_name: fullName,
    p_role: role,
  });

  if (memberError) {
    console.error("Se envió la invitación, pero no se pudo asociar el perfil:", memberError.message);
    return NextResponse.json(
      { error: "La invitación se envió, pero no se pudo vincular al negocio. Reintenta o contacta al soporte." },
      { status: 502 }
    );
  }

  return NextResponse.json({ member }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }

  const owner = await requireOwner();
  if ("response" in owner) return owner.response;

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "El cuerpo de la solicitud no es válido." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON válido." }, { status: 400 });
  }

  if (!isUuid(body.userId) || !isUserRole(body.role)) {
    return NextResponse.json({ error: "Se requiere un userId válido y un rol válido." }, { status: 400 });
  }

  const { data: member, error } = await admin.rpc("update_business_member_role", {
    p_actor_id: owner.context.userId,
    p_member_id: body.userId,
    p_role: body.role,
  });

  if (error) {
    console.error("No se pudo actualizar el rol del miembro:", error.message);
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : error.code === "23514" ? 409 : 500;
    const message = error.code === "23514"
      ? "El negocio debe conservar al menos un propietario activo."
      : error.code === "P0002"
        ? "El usuario no pertenece a este negocio."
        : status === 403
          ? "No tienes permiso para cambiar este rol."
          : "No se pudo actualizar el rol.";
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ member });
}
