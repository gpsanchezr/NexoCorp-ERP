-- =============================================================================
-- Venta Rápida — transacción atómica real.
--
-- Antes: el cliente hacía 4 llamadas separadas (insertar venta, insertar
-- ítems, descontar stock por producto, sumar el total DIAN). Si la segunda
-- fallaba después de que la primera tuvo éxito, quedaba una venta huérfana
-- sin ítems. Una función de Postgres es UNA sola transacción por defecto: si
-- cualquier paso de adentro falla, TODO se revierte solo — no hace falta
-- manejar rollback a mano desde el navegador.
-- =============================================================================

create or replace function register_sale_transaction(
  p_business_id uuid,
  p_customer_id uuid,
  p_discount_type text,
  p_discount_value numeric,
  p_subtotal numeric,
  p_total_amount numeric,
  p_created_offline boolean,
  p_items jsonb -- [{ "product_id": uuid, "product_name": text, "quantity": int, "unit_price": numeric, "subtotal": numeric }, ...]
)
returns table (id uuid, receipt_number text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_receipt_number text;
  v_next_seq integer;
  v_item jsonb;
  v_quantity integer;
  v_product_id uuid;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Una venta necesita al menos un producto.';
  end if;

  select count(*) into v_next_seq from sales where business_id = p_business_id;
  v_receipt_number := lpad((v_next_seq + 454)::text, 6, '0');

  insert into sales (business_id, customer_id, receipt_number, discount_type, discount_value, subtotal, total_amount, created_offline)
  values (p_business_id, p_customer_id, v_receipt_number, p_discount_type, p_discount_value, p_subtotal, p_total_amount, coalesce(p_created_offline, false))
  returning sales.id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    v_product_id := nullif(v_item->>'product_id', '')::uuid;

    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Cantidad inválida para el producto %', v_item->>'product_name';
    end if;

    insert into sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal)
    values (v_sale_id, v_product_id, v_item->>'product_name', v_quantity, (v_item->>'unit_price')::numeric, (v_item->>'subtotal')::numeric);

    if v_product_id is not null then
      update products
      set stock = greatest(coalesce(stock, 0) - v_quantity, 0)
      where products.id = v_product_id and products.business_id = p_business_id;
    end if;
  end loop;

  update businesses
  set current_uvt_total = coalesce(current_uvt_total, 0) + p_total_amount
  where businesses.id = p_business_id;

  return query select sales.id, sales.receipt_number, sales.created_at from sales where sales.id = v_sale_id;
end;
$$;

comment on function register_sale_transaction is
  'Registra una venta completa (venta + ítems + descuento de stock + acumulado DIAN) en una sola transacción atómica. Reemplaza las 4 llamadas sueltas que usaba antes venta-rapida/page.tsx.';
