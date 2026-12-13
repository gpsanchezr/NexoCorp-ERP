-- =============================================================================
-- Corrige un desajuste real encontrado entre el código y la base de datos:
-- el código (src/lib/types.ts, app-shell.tsx, app/layout.tsx, dashboard/page.tsx)
-- ya maneja TRES roles — owner, admin, cashier — pero la restricción original
-- en schema.sql solo permitía ('owner', 'cashier'). Si algún perfil llegara a
-- guardarse con role = 'admin', Postgres lo habría rechazado.
--
-- Este script es seguro de correr aunque no sepas el nombre exacto que Postgres
-- le puso a la restricción original (la busca dinámicamente por columna), y es
-- seguro de volver a correr más de una vez.
-- =============================================================================

alter table public.profiles drop constraint if exists profiles_role_check;

do $$
declare
  v_constraint_name text;
begin
  select con.conname into v_constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_attribute att on att.attrelid = rel.oid and att.attnum = any(con.conkey)
  where rel.relname = 'profiles'
    and att.attname = 'role'
    and con.contype = 'c';

  if v_constraint_name is not null then
    execute format('alter table public.profiles drop constraint %I', v_constraint_name);
  end if;
end $$;

alter table public.profiles
  add constraint profiles_role_check check (role in ('owner', 'admin', 'cashier'));

-- Si en algún momento quieres reforzar a nivel de base de datos que solo
-- 'owner' vea gastos operativos (hoy eso solo se oculta en la interfaz),
-- recuerda que la política comentada al final de schema.sql también debería
-- extenderse a 'admin' según el nivel de acceso que le quieras dar a ese rol.
