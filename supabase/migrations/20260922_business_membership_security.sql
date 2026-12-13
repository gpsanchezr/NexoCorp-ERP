-- Secure business bootstrap, profile access and team membership management.

alter table public.businesses
  add column if not exists name text,
  add column if not exists business_name text,
  add column if not exists slug text,
  add column if not exists sector text,
  add column if not exists business_type text,
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists country text,
  add column if not exists address text,
  add column if not exists phone text,
  add column if not exists trial_start_date timestamptz not null default now(),
  add column if not exists current_uvt_total numeric(14, 2) not null default 0;

update public.businesses
set name = coalesce(nullif(btrim(name), ''), nullif(btrim(business_name), ''), 'Negocio ' || left(id::text, 8))
where name is null or btrim(name) = '';

update public.businesses
set business_name = coalesce(nullif(btrim(business_name), ''), nullif(btrim(name), ''), 'Negocio ' || left(id::text, 8))
where business_name is null or btrim(business_name) = '';

update public.businesses
set business_type = coalesce(nullif(btrim(business_type), ''), nullif(btrim(sector), ''), 'otro')
where business_type is null or btrim(business_type) = '';

update public.businesses
set sector = coalesce(nullif(btrim(sector), ''), nullif(btrim(business_type), ''), 'otro')
where sector is null or btrim(sector) = '';

update public.businesses
set slug = coalesce(
  nullif(btrim(slug), ''),
  coalesce(
    nullif(trim(both '-' from regexp_replace(lower(coalesce(name, business_name)), '[^a-z0-9]+', '-', 'g')), ''),
    'negocio'
  ) || '-' || id::text
)
where slug is null or btrim(slug) = '';

alter table public.businesses
  alter column name set not null,
  alter column business_name set not null,
  alter column slug set not null,
  alter column sector set not null;

do $$
begin
  if exists (
    select 1 from public.businesses
    group by slug
    having count(*) > 1
  ) then
    raise exception 'La migración de equipo requiere que businesses.slug no tenga duplicados.';
  end if;
end
$$;

create unique index if not exists businesses_slug_unique_idx on public.businesses (slug);

alter table public.profiles
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists avatar_url text,
  add column if not exists status text not null default 'active';

update public.profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id and p.email is null and u.email is not null;

update public.profiles
set email = lower(btrim(email))
where email is not null and email <> lower(btrim(email));

update public.profiles
set role = 'cashier'
where role is null;

update public.profiles
set status = 'active'
where status is null;

do $$
begin
  if exists (select 1 from public.profiles where business_id is null) then
    raise exception 'Hay perfiles sin business_id. Corrígelos antes de aplicar esta migración.';
  end if;

  if exists (
    select 1 from public.profiles
    where role not in ('owner', 'admin', 'cashier')
  ) then
    raise exception 'Hay perfiles con roles desconocidos. Corrígelos antes de aplicar esta migración.';
  end if;

  if exists (
    select 1 from public.profiles
    where status not in ('active', 'invited', 'suspended')
  ) then
    raise exception 'Hay perfiles con estados desconocidos. Corrígelos antes de aplicar esta migración.';
  end if;

  if exists (
    select 1
    from public.businesses b
    left join public.profiles p
      on p.business_id = b.id and p.role = 'owner' and p.status = 'active'
    where p.id is null
  ) then
    raise exception 'Hay negocios sin propietario activo. Asígnales un propietario antes de aplicar esta migración.';
  end if;

  if exists (
    select lower(email) from public.profiles
    where email is not null
    group by lower(email)
    having count(*) > 1
  ) then
    raise exception 'Hay correos duplicados en profiles. Corrígelos antes de aplicar esta migración.';
  end if;
end
$$;

alter table public.profiles
  alter column business_id set not null,
  alter column role set default 'cashier',
  alter column role set not null,
  alter column status set default 'active',
  alter column status set not null;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('owner', 'admin', 'cashier'));

alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check check (status in ('active', 'invited', 'suspended'));

create unique index if not exists profiles_email_unique_idx
  on public.profiles (lower(email))
  where email is not null;

create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.business_id
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
  limit 1;
$$;

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
  limit 1;
$$;

revoke all on function public.current_business_id() from public, anon;
revoke all on function public.current_profile_role() from public, anon;
grant execute on function public.current_business_id() to authenticated, service_role;
grant execute on function public.current_profile_role() to authenticated, service_role;

create or replace function public.prevent_last_active_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_other_owners integer;
begin
  if tg_op = 'UPDATE' then
    if old.business_id is not distinct from new.business_id
      and old.role is not distinct from new.role
      and old.status is not distinct from new.status then
      return new;
    end if;
    v_business_id := old.business_id;
  else
    v_business_id := old.business_id;
  end if;

  if old.role = 'owner' and old.status = 'active' then
    perform 1
    from public.businesses b
    where b.id = v_business_id
    for update;

    select count(*) into v_other_owners
    from public.profiles p
    where p.business_id = v_business_id
      and p.id <> old.id
      and p.role = 'owner'
      and p.status = 'active';

    if v_other_owners = 0 then
      raise exception 'El negocio debe conservar al menos un propietario activo.'
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_keep_active_owner on public.profiles;
create trigger profiles_keep_active_owner
before update of business_id, role, status or delete on public.profiles
for each row execute function public.prevent_last_active_owner_removal();

create or replace function public.bootstrap_business_for_auth_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_business_name text;
  v_first_name text;
  v_last_name text;
  v_sector text;
  v_slug_base text;
begin
  if v_metadata ->> 'nexocorp_business_invitation' = 'true' then
    return new;
  end if;

  if v_metadata ->> 'nexocorp_business_signup' is distinct from 'true' then
    return new;
  end if;

  v_business_name := nullif(btrim(v_metadata ->> 'business_name'), '');
  v_first_name := nullif(btrim(v_metadata ->> 'first_name'), '');
  v_last_name := nullif(btrim(v_metadata ->> 'last_name'), '');
  v_sector := nullif(btrim(v_metadata ->> 'business_type'), '');

  if v_business_name is null or v_first_name is null or v_last_name is null or v_sector is null then
    raise exception 'Faltan datos obligatorios para crear el negocio.';
  end if;

  v_slug_base := trim(both '-' from regexp_replace(lower(v_business_name), '[^a-z0-9]+', '-', 'g'));
  if v_slug_base = '' then
    v_slug_base := 'negocio';
  end if;

  insert into public.businesses (
    id, name, business_name, slug, sector, business_type,
    first_name, last_name, city, country, address, phone
  ) values (
    new.id,
    v_business_name,
    v_business_name,
    left(v_slug_base, 48) || '-' || new.id::text,
    v_sector,
    v_sector,
    v_first_name,
    v_last_name,
    nullif(btrim(v_metadata ->> 'city'), ''),
    nullif(btrim(v_metadata ->> 'country'), ''),
    nullif(btrim(v_metadata ->> 'address'), ''),
    nullif(btrim(v_metadata ->> 'phone'), '')
  );

  insert into public.profiles (id, business_id, full_name, email, role, status)
  values (
    new.id,
    new.id,
    concat_ws(' ', v_first_name, v_last_name),
    lower(new.email),
    'owner',
    'active'
  );

  return new;
end;
$$;

revoke all on function public.bootstrap_business_for_auth_signup() from public, anon, authenticated;

drop trigger if exists nexocorp_business_bootstrap on auth.users;
create trigger nexocorp_business_bootstrap
after insert on auth.users
for each row execute function public.bootstrap_business_for_auth_signup();

create or replace function public.sync_invited_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set email = lower(new.email),
      status = case
        when new.email_confirmed_at is not null and status = 'invited' then 'active'
        else status
      end
  where id = new.id
    and (email is distinct from lower(new.email)
      or (new.email_confirmed_at is not null and status = 'invited'));

  return new;
end;
$$;

revoke all on function public.sync_invited_profile_from_auth() from public, anon, authenticated;

drop trigger if exists nexocorp_sync_invited_profile on auth.users;
create trigger nexocorp_sync_invited_profile
after update of email, email_confirmed_at on auth.users
for each row execute function public.sync_invited_profile_from_auth();

create or replace function public.create_business_member(
  p_actor_id uuid,
  p_member_id uuid,
  p_email text,
  p_full_name text,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_auth_email text;
  v_email_confirmed boolean;
  v_profile public.profiles%rowtype;
begin
  select p.business_id into v_business_id
  from public.profiles p
  where p.id = p_actor_id and p.role = 'owner' and p.status = 'active';
  if v_business_id is null then
    raise exception 'Solo un propietario activo puede invitar usuarios.'
      using errcode = '42501';
  end if;

  perform 1 from public.businesses b where b.id = v_business_id for update;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.business_id = v_business_id
      and p.role = 'owner' and p.status = 'active'
  ) then
    raise exception 'El actor ya no tiene permisos de propietario.'
      using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('owner', 'admin', 'cashier') then
    raise exception 'Rol inválido.' using errcode = '22023';
  end if;

  if p_email is null or btrim(p_email) = '' then
    raise exception 'El correo es obligatorio.' using errcode = '22023';
  end if;

  select lower(u.email), u.email_confirmed_at is not null
    into v_auth_email, v_email_confirmed
  from auth.users u
  where u.id = p_member_id;

  if v_auth_email is null or v_auth_email <> lower(btrim(p_email)) then
    raise exception 'El usuario invitado no coincide con el correo indicado.'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.profiles p where lower(p.email) = lower(btrim(p_email))) then
    raise exception 'Este usuario ya está asociado a un negocio.'
      using errcode = '23505';
  end if;

  insert into public.profiles (id, business_id, full_name, email, role, status)
  values (
    p_member_id,
    v_business_id,
    nullif(btrim(p_full_name), ''),
    v_auth_email,
    p_role,
    case when v_email_confirmed then 'active' else 'invited' end
  )
  returning * into v_profile;

  return jsonb_build_object(
    'id', v_profile.id,
    'business_id', v_profile.business_id,
    'full_name', v_profile.full_name,
    'email', v_profile.email,
    'role', v_profile.role,
    'status', v_profile.status,
    'created_at', v_profile.created_at
  );
end;
$$;

create or replace function public.update_business_member_role(
  p_actor_id uuid,
  p_member_id uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_profile public.profiles%rowtype;
begin
  select p.business_id into v_business_id
  from public.profiles p
  where p.id = p_actor_id and p.role = 'owner' and p.status = 'active';
  if v_business_id is null then
    raise exception 'Solo un propietario activo puede cambiar roles.'
      using errcode = '42501';
  end if;

  perform 1 from public.businesses b where b.id = v_business_id for update;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.business_id = v_business_id
      and p.role = 'owner' and p.status = 'active'
  ) then
    raise exception 'El actor ya no tiene permisos de propietario.'
      using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('owner', 'admin', 'cashier') then
    raise exception 'Rol inválido.' using errcode = '22023';
  end if;

  update public.profiles p
  set role = p_role
  where p.id = p_member_id and p.business_id = v_business_id
  returning * into v_profile;

  if not found then
    raise exception 'El usuario no pertenece al negocio del propietario.'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_profile.id,
    'business_id', v_profile.business_id,
    'full_name', v_profile.full_name,
    'email', v_profile.email,
    'role', v_profile.role,
    'status', v_profile.status,
    'created_at', v_profile.created_at
  );
end;
$$;

revoke all on function public.create_business_member(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.update_business_member_role(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_business_member(uuid, uuid, text, text, text) to service_role;
grant execute on function public.update_business_member_role(uuid, uuid, text) to service_role;

alter table public.businesses enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "businesses_select_own" on public.businesses;
drop policy if exists "businesses_update_own" on public.businesses;
create policy "businesses_select_same_business" on public.businesses
for select to authenticated
using (id = (select public.current_business_id()));

create policy "businesses_update_owner" on public.businesses
for update to authenticated
using (
  id = (select public.current_business_id())
  and (select public.current_profile_role()) = 'owner'
)
with check (
  id = (select public.current_business_id())
  and (select public.current_profile_role()) = 'owner'
);

drop policy if exists "profiles_select_same_business" on public.profiles;
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_select_self_or_owner_roster" on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or (
    business_id = (select public.current_business_id())
    and (select public.current_profile_role()) = 'owner'
  )
);

create policy "profiles_update_self" on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

revoke all on table public.profiles from public, anon, authenticated;
revoke insert (id, business_id, full_name, email, role, avatar_url, status, created_at)
  on table public.profiles from public, anon, authenticated;
revoke update (id, business_id, email, role, status, created_at)
  on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, avatar_url) on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

revoke all on table public.businesses from public, anon, authenticated;
grant select, update on table public.businesses to authenticated;
grant select, insert, update, delete on table public.businesses to service_role;

notify pgrst, 'reload schema';
