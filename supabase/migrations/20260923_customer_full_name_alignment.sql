begin;

do $$
begin
  if to_regclass('public.customers') is null then
    raise exception 'public.customers must exist before applying this migration';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'name'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'full_name'
  ) then
    execute 'alter table public.customers rename column name to full_name';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'full_name'
  ) then
    raise exception 'public.customers must contain full_name or the legacy name column';
  end if;
end
$$;

alter table public.customers
  add column if not exists city text,
  add column if not exists category text;

drop index if exists public.idx_customers_cedula;
create index if not exists idx_customers_business on public.customers (business_id);

commit;
