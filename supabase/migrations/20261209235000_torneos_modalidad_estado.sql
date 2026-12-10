-- ============================================================
-- Torneos y equipos: modalidad, cupo, descripción, estado y jugadores.
-- El estado reemplaza al "activo" (que se mantiene sincronizado):
-- un torneo está activo mientras no esté "Finalizado".
-- ============================================================

alter table public.torneos
  add column if not exists modalidad   text not null default 'Fútbol 7',
  add column if not exists max_equipos integer not null default 16 check (max_equipos >= 2),
  add column if not exists descripcion text,
  add column if not exists estado      text not null default 'Inscripciones abiertas'
    check (estado in ('Inscripciones abiertas', 'En curso', 'Finalizado'));

-- Los torneos que ya existían: activos pasan a "En curso", los demás a "Finalizado"
update public.torneos set estado = case when activo then 'En curso' else 'Finalizado' end;

alter table public.equipos
  add column if not exists jugadores integer not null default 8 check (jugadores > 0);

-- Mantiene "activo" sincronizado con el estado
create or replace function public.sincronizar_torneo_activo()
returns trigger language plpgsql as $$
begin
  new.activo := (new.estado <> 'Finalizado');
  return new;
end $$;

drop trigger if exists trg_torneo_activo on public.torneos;
create trigger trg_torneo_activo before insert or update of estado on public.torneos
for each row execute function public.sincronizar_torneo_activo();

-- ------------------------------------------------------------
-- Crear torneo (admin o cajero)
-- ------------------------------------------------------------
drop function if exists public.crear_torneo(text, date, date);

create or replace function public.crear_torneo(
  p_nombre       text,
  p_fecha_inicio date default null,
  p_fecha_fin    date default null,
  p_modalidad    text default 'Fútbol 7',
  p_max_equipos  integer default 16,
  p_descripcion  text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_emp public.perfiles := exigir_encargado(); v_id uuid;
begin
  if nullif(trim(p_nombre), '') is null then raise exception 'Escribe el nombre del torneo'; end if;
  if p_fecha_inicio is not null and p_fecha_fin is not null and p_fecha_fin < p_fecha_inicio then
    raise exception 'La fecha de fin no puede ser antes de la de inicio';
  end if;
  if p_max_equipos is null or p_max_equipos < 2 then raise exception 'El cupo mínimo es de 2 equipos'; end if;
  if nullif(trim(p_modalidad), '') is null then raise exception 'Elige la modalidad'; end if;
  if exists (select 1 from torneos where lower(nombre) = lower(trim(p_nombre))) then
    raise exception 'Ya existe un torneo llamado %', trim(p_nombre);
  end if;
  insert into torneos(nombre, fecha_inicio, fecha_fin, modalidad, max_equipos, descripcion)
  values (trim(p_nombre), p_fecha_inicio, p_fecha_fin, trim(p_modalidad), p_max_equipos,
          nullif(trim(p_descripcion), ''))
  returning id into v_id;
  perform registrar_auditoria('crear_torneo', 'torneos', v_id, jsonb_build_object('nombre', trim(p_nombre)));
  return jsonb_build_object('torneo_id', v_id, 'nombre', trim(p_nombre));
end $$;

-- ------------------------------------------------------------
-- Inscribir equipo (admin o cajero): valida estado y cupo
-- ------------------------------------------------------------
drop function if exists public.inscribir_equipo(uuid, text, text, text);

create or replace function public.inscribir_equipo(
  p_torneo_id         uuid,
  p_nombre            text,
  p_encargado_nombre  text default null,
  p_encargado_celular text default null,
  p_jugadores         integer default 8)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_emp public.perfiles := exigir_encargado(); t public.torneos; v_id uuid; v_nombre text := upper(trim(p_nombre));
begin
  select * into t from torneos where id = p_torneo_id for update;
  if not found then raise exception 'Torneo no encontrado'; end if;
  if t.estado = 'Finalizado' then raise exception 'El torneo % ya terminó', t.nombre; end if;
  if nullif(v_nombre, '') is null then raise exception 'Escribe el nombre del equipo'; end if;
  if p_jugadores is null or p_jugadores < 1 then raise exception 'La cantidad de jugadores debe ser mayor a cero'; end if;
  if exists (select 1 from equipos where torneo_id = t.id and nombre = v_nombre) then
    raise exception '% ya está inscrito en %', v_nombre, t.nombre;
  end if;
  if (select count(*) from equipos where torneo_id = t.id and activo) >= t.max_equipos then
    raise exception 'El torneo % ya completó su cupo de % equipos', t.nombre, t.max_equipos;
  end if;
  p_encargado_celular := nullif(trim(p_encargado_celular), '');
  if p_encargado_celular is not null and p_encargado_celular !~ '^3[0-9]{9}$' then
    raise exception 'Celular inválido: deben ser 10 dígitos y empezar por 3';
  end if;
  insert into equipos(torneo_id, nombre, encargado_nombre, encargado_celular, jugadores)
  values (t.id, v_nombre, nullif(trim(p_encargado_nombre), ''), p_encargado_celular, p_jugadores)
  returning id into v_id;
  perform registrar_auditoria('inscribir_equipo', 'equipos', v_id, jsonb_build_object('torneo', t.nombre, 'equipo', v_nombre));
  return jsonb_build_object('equipo_id', v_id, 'nombre', v_nombre, 'torneo', t.nombre);
end $$;

-- ------------------------------------------------------------
-- Finalizar torneo (solo admin): ahora también marca el estado
-- ------------------------------------------------------------
create or replace function public.finalizar_torneo(p_torneo_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_admin public.perfiles := exigir_admin(); t public.torneos; v_abiertas int;
begin
  select * into t from torneos where id = p_torneo_id for update;
  if not found then raise exception 'Torneo no encontrado'; end if;
  select count(*) into v_abiertas
  from cuentas c join equipos e on e.id = c.equipo_id
  where e.torneo_id = t.id and c.estado = 'abierta';
  if v_abiertas > 0 then
    raise exception 'Hay % cuenta(s) abiertas de equipos de este torneo: cóbralas antes de finalizarlo', v_abiertas;
  end if;
  update torneos set estado = 'Finalizado', fecha_fin = coalesce(fecha_fin, current_date) where id = t.id;
  perform registrar_auditoria('finalizar_torneo', 'torneos', t.id, jsonb_build_object('torneo', t.nombre));
  return jsonb_build_object('torneo_id', t.id, 'nombre', t.nombre, 'activo', false);
end $$;

-- ------------------------------------------------------------
-- Cambiar el estado de un torneo (solo admin)
-- ------------------------------------------------------------
create or replace function public.cambiar_estado_torneo(p_torneo_id uuid, p_estado text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_admin public.perfiles := exigir_admin(); t public.torneos;
begin
  if p_estado not in ('Inscripciones abiertas', 'En curso', 'Finalizado') then
    raise exception 'Estado inválido';
  end if;
  if p_estado = 'Finalizado' then
    return finalizar_torneo(p_torneo_id);
  end if;
  select * into t from torneos where id = p_torneo_id for update;
  if not found then raise exception 'Torneo no encontrado'; end if;
  if t.estado = 'Finalizado' then raise exception 'Un torneo finalizado no se puede reabrir'; end if;
  update torneos set estado = p_estado where id = t.id;
  perform registrar_auditoria('cambiar_estado_torneo', 'torneos', t.id,
          jsonb_build_object('torneo', t.nombre, 'estado', p_estado));
  return jsonb_build_object('torneo_id', t.id, 'estado', p_estado);
end $$;

-- ------------------------------------------------------------
-- Permisos
-- ------------------------------------------------------------
revoke execute on function
  public.crear_torneo(text, date, date, text, integer, text),
  public.inscribir_equipo(uuid, text, text, text, integer),
  public.cambiar_estado_torneo(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.crear_torneo(text, date, date, text, integer, text),
  public.inscribir_equipo(uuid, text, text, text, integer),
  public.cambiar_estado_torneo(uuid, text)
to authenticated;