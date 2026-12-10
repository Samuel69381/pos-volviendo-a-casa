import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export type EstadoTorneo = 'Inscripciones abiertas' | 'En curso' | 'Finalizado';

export interface Torneo {
  id: string;
  nombre: string;
  modalidad: string;
  fechaInicio: string; // AAAA-MM-DD, o vacío si no tiene
  maxEquipos: number;
  estado: EstadoTorneo;
  descripcion: string;
}

export interface Equipo {
  id: string;
  torneoId: string;
  nombre: string;
  responsable: string;
  celular: string;
  jugadores: number;
}

export interface NuevoTorneo {
  nombre: string;
  modalidad: string;
  fechaInicio: string;
  maxEquipos: number;
  descripcion: string;
}

export interface NuevoEquipo {
  torneoId: string;
  nombre: string;
  responsable: string;
  celular: string;
  jugadores: number;
}

// Torneos y equipos: leer todos, crear/inscribir (cajero y admin), estado (solo admin)
@Injectable({ providedIn: 'root' })
export class RegistroTorneos {
  private readonly supabase = inject(Supabase).client;

  async torneos(): Promise<Torneo[]> {
    const { data, error } = await this.supabase
      .from('torneos')
      .select('id, nombre, modalidad, fecha_inicio, max_equipos, estado, descripcion')
      .order('fecha_inicio', { ascending: false, nullsFirst: true });
    if (error) throw new Error('No se pudieron cargar los torneos');

    return data.map(t => ({
      id: t.id,
      nombre: t.nombre,
      modalidad: t.modalidad,
      fechaInicio: t.fecha_inicio ?? '',
      maxEquipos: t.max_equipos,
      estado: t.estado as EstadoTorneo,
      descripcion: t.descripcion ?? ''
    }));
  }

  /** Solo los equipos activos (los retirados no se muestran). */
  async equipos(): Promise<Equipo[]> {
    const { data, error } = await this.supabase
      .from('equipos')
      .select('id, torneo_id, nombre, encargado_nombre, encargado_celular, jugadores')
      .eq('activo', true)
      .order('nombre');
    if (error) throw new Error('No se pudieron cargar los equipos');

    return data.map(e => ({
      id: e.id,
      torneoId: e.torneo_id,
      nombre: e.nombre,
      responsable: e.encargado_nombre ?? '',
      celular: e.encargado_celular ?? '',
      jugadores: e.jugadores
    }));
  }

  /** Crea el torneo y devuelve su id. */
  async crearTorneo(torneo: NuevoTorneo): Promise<string> {
    const { data, error } = await this.supabase.rpc('crear_torneo', {
      p_nombre: torneo.nombre,
      p_fecha_inicio: torneo.fechaInicio || null,
      p_modalidad: torneo.modalidad,
      p_max_equipos: torneo.maxEquipos,
      p_descripcion: torneo.descripcion || null
    });
    if (error) throw new Error(error.message);
    return (data as { torneo_id: string }).torneo_id;
  }

  async inscribirEquipo(equipo: NuevoEquipo): Promise<void> {
    const { error } = await this.supabase.rpc('inscribir_equipo', {
      p_torneo_id: equipo.torneoId,
      p_nombre: equipo.nombre,
      p_encargado_nombre: equipo.responsable,
      p_encargado_celular: equipo.celular,
      p_jugadores: equipo.jugadores
    });
    if (error) throw new Error(error.message);
  }

  /** Cambia los datos de un equipo (admin o cajero). */
  async editarEquipo(equipoId: string, datos: Omit<NuevoEquipo, 'torneoId'>): Promise<void> {
    const { error } = await this.supabase.rpc('editar_equipo', {
      p_equipo_id: equipoId,
      p_nombre: datos.nombre,
      p_encargado_nombre: datos.responsable,
      p_encargado_celular: datos.celular,
      p_jugadores: datos.jugadores
    });
    if (error) throw new Error(error.message);
  }

  /** Retira el equipo sin borrarlo (solo el administrador). Sus cuentas y ventas quedan intactas. */
  async retirarEquipo(equipoId: string): Promise<void> {
    const { error } = await this.supabase.rpc('desactivar_equipo', { p_equipo_id: equipoId });
    if (error) throw new Error(error.message);
  }

  /** Solo el administrador. Finalizar exige que no haya cuentas abiertas de sus equipos. */
  async cambiarEstado(torneoId: string, estado: EstadoTorneo): Promise<void> {
    const { error } = await this.supabase.rpc('cambiar_estado_torneo', {
      p_torneo_id: torneoId,
      p_estado: estado
    });
    if (error) throw new Error(error.message);
  }
}