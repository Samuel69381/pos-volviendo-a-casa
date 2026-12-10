-- ============================================================
-- Equipos: responsable y celular obligatorios, editar y retirar.
-- ============================================================

-- 1. El cupo por defecto (16) dejó torneos con más equipos de los permitidos:
--    el cupo sube, como mínimo, a la cantidad de equipos que ya tiene.
update public.torneos t
set max_equipos = greatest(
  t.max_equipos,
  (select count(*) from public.equipos e where e.torneo_id = t.id and e.activo)::integer
);

-- 2. Inscribir: ahora exige el nombre y el celular del responsable
drop function if exists public.inscribir_equipo(uuid, text, text, text, integer);

create or replace function public.inscribir_equipo(
  p_torneo_id         uuid,
  p_nombre            text,
  p_encargado_nombre  text,
  p_encargado_celular text,
  p_jugadores         integer default 8)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_emp public.perfiles := exigir_encargado(); t public.torneos; v_id uuid;
        v_nombre text := upper(trim(p_nombre));
        v_resp text := nullif(trim(p_encargado_nombre), '');
        v_cel text := nullif(trim(p_encargado_celular), '');
begin
  select * into t from torneos where id = p_torneo_id for update;
  if not found then raise exception 'Torneo no encontrado'; end if;
  if t.estado = 'Finalizado' then raise exception 'El torneo % ya terminó', t.nombre; end if;
  if nullif(v_nombre, '') is null then raise exception 'Escribe el nombre del equipo'; end if;
  if v_resp is null then raise exception 'Escribe el nombre del responsable del equipo'; end if;
  if v_cel is null or v_cel !~ '^3[0-9]{9}$' then
    raise exception 'Celular del responsable inválido: deben ser 10 dígitos y empezar por 3';
  end if;
  if p_jugadores is null or p_jugadores < 1 then raise exception 'La cantidad de jugadores debe ser mayor a cero'; end if;
  if exists (select 1 from equipos where torneo_id = t.id and nombre = v_nombre) then
    raise exception '% ya está inscrito en %', v_nombre, t.nombre;
  end if;
  if (select count(*) from equipos where torneo_id = t.id and activo) >= t.max_equipos then
    raise exception 'El torneo % ya completó su cupo de % equipos', t.nombre, t.max_equipos;
  end if;
  insert into equipos(torneo_id, nombre, encargado_nombre, encargado_celular, jugadores)
  values (t.id, v_nombre, v_resp, v_cel, p_jugadores)
  returning id into v_id;
  perform registrar_auditoria('inscribir_equipo', 'equipos', v_id, jsonb_build_object('torneo', t.nombre, 'equipo', v_nombre));
  return jsonb_build_object('equipo_id', v_id, 'nombre', v_nombre, 'torneo', t.nombre);
end $$;

-- 3. Editar un equipo (admin o cajero): también exige los datos del responsable
create or replace function public.editar_equipo(
  p_equipo_id         uuid,
  p_nombre            text,
  p_encargado_nombre  text,
  p_encargado_celular text,
  p_jugadores         integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_emp public.perfiles := exigir_encargado(); e public.equipos; t public.torneos;
        v_nombre text := upper(trim(p_nombre));
        v_resp text := nullif(trim(p_encargado_nombre), '');
        v_cel text := nullif(trim(p_encargado_celular), '');
begin
  select * into e from equipos where id = p_equipo_id for update;
  if not found or not e.activo then raise exception 'Equipo no encontrado'; end if;
  select * into t from torneos where id = e.torneo_id;
  if t.estado = 'Finalizado' then raise exception 'El torneo % ya terminó: no se pueden editar sus equipos', t.nombre; end if;
  if nullif(v_nombre, '') is null then raise exception 'Escribe el nombre del equipo'; end if;
  if v_resp is null then raise exception 'Escribe el nombre del responsable del equipo'; end if;
  if v_cel is null or v_cel !~ '^3[0-9]{9}$' then
    raise exception 'Celular del responsable inválido: deben ser 10 dígitos y empezar por 3';
  end if;
  if p_jugadores is null or p_jugadores < 1 then raise exception 'La cantidad de jugadores debe ser mayor a cero'; end if;
  if exists (select 1 from equipos where torneo_id = e.torneo_id and nombre = v_nombre and id <> e.id) then
    raise exception '% ya está inscrito en %', v_nombre, t.nombre;
  end if;
  update equipos
     set nombre = v_nombre, encargado_nombre = v_resp, encargado_celular = v_cel, jugadores = p_jugadores
   where id = e.id;
  perform registrar_auditoria('editar_equipo', 'equipos', e.id, jsonb_build_object('equipo', v_nombre));
  return jsonb_build_object('equipo_id', e.id, 'nombre', v_nombre);
end $$;

-- 4. Permisos (retirar equipo usa desactivar_equipo, que ya es solo del administrador)
revoke execute on function
  public.inscribir_equipo(uuid, text, text, text, integer),
  public.editar_equipo(uuid, text, text, text, integer)
from public, anon, authenticated;

grant execute on function
  public.inscribir_equipo(uuid, text, text, text, integer),
  public.editar_equipo(uuid, text, text, text, integer)
to authenticated;