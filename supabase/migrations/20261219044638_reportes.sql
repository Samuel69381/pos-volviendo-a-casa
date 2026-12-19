-- ============================================================
-- Reportes: una sola función que resume un periodo o una jornada (solo administrador).
-- Con p_caja_id resume esa caja (de que se abrió a que se cerró); si no, usa las fechas.
-- Calcula ventas, costo de lo vendido, gastos, utilidad, productos,
-- horas pico, cierres de caja, diferencias de inventario y cuentas por cobrar.
-- Las fechas se toman en hora de Colombia.
-- ============================================================

create or replace function public.reporte_periodo(
  p_desde   date default null,
  p_hasta   date default null,
  p_caja_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_admin public.perfiles := exigir_admin();
  v_ventas bigint; v_num bigint; v_anul_num bigint; v_anul_cop bigint;
  v_costo bigint; v_sin_costo bigint;
  v_gastos bigint; v_compras bigint;
  v_cobrado jsonb; v_por_cobrar jsonb; v_dias jsonb; v_horas jsonb;
  v_top jsonb; v_sin_ventas jsonb; v_cajas jsonb; v_inv jsonb; v_cuentas jsonb;
  v_faltante bigint; v_sobrante bigint;
  v_jornada jsonb := null; v_c public.cajas;
begin
  if p_caja_id is not null then
    select * into v_c from cajas where id = p_caja_id;
    if not found then raise exception 'Jornada no encontrada'; end if;
    p_desde := (v_c.abierta_en at time zone 'America/Bogota')::date;
    p_hasta := (coalesce(v_c.cerrada_en, now()) at time zone 'America/Bogota')::date;
    v_jornada := jsonb_build_object(
      'id', v_c.id, 'abierta_en', v_c.abierta_en, 'cerrada_en', v_c.cerrada_en,
      'abierta_por', (select nombre_completo from perfiles where id = v_c.abierta_por));
  else
    if p_desde is null or p_hasta is null or p_hasta < p_desde then
      raise exception 'Revisa las fechas del reporte';
    end if;
    if p_hasta - p_desde > 366 then
      raise exception 'El reporte admite como máximo un año';
    end if;
  end if;

  -- Ventas del periodo
  select coalesce(sum(total_cop) filter (where estado = 'registrada'), 0),
         count(*) filter (where estado = 'registrada'),
         count(*) filter (where estado = 'anulada'),
         coalesce(sum(total_cop) filter (where estado = 'anulada'), 0)
    into v_ventas, v_num, v_anul_num, v_anul_cop
    from ventas
   where case when p_caja_id is null
              then (creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta
              else caja_id = p_caja_id end;

  -- Costo de lo vendido (el costo que tenía cada producto al venderse)
  select coalesce(sum(d.costo_unitario_cop::bigint * d.cantidad), 0),
         count(*) filter (where d.costo_unitario_cop = 0)
    into v_costo, v_sin_costo
    from detalle_venta d join ventas v on v.id = d.venta_id
   where v.estado = 'registrada'
     and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end;

  -- Gastos del negocio. Las compras de mercancía no se cuentan aquí:
  -- ya se reflejan como costo cuando el producto se vende.
  select coalesce(sum(monto_cop), 0) into v_gastos
    from gastos
   where categoria <> 'Compra de mercancía'
     and case when p_caja_id is null
              then (creado_en at time zone 'America/Bogota')::date between p_desde and p_hasta
              else caja_id = p_caja_id end;

  -- Mercancía comprada en el periodo (dinero puesto en inventario)
  select coalesce(sum(cantidad::bigint * costo_unitario_cop), 0) into v_compras
    from movimientos_inventario
   where tipo_movimiento = 'compra'
     and case when p_caja_id is null
              then (creado_en at time zone 'America/Bogota')::date between p_desde and p_hasta
              else caja_id = p_caja_id end;

  -- Lo cobrado, por medio de pago
  select coalesce(jsonb_object_agg(m.nombre, coalesce(t.total, 0) order by m.orden), '{}'::jsonb)
    into v_cobrado
    from medios_pago m
    left join (select medio_pago, sum(monto_cop) as total from pagos
                where not anulado
                  and case when p_caja_id is null
                           then (pagado_en at time zone 'America/Bogota')::date between p_desde and p_hasta
                           else caja_id = p_caja_id end
                group by 1) t on t.medio_pago = m.codigo;

  -- Cuentas que siguen abiertas hoy (plata por cobrar)
  select jsonb_build_object('cuentas', count(*), 'saldo_cop', coalesce(sum(total_cop - pagado_cop), 0))
    into v_por_cobrar
    from cuentas where estado = 'abierta';

  -- Ventas por día
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha), '[]'::jsonb) into v_dias from (
    select (v.creada_en at time zone 'America/Bogota')::date as fecha,
           sum(v.total_cop)::bigint as ventas_cop,
           count(*) as numero_ventas,
           coalesce(sum(c.costo), 0)::bigint as costo_cop
      from ventas v
      left join (select venta_id, sum(costo_unitario_cop::bigint * cantidad) as costo
                   from detalle_venta group by 1) c on c.venta_id = v.id
     where v.estado = 'registrada'
       and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end
     group by 1) x;

  -- Ventas por hora del día
  select coalesce(jsonb_agg(to_jsonb(x) order by x.hora), '[]'::jsonb) into v_horas from (
    select extract(hour from v.creada_en at time zone 'America/Bogota')::int as hora,
           sum(v.total_cop)::bigint as ventas_cop,
           count(*) as numero_ventas
      from ventas v
     where v.estado = 'registrada'
       and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end
     group by 1) x;

  -- Productos vendidos, con lo que dejan
  select coalesce(jsonb_agg(to_jsonb(x) order by x.ingresos_cop desc), '[]'::jsonb) into v_top from (
    select d.nombre_producto as nombre,
           sum(d.cantidad)::bigint as cantidad,
           sum(d.subtotal_cop)::bigint as ingresos_cop,
           sum(d.costo_unitario_cop::bigint * d.cantidad)::bigint as costo_cop,
           (sum(d.subtotal_cop) - sum(d.costo_unitario_cop::bigint * d.cantidad))::bigint as utilidad_cop
      from detalle_venta d join ventas v on v.id = d.venta_id
     where v.estado = 'registrada'
       and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end
     group by d.producto_id, d.nombre_producto
     order by sum(d.subtotal_cop) desc
     limit 30) x;

  -- Productos activos que no se vendieron nada
  select coalesce(jsonb_agg(x.nombre order by x.nombre), '[]'::jsonb) into v_sin_ventas from (
    select p.nombre from productos p
     where p.activo
       and not exists (
         select 1 from detalle_venta d join ventas v on v.id = d.venta_id
          where d.producto_id = p.id and v.estado = 'registrada'
            and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end)
     order by p.nombre limit 30) x;

  -- Cajas cerradas en el periodo: efectivo esperado contra el contado
  select coalesce(jsonb_agg(to_jsonb(x) order by x.cerrada_en), '[]'::jsonb) into v_cajas from (
    select c.id, c.abierta_en, c.cerrada_en,
           pf.nombre_completo as abierta_por,
           c.efectivo_esperado_cop as esperado_cop,
           c.efectivo_contado_cop as contado_cop,
           c.efectivo_contado_cop - c.efectivo_esperado_cop as diferencia_cop
      from cajas c join perfiles pf on pf.id = c.abierta_por
     where c.cerrada_en is not null
       and case when p_caja_id is null then (c.cerrada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else c.id = p_caja_id end) x;

  -- Diferencias de inventario de esas cajas, valoradas al costo actual
  select coalesce(sum(case when ci.diferencia < 0 then ci.diferencia::bigint * p.costo_cop end), 0),
         coalesce(sum(case when ci.diferencia > 0 then ci.diferencia::bigint * p.costo_cop end), 0)
    into v_faltante, v_sobrante
    from cuadre_inventario ci
    join cajas c on c.id = ci.caja_id
    join productos p on p.id = ci.producto_id
   where c.cerrada_en is not null and ci.diferencia is not null
     and case when p_caja_id is null then (c.cerrada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else c.id = p_caja_id end;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.valor_cop), '[]'::jsonb) into v_inv from (
    select p.nombre,
           sum(ci.diferencia)::int as diferencia,
           sum(ci.diferencia::bigint * p.costo_cop)::bigint as valor_cop
      from cuadre_inventario ci
      join cajas c on c.id = ci.caja_id
      join productos p on p.id = ci.producto_id
     where c.cerrada_en is not null and ci.diferencia is not null and ci.diferencia <> 0
       and case when p_caja_id is null then (c.cerrada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else c.id = p_caja_id end
     group by p.id, p.nombre
    having sum(ci.diferencia) <> 0
     order by sum(ci.diferencia::bigint * p.costo_cop)
     limit 15) x;

  -- Cuentas (equipos y clientes) que más consumieron
  select coalesce(jsonb_agg(to_jsonb(x) order by x.consumo_cop desc), '[]'::jsonb) into v_cuentas from (
    select c.nombre_cuenta as nombre,
           (c.equipo_id is not null) as es_equipo,
           sum(v.total_cop)::bigint as consumo_cop,
           coalesce((select sum(c2.total_cop - c2.pagado_cop) from cuentas c2
                      where c2.nombre_cuenta = c.nombre_cuenta and c2.estado = 'abierta'), 0)::bigint as saldo_cop
      from ventas v join cuentas c on c.id = v.cuenta_id
     where v.estado = 'registrada' and v.tipo = 'cuenta'
       and case when p_caja_id is null then (v.creada_en at time zone 'America/Bogota')::date between p_desde and p_hasta else v.caja_id = p_caja_id end
     group by c.nombre_cuenta, (c.equipo_id is not null)
     order by sum(v.total_cop) desc
     limit 10) x;

  return jsonb_build_object(
    'desde', p_desde,
    'hasta', p_hasta,
    'jornada', v_jornada,
    'ventas_cop', v_ventas,
    'numero_ventas', v_num,
    'anuladas_numero', v_anul_num,
    'anuladas_cop', v_anul_cop,
    'costo_cop', v_costo,
    'lineas_sin_costo', v_sin_costo,
    'gastos_cop', v_gastos,
    'compras_cop', v_compras,
    'utilidad_bruta_cop', v_ventas - v_costo,
    'utilidad_neta_cop', v_ventas - v_costo - v_gastos,
    'cobrado_por_medio', v_cobrado,
    'por_cobrar', v_por_cobrar,
    'por_dia', v_dias,
    'por_hora', v_horas,
    'productos', v_top,
    'productos_sin_ventas', v_sin_ventas,
    'cajas', v_cajas,
    'inventario_faltante_cop', v_faltante,
    'inventario_sobrante_cop', v_sobrante,
    'inventario_diferencias', v_inv,
    'cuentas', v_cuentas
  );
end $$;

revoke execute on function public.reporte_periodo(date, date, uuid) from public, anon, authenticated;
grant  execute on function public.reporte_periodo(date, date, uuid) to authenticated;