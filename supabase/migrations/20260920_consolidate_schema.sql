-- =============================================================================
-- Consolidación de esquema — resuelve la ambigüedad encontrada entre
-- schema.sql y 20260918_master_import_schema.sql sin borrar ni sobrescribir
-- ningún dato real. Todo aquí es aditivo (add column if not exists) o
-- rellena solo los campos que estén en null — nunca pisa un valor existente.
--
-- Por qué hacía falta: operating_expenses tenía "create table if not exists"
-- en la migración nueva — si schema.sql ya había creado esa tabla (con
-- columnas `type`, sin `expense_type`/`expense_date`), esa migración fue un
-- no-op silencioso y esas columnas nunca llegaron a existir de verdad, aunque
-- el código del Dashboard ya las esperaba.
--
-- Revisa este archivo antes de correrlo — toca tablas con datos reales.
-- =============================================================================

-- operating_expenses: garantiza expense_type / expense_date y los rellena
-- desde las columnas antiguas si hacía falta.
alter table public.operating_expenses add column if not exists expense_type text;
alter table public.operating_expenses add column if not exists expense_date date;
update public.operating_expenses
  set expense_type = coalesce(expense_type, type)
  where expense_type is null;
update public.operating_expenses
  set expense_date = coalesce(expense_date, created_at::date)
  where expense_date is null;

-- products: garantiza price/cost/stock (los nombres que ya usa el código
-- actual) rellenados desde sale_price/cost_price/stock_quantity si existían.
alter table public.products add column if not exists price numeric(14,2);
alter table public.products add column if not exists cost numeric(14,2);
alter table public.products add column if not exists stock integer;
update public.products set price = coalesce(price, sale_price, 0) where price is null;
update public.products set cost = coalesce(cost, cost_price, 0) where cost is null;
update public.products set stock = coalesce(stock, stock_quantity, 0) where stock is null;

-- purchases: garantiza date/status (usados por el escáner de facturas).
alter table public.purchases add column if not exists date date;
alter table public.purchases add column if not exists status text default 'completed';
update public.purchases set date = coalesce(date, created_at::date) where date is null;

-- purchase_details: garantiza business_id (el escáner lo escribe directo,
-- sin depender del join con purchases) y subtotal calculado si faltara.
alter table public.purchase_details add column if not exists business_id uuid references public.businesses(id) on delete cascade;
update public.purchase_details pd
  set business_id = p.business_id
  from public.purchases p
  where pd.purchase_id = p.id and pd.business_id is null;

-- =============================================================================
-- A partir de ahora, todo el código nuevo escribe usando estos nombres
-- (expense_type, expense_date, price, cost, stock, date, status). Los
-- nombres antiguos (type, sale_price, cost_price, stock_quantity) se dejan
-- intactos por si algún reporte histórico todavía los lee, pero no se les
-- vuelve a escribir.
-- =============================================================================

-- Funciones atómicas — evitan condiciones de carrera si dos cajeros venden el
-- mismo producto, o dos dispositivos actualizan el total DIAN, al mismo tiempo.
create or replace function decrement_product_stock(p_product_id uuid, p_quantity integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update products
  set stock = greatest(coalesce(stock, 0) - p_quantity, 0)
  where id = p_product_id;
end;
$$;

create or replace function increment_business_uvt(p_business_id uuid, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update businesses
  set current_uvt_total = coalesce(current_uvt_total, 0) + p_amount
  where id = p_business_id;
end;
$$;
