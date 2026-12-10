import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';
import { Cuadre } from '../catalogo/cuadre';

export interface PorMedio {
  efectivo: number;
  nequi: number;
  bancolombia: number;
}

/** Compras o gastos: por método de pago y, aparte, lo que salió del efectivo de la caja. */
export interface MovimientoCaja extends PorMedio {
  efectivoCaja: number;
}

export interface DatosCierre {
  turno: {
    id: string;
    responsable: string;
    fecha: Date;
    horaApertura: string;
    baseInicial: number;
  };
  ventas: PorMedio;
  pagosCuentas: PorMedio;
  compras: MovimientoCaja;
  gastos: MovimientoCaja;
  inventario: {
    totalProductos: number;
    productosVerificados: number;
    productosConDiferencias: number;
    completado: boolean;
  };
  cuentasPendientes: { cantidad: number; saldoTotal: number };
  efectivoEsperado: number;
}

// Las compras se registran como gastos con esta categoría (ver la pantalla de Compras)
const CATEGORIA_COMPRA = 'Compra de mercancía';

const sinMovimiento = (): PorMedio => ({ efectivo: 0, nequi: 0, bancolombia: 0 });

const claveMedio = (medio: string): keyof PorMedio | null => {
  const m = medio.toLowerCase();
  return m === 'efectivo' || m === 'nequi' || m === 'bancolombia' ? m : null;
};

// Resumen y cierre de la caja abierta
@Injectable({ providedIn: 'root' })
export class RegistroCierre {
  private readonly supabase = inject(Supabase).client;
  private readonly cuadre = inject(Cuadre);

  async cargar(): Promise<DatosCierre> {
    const resumen = await this.supabase.rpc('resumen_caja');
    if (resumen.error) throw new Error('No hay una caja abierta para cerrar');
    const r = resumen.data as Record<string, number | string>;
    const cajaId = r['caja_id'] as string;

    const [pagos, gastos, filas, responsable] = await Promise.all([
      this.supabase
        .from('pagos')
        .select('medio_pago, monto_cop, venta_id, cuenta_id')
        .eq('caja_id', cajaId)
        .eq('anulado', false),
      this.supabase
        .from('gastos')
        .select('categoria, monto_cop, metodo_pago, sale_de_caja')
        .eq('caja_id', cajaId),
      this.cuadre.cargar(),
      this.nombreResponsable(cajaId)
    ]);

    if (pagos.error || gastos.error) throw new Error('No se pudo cargar el resumen de la caja');

    const ventas = sinMovimiento();
    const pagosCuentas = sinMovimiento();
    for (const p of pagos.data) {
      const medio = claveMedio(p.medio_pago);
      if (!medio) continue;
      (p.cuenta_id ? pagosCuentas : ventas)[medio] += Number(p.monto_cop);
    }

    const compras: MovimientoCaja = { ...sinMovimiento(), efectivoCaja: 0 };
    const otrosGastos: MovimientoCaja = { ...sinMovimiento(), efectivoCaja: 0 };
    for (const g of gastos.data) {
      const destino = g.categoria === CATEGORIA_COMPRA ? compras : otrosGastos;
      const medio = claveMedio(g.metodo_pago);
      if (medio) destino[medio] += Number(g.monto_cop);
      if (g.sale_de_caja) destino.efectivoCaja += Number(g.monto_cop);
    }

    const abierta = new Date(r['abierta_en'] as string);
    const verificados = filas.filter(f => f.contado !== null).length;

    return {
      turno: {
        id: cajaId.slice(0, 8).toUpperCase(),
        responsable,
        fecha: abierta,
        horaApertura: abierta.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
        baseInicial: Number(r['base_inicial_cop'])
      },
      ventas,
      pagosCuentas,
      compras,
      gastos: otrosGastos,
      inventario: {
        totalProductos: filas.length,
        productosVerificados: verificados,
        productosConDiferencias: filas.filter(f => f.diferencia !== null && f.diferencia !== 0).length,
        completado: verificados === filas.length
      },
      cuentasPendientes: {
        cantidad: Number(r['cuentas_abiertas']),
        saldoTotal: Number(r['saldo_cuentas_abiertas_cop'])
      },
      efectivoEsperado: Number(r['efectivo_esperado_cop'])
    };
  }

  /** Cierra la caja: guarda el arqueo y corrige el stock a lo contado. Devuelve la diferencia de efectivo. */
  async cerrar(efectivoContado: number, observaciones: string): Promise<number> {
    const { data, error } = await this.supabase.rpc('cerrar_caja', {
      p_efectivo_contado: efectivoContado,
      p_notas: observaciones || null
    });
    if (error) throw new Error(error.message);
    return Number((data as Record<string, number>)?.['diferencia_cop'] ?? 0);
  }

  private async nombreResponsable(cajaId: string): Promise<string> {
    try {
      const caja = await this.supabase.from('cajas').select('abierta_por').eq('id', cajaId).maybeSingle();
      if (!caja.data) return '—';
      const perfil = await this.supabase
        .from('perfiles')
        .select('nombre_completo')
        .eq('id', caja.data.abierta_por)
        .maybeSingle();
      return perfil.data?.nombre_completo ?? '—';
    } catch {
      return '—';
    }
  }
}