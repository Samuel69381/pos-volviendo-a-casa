-- ============================================================
-- Gastos: método de pago, origen del dinero y observaciones.
-- Solo los gastos pagados en efectivo con plata de la caja descuentan
-- del efectivo esperado al cerrar la caja.
-- ============================================================

alter table public.gastos
  add column if not exists metodo_pago   text    not null default 'Efectivo',
  add column if not exists origen_dinero text    not null default 'Caja del turno',
  add column if not exists sale_de_caja  boolean not null default true,
  add column if not exists observaciones text;

-- Reemplaza la versión anterior (3 parámetros) por la nueva
drop function if exists public.registrar_gasto(bigint, text, text);

create or replace function public.registrar_gasto(
  p_monto bigint, p_categoria text, p_descripcion text default null,
  p_metodo_pago text default 'Efectivo', p_origen_dinero text default 'Caja del turno',
  p_observaciones text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_caja uuid := exigir_turno(); v_id uuid; v_sale boolean;
begin
  if p_monto is null or p_monto <= 0 then raise exception 'Escribe un valor mayor a cero'; end if;
  if nullif(trim(p_categoria), '') is null then raise exception 'Escribe la categoría del gasto'; end if;
  if p_metodo_pago not in ('Efectivo', 'Nequi', 'Bancolombia') then raise exception 'Método de pago inválido'; end if;
  if p_origen_dinero not in ('Caja del turno', 'Recursos externos') then raise exception 'Origen del dinero inválido'; end if;
  v_sale := (p_metodo_pago = 'Efectivo' and p_origen_dinero = 'Caja del turno');
  insert into gastos(caja_id, monto_cop, categoria, descripcion, pagado_por,
                     metodo_pago, origen_dinero, sale_de_caja, observaciones)
  values (v_caja, p_monto, trim(p_categoria), nullif(trim(p_descripcion), ''), auth.uid(),
          p_metodo_pago, p_origen_dinero, v_sale, nullif(trim(p_observaciones), ''))
  returning id into v_id;
  perform registrar_auditoria('registrar_gasto', 'gastos', v_id,
          jsonb_build_object('monto', p_monto, 'metodo', p_metodo_pago, 'sale_de_caja', v_sale));
  return jsonb_build_object('gasto_id', v_id, 'sale_de_caja', v_sale);
end $$;

revoke execute on function public.registrar_gasto(bigint, text, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.registrar_gasto(bigint, text, text, text, text, text)
to authenticated;

-- El efectivo esperado ahora solo descuenta los gastos que salieron de la caja
create or replace function public.resumen_caja(p_caja_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_caja uuid := coalesce(p_caja_id, caja_abierta_id()); c public.cajas; r jsonb;
begin
  perform empleado_actual();
  select * into c from cajas where id = v_caja;
  if not found then raise exception 'Caja no encontrada'; end if;
  select jsonb_build_object(
    'caja_id', c.id,
    'abierta_en', c.abierta_en,
    'cerrada_en', c.cerrada_en,
    'base_inicial_cop', c.base_inicial_cop,
    'ventas_contado_cop',  coalesce((select sum(total_cop) from ventas where caja_id = c.id and estado = 'registrada' and tipo = 'contado'), 0),
    'pedidos_a_cuenta_cop',coalesce((select sum(total_cop) from ventas where caja_id = c.id and estado = 'registrada' and tipo = 'cuenta'), 0),
    'numero_ventas',       (select count(*) from ventas where caja_id = c.id and estado = 'registrada'),
    'ventas_anuladas',     (select count(*) from ventas where caja_id = c.id and estado = 'anulada'),
    'efectivo_cop',        coalesce((select sum(p.monto_cop) from pagos p join medios_pago m on m.codigo = p.medio_pago
                                     where p.caja_id = c.id and not p.anulado and m.tipo = 'efectivo'), 0),
    'transferencias_cop',  coalesce((select sum(p.monto_cop) from pagos p join medios_pago m on m.codigo = p.medio_pago
                                     where p.caja_id = c.id and not p.anulado and m.tipo = 'transferencia'), 0),
    'por_medio',           (select coalesce(jsonb_object_agg(m.nombre, coalesce(t.total, 0) order by m.orden), '{}')
                            from medios_pago m
                            left join (select medio_pago, sum(monto_cop) total from pagos
                                       where caja_id = c.id and not anulado group by 1) t on t.medio_pago = m.codigo),
    'productos_sin_contar',(select count(*) from cuadre_inventario where caja_id = c.id and contado is null),
    'gastos_cop',          coalesce((select sum(monto_cop) from gastos where caja_id = c.id and sale_de_caja), 0),
    'cuentas_abiertas',    (select count(*) from cuentas where estado = 'abierta'),
    'saldo_cuentas_abiertas_cop', coalesce((select sum(total_cop - pagado_cop) from cuentas where estado = 'abierta'), 0)
  ) into r;
  r := r || jsonb_build_object('efectivo_esperado_cop',
         (r->>'base_inicial_cop')::bigint + (r->>'efectivo_cop')::bigint - (r->>'gastos_cop')::bigint);
  return r;
end $$;