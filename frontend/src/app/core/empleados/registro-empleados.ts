import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export type Rol = 'Administrador' | 'Cajero' | 'Mesero';
type RolBD = 'admin' | 'cajero' | 'mesero';

export interface Empleado {
  id: string;
  nombre: string;
  usuario: string;
  cedula: string;
  celular: string;
  rol: Rol;
  activo: boolean;
  requiereCambioClave: boolean;
  fechaRegistro: string;
}

export interface NuevoEmpleado {
  nombre: string;
  usuario: string;
  cedula: string;
  celular: string;
  rol: Rol;
  clave: string;
}

const ROL_A_BD: Record<Rol, RolBD> = {
  Administrador: 'admin',
  Cajero: 'cajero',
  Mesero: 'mesero'
};

const ROL_A_TEXTO: Record<RolBD, Rol> = {
  admin: 'Administrador',
  cajero: 'Cajero',
  mesero: 'Mesero'
};

interface FilaPerfil {
  id: string;
  usuario: string;
  nombre_completo: string;
  cedula: string;
  celular: string;
  rol: RolBD;
  activo: boolean;
  debe_cambiar_clave: boolean;
  fecha_ingreso: string;
}

/**
 * Empleados contra Supabase.
 * - Listar, editar y activar/desactivar: directo sobre la tabla perfiles (solo el administrador puede, por RLS).
 * - Crear y restablecer contraseña: Edge Function "admin-empleados" (la clave secreta nunca está en la app).
 */
@Injectable({ providedIn: 'root' })
export class RegistroEmpleados {
  private readonly supabase = inject(Supabase).client;

  async listar(): Promise<Empleado[]> {
    const { data, error } = await this.supabase
      .from('perfiles')
      .select('id, usuario, nombre_completo, cedula, celular, rol, activo, debe_cambiar_clave, fecha_ingreso')
      .order('creado_en', { ascending: true });

    if (error) throw new Error(error.message);

    return ((data ?? []) as FilaPerfil[]).map(p => ({
      id: p.id,
      nombre: p.nombre_completo,
      usuario: p.usuario,
      cedula: p.cedula,
      celular: p.celular ?? '',
      rol: ROL_A_TEXTO[p.rol] ?? 'Mesero',
      activo: p.activo,
      requiereCambioClave: p.debe_cambiar_clave,
      fechaRegistro: p.fecha_ingreso
    }));
  }

  async crear(e: NuevoEmpleado): Promise<void> {
    await this.llamarFuncion({
      accion: 'crear',
      usuario: e.usuario,
      nombre_completo: e.nombre,
      cedula: e.cedula,
      celular: e.celular,
      rol: ROL_A_BD[e.rol],
      clave_temporal: e.clave
    });
  }

  async restablecerClave(usuario: string, clave: string): Promise<void> {
    await this.llamarFuncion({
      accion: 'restablecer_clave',
      usuario,
      clave_temporal: clave
    });
  }

  /** El usuario y la cédula no se pueden cambiar: son la identidad del empleado. */
  async actualizar(id: string, datos: { nombre: string; celular: string; rol: Rol }): Promise<void> {
    await this.modificar(id, {
      nombre_completo: datos.nombre,
      celular: datos.celular,
      rol: ROL_A_BD[datos.rol]
    });
  }

  async cambiarEstado(id: string, activo: boolean): Promise<void> {
    await this.modificar(id, { activo });
  }

  private async modificar(id: string, cambios: Record<string, unknown>): Promise<void> {
    const { data, error } = await this.supabase
      .from('perfiles')
      .update(cambios)
      .eq('id', id)
      .select('id');

    if (error) throw new Error(this.traducir(error.message));
    // Si la política de seguridad bloquea el cambio, Supabase no da error: devuelve 0 filas
    if (!data || data.length === 0) throw new Error('No se pudo guardar: sin permiso o el empleado no existe');
  }

  private async llamarFuncion(cuerpo: Record<string, unknown>): Promise<void> {
    const { error } = await this.supabase.functions.invoke('admin-empleados', { body: cuerpo });
    if (!error) return;

    // La función responde { error: "mensaje claro" }; se lee del cuerpo de la respuesta
    const respuesta = (error as { context?: Response }).context;
    if (respuesta && typeof respuesta.json === 'function') {
      try {
        const cuerpoError = await respuesta.json();
        if (cuerpoError?.error) throw new Error(String(cuerpoError.error));
      } catch (e) {
        if (e instanceof Error && e.message !== 'Unexpected end of JSON input' && !(e instanceof SyntaxError)) throw e;
      }
    }
    throw new Error('No se pudo completar la operación. Revisa tu conexión e intenta de nuevo');
  }

  private traducir(mensaje: string): string {
    if (mensaje.includes('perfiles_celular_check')) return 'Celular inválido: 10 dígitos que empiecen por 3';
    if (mensaje.includes('perfiles_nombre_completo_check')) return 'Escribe el nombre completo';
    return mensaje;
  }
}