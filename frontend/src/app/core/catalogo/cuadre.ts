import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export interface FilaCuadre {
  producto_id: string;
  producto: string;
  inicial: number;
  comprado: number;
  vendido: number;
  ajustes: number;
  debe_haber: number;
  contado: number | null;
  diferencia: number | null;
}

// Cuadre de inventario de la caja abierta (lee y guarda en Supabase)
@Injectable({ providedIn: 'root' })
export class Cuadre {
  private readonly supabase = inject(Supabase).client;

  async cargar(): Promise<FilaCuadre[]> {
    const { data, error } = await this.supabase.rpc('cuadre_caja');
    if (error) throw new Error(error.message);
    return (data ?? []) as FilaCuadre[];
  }

  async contar(productoId: string, contado: number): Promise<void> {
    const { error } = await this.supabase.rpc('registrar_conteo', {
      p_producto_id: productoId,
      p_contado: contado
    });
    if (error) throw new Error(error.message);
  }
}