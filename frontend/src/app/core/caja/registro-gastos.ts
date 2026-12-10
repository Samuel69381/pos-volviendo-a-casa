import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export interface GastoRegistrado {
  id: string;
  concepto: string;
  categoria: string;
  fecha: string; // fecha y hora (ISO) en que se registró
  valor: number;
  metodoPago: string;
  origenDinero: string;
  saleDeCaja: boolean;
  observaciones: string;
}

export interface NuevoGasto {
  concepto: string;
  categoria: string;
  valor: number;
  metodoPago: string;
  origenDinero: string;
  observaciones: string;
}

// Gastos de la caja abierta. Los que salen en efectivo de la caja descuentan al cerrarla.
@Injectable({ providedIn: 'root' })
export class RegistroGastos {
  private readonly supabase = inject(Supabase).client;

  /** Gastos de la caja abierta, los más recientes primero. */
  async listar(): Promise<GastoRegistrado[]> {
    const caja = await this.supabase.from('cajas').select('id').is('cerrada_en', null).maybeSingle();
    if (caja.error) throw new Error('No se pudo consultar la caja');
    if (!caja.data) return [];

    const { data, error } = await this.supabase
      .from('gastos')
      .select('id, categoria, descripcion, monto_cop, metodo_pago, origen_dinero, sale_de_caja, observaciones, creado_en')
      .eq('caja_id', caja.data.id)
      .order('creado_en', { ascending: false });
    if (error) throw new Error('No se pudieron cargar los gastos');

    return data.map(g => ({
      id: g.id,
      concepto: g.descripcion ?? g.categoria,
      categoria: g.categoria,
      fecha: g.creado_en,
      valor: Number(g.monto_cop),
      metodoPago: g.metodo_pago,
      origenDinero: g.origen_dinero,
      saleDeCaja: g.sale_de_caja,
      observaciones: g.observaciones ?? ''
    }));
  }

  async registrar(gasto: NuevoGasto): Promise<void> {
    const { error } = await this.supabase.rpc('registrar_gasto', {
      p_monto: gasto.valor,
      p_categoria: gasto.categoria,
      p_descripcion: gasto.concepto,
      p_metodo_pago: gasto.metodoPago,
      p_origen_dinero: gasto.origenDinero,
      p_observaciones: gasto.observaciones || null
    });
    if (error) throw new Error(error.message);
  }
}