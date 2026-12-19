-- ============================================================
-- Informe de una jornada (solo administrador): el detalle que acompaña
-- al reporte: inventario por producto, mercancía recibida, gastos,
-- cierre de efectivo, transferencias y cuentas pendientes.
-- ============================================================

create or replace function public.informe_jornada(p_caja_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_admin public.perfiles := exigir_admin();
  c public.cajas;
  v_ventas jsonb; v_pagos jsonb; v_inv jsonb; v_recibida jsonb; v_gastos jsonb; v_fiados jsonb;
  v_ef_ventas bigint; v_ef_abonos bigint; v_ef_gastos bigint; v_esperado bigint;
begin
  select * into c from cajas where id = p_caja_id;
  if not found then raise exception 'Jornada no encontrada'; end if;

  -- Lo vendido: de contado y a cuenta (fiado)
  select jsonb_build_object(
           'numero', count(*),
           'contado_cop', coalesce(sum(total_cop) filter (where tipo = 'contado'), 0),
           'a_cuenta_cop', coalesce(sum(total_cop) filter (where tipo = 'cuenta'), 0))
    into v_ventas
    from ventas where caja_id = c.id and estado = 'registrada';

  -- Lo cobrado por medio de pago: ventas de contado y abonos a cuentas
  select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'::jsonb) into v_pagos from (
    select m.nombre as medio, m.tipo, m.orden,
           coalesce(sum(p.monto_cop) filter (where p.venta_id is not null), 0)::bigint as ventas_cop,
           coalesce(sum(p.monto_cop) filter (where p.cuenta_id is not null), 0)::bigint as abonos_cop
      from medios_pago m
      left join pagos p on p.medio_pago = m.codigo and p.caja_id = c.id and not p.anulado
     group by m.codigo, m.nombre, m.tipo, m.orden) x;

  -- Cierre de efectivo (mismo cálculo que el cierre de caja)
  select coalesce(sum(p.monto_cop) filter (where p.venta_id is not null), 0),
         coalesce(sum(p.monto_cop) filter (where p.cuenta_id is not null), 0)
    into v_ef_ventas, v_ef_abonos
    from pagos p join medios_pago m on m.codigo = p.medio_pago
   where p.caja_id = c.id and not p.anulado and m.tipo = 'efectivo';

  select coalesce(sum(monto_cop), 0) into v_ef_gastos
    from gastos where caja_id = c.id and sale_de_caja;

  v_esperado := coalesce(c.efectivo_esperado_cop, c.base_inicial_cop + v_ef_ventas + v_ef_abonos - v_ef_gastos);

  -- Inventario por producto
  select coalesce(jsonb_agg(to_jsonb(y) order by y.orden, y.nombre), '[]'::jsonb) into v_inv from (
    select x.nombre, x.orden, x.inicial, x.nuevo, x.ajustes, x.vendido_contado, x.fiado,
           x.debe_quedar, x.conteo,
           case when x.conteo is null then null else x.conteo - x.debe_quedar end as diferencia,
           case when x.conteo is null then 0
                else ((x.conteo - x.debe_quedar)::bigint * x.costo) end::bigint as valor_diferencia_cop
      from (
        select p.nombre, p.orden, p.costo_cop as costo, q.inicial,
               coalesce(mv.comprado, 0)::int as nuevo,
               coalesce(mv.ajustes, 0)::int as ajustes,
               coalesce(vt.contado, 0)::int as vendido_contado,
               coalesce(vt.cuenta, 0)::int as fiado,
               coalesce(q.debe_haber,
                        q.inicial + coalesce(mv.comprado, 0) + coalesce(mv.ajustes, 0)
                        - coalesce(vt.contado, 0) - coalesce(vt.cuenta, 0))::int as debe_quedar,
               q.contado as conteo
          from cuadre_inventario q
          join productos p on p.id = q.producto_id
          left join (select producto_id,
                            sum(cantidad) filter (where tipo_movimiento = 'compra') as comprado,
                            sum(cantidad) filter (where tipo_movimiento = 'ajuste') as ajustes
                       from movimientos_inventario where caja_id = c.id group by 1) mv on mv.producto_id = p.id
          left join (select d.producto_id,
                            sum(d.cantidad) filter (where v.tipo = 'contado') as contado,
                            sum(d.cantidad) filter (where v.tipo = 'cuenta') as cuenta
                       from detalle_venta d join ventas v on v.id = d.venta_id
                      where v.caja_id = c.id and v.estado = 'registrada' group by 1) vt on vt.producto_id = p.id
         where q.caja_id = c.id) x) y;

  -- Mercancía recibida durante la jornada
  select coalesce(jsonb_agg(to_jsonb(x) order by x.hora), '[]'::jsonb) into v_recibida from (
    select m.creado_en as hora, p.nombre as producto, m.cantidad as unidades,
           m.proveedor, m.nota,
           (m.cantidad::bigint * coalesce(m.costo_unitario_cop, 0))::bigint as costo_cop
      from movimientos_inventario m join productos p on p.id = m.producto_id
     where m.caja_id = c.id and m.tipo_movimiento = 'compra') x;

  -- Gastos
  select coalesce(jsonb_agg(to_jsonb(x) order by x.hora), '[]'::jsonb) into v_gastos from (
    select g.creado_en as hora, g.categoria, g.descripcion, g.metodo_pago, g.origen_dinero,
           g.sale_de_caja, g.monto_cop
      from gastos g where g.caja_id = c.id) x;

  -- Cuentas con saldo pendiente hoy
  select coalesce(jsonb_agg(to_jsonb(x) order by x.debe_cop desc), '[]'::jsonb) into v_fiados from (
    select nombre_cuenta as nombre, encargado_celular as celular, abierta_en,
           total_cop, pagado_cop, (total_cop - pagado_cop) as debe_cop
      from cuentas
     where estado = 'abierta' and total_cop > pagado_cop) x;

  return jsonb_build_object(
    'jornada', jsonb_build_object(
      'id', c.id, 'abierta_en', c.abierta_en, 'cerrada_en', c.cerrada_en,
      'abierta_por', (select nombre_completo from perfiles where id = c.abierta_por),
      'notas', c.notas),
    'ventas', v_ventas,
    'pagos', v_pagos,
    'efectivo', jsonb_build_object(
      'base_cop', c.base_inicial_cop,
      'ventas_cop', v_ef_ventas,
      'abonos_cop', v_ef_abonos,
      'gastos_cop', v_ef_gastos,
      'esperado_cop', v_esperado,
      'contado_cop', c.efectivo_contado_cop,
      'diferencia_cop', case when c.efectivo_contado_cop is null then null
                             else c.efectivo_contado_cop - v_esperado end),
    'inventario', v_inv,
    'recibida', v_recibida,
    'gastos', v_gastos,
    'fiados', v_fiados);
end $$;

revoke execute on function public.informe_jornada(uuid) from public, anon, authenticated;
grant  execute on function public.informe_jornada(uuid) to authenticated;