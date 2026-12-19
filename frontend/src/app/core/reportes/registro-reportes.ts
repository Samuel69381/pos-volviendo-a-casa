import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export interface ReporteProducto {
  nombre: string;
  cantidad: number;
  ingresos: number;
  costo: number;
  utilidad: number;
}

export interface ReporteDia {
  fecha: string;
  ventas: number;
  costo: number;
  numeroVentas: number;
}

export interface ReporteHora {
  hora: number;
  ventas: number;
  numeroVentas: number;
}

export interface ReporteCaja {
  id: string;
  abiertaEn: Date;
  cerradaEn: Date;
  abiertaPor: string;
  esperado: number;
  contado: number;
  diferencia: number;
}

export interface DiferenciaInventario {
  nombre: string;
  /** Negativo = faltan unidades; positivo = sobran. */
  diferencia: number;
  /** Valor de esa diferencia al costo del producto. */
  valor: number;
}

export interface ReporteCuenta {
  nombre: string;
  esEquipo: boolean;
  consumo: number;
  saldo: number;
}

export interface Jornada {
  id: string;
  abiertaEn: Date;
  cerradaEn: Date | null;
}

export interface InformeInventario {
  nombre: string;
  inicial: number;
  nuevo: number;
  ajustes: number;
  vendidoContado: number;
  fiado: number;
  debeQuedar: number;
  /** null mientras no se haya contado el producto. */
  conteo: number | null;
  diferencia: number | null;
  valorDiferencia: number;
}

export interface MercanciaRecibida {
  hora: Date;
  producto: string;
  unidades: number;
  proveedor: string | null;
  nota: string | null;
  costo: number;
}

export interface GastoInforme {
  hora: Date;
  categoria: string;
  descripcion: string | null;
  metodoPago: string;
  origen: string;
  saleDeCaja: boolean;
  monto: number;
}

export interface PagoPorMedio {
  medio: string;
  tipo: 'efectivo' | 'transferencia';
  ventas: number;
  abonos: number;
}

export interface CuentaPendiente {
  nombre: string;
  celular: string;
  abiertaEn: Date;
  total: number;
  pagado: number;
  debe: number;
}

/** Detalle de una jornada: lo que acompaña al reporte en el informe descargable. */
export interface InformeJornada {
  jornada: { id: string; abiertaEn: Date; cerradaEn: Date | null; abiertaPor: string; notas: string | null };
  ventas: { numero: number; contado: number; aCuenta: number };
  pagos: PagoPorMedio[];
  efectivo: {
    base: number;
    ventas: number;
    abonos: number;
    gastos: number;
    esperado: number;
    contado: number | null;
    diferencia: number | null;
  };
  inventario: InformeInventario[];
  recibida: MercanciaRecibida[];
  gastos: GastoInforme[];
  fiados: CuentaPendiente[];
}

export interface Reporte {
  desde: string;
  hasta: string;
  jornada: (Jornada & { abiertaPor: string }) | null;
  ventas: number;
  numeroVentas: number;
  anuladasNumero: number;
  anuladas: number;
  costo: number;
  lineasSinCosto: number;
  gastos: number;
  compras: number;
  utilidadBruta: number;
  utilidadNeta: number;
  cobradoPorMedio: { medio: string; total: number }[];
  porCobrar: { cuentas: number; saldo: number };
  porDia: ReporteDia[];
  porHora: ReporteHora[];
  productos: ReporteProducto[];
  productosSinVentas: string[];
  cajas: ReporteCaja[];
  inventarioFaltante: number;
  inventarioSobrante: number;
  inventarioDiferencias: DiferenciaInventario[];
  cuentas: ReporteCuenta[];
}

// Forma en que responde la función reporte_periodo de la base de datos
interface Cruda {
  desde: string;
  hasta: string;
  jornada: { id: string; abierta_en: string; cerrada_en: string | null; abierta_por: string } | null;
  ventas_cop: number;
  numero_ventas: number;
  anuladas_numero: number;
  anuladas_cop: number;
  costo_cop: number;
  lineas_sin_costo: number;
  gastos_cop: number;
  compras_cop: number;
  utilidad_bruta_cop: number;
  utilidad_neta_cop: number;
  cobrado_por_medio: Record<string, number>;
  por_cobrar: { cuentas: number; saldo_cop: number };
  por_dia: { fecha: string; ventas_cop: number; numero_ventas: number; costo_cop: number }[];
  por_hora: { hora: number; ventas_cop: number; numero_ventas: number }[];
  productos: { nombre: string; cantidad: number; ingresos_cop: number; costo_cop: number; utilidad_cop: number }[];
  productos_sin_ventas: string[];
  cajas: {
    id: string; abierta_en: string; cerrada_en: string; abierta_por: string;
    esperado_cop: number; contado_cop: number; diferencia_cop: number;
  }[];
  inventario_faltante_cop: number;
  inventario_sobrante_cop: number;
  inventario_diferencias: { nombre: string; diferencia: number; valor_cop: number }[];
  cuentas: { nombre: string; es_equipo: boolean; consumo_cop: number; saldo_cop: number }[];
}

interface InformeCrudo {
  jornada: { id: string; abierta_en: string; cerrada_en: string | null; abierta_por: string; notas: string | null };
  ventas: { numero: number; contado_cop: number; a_cuenta_cop: number };
  pagos: { medio: string; tipo: 'efectivo' | 'transferencia'; ventas_cop: number; abonos_cop: number }[];
  efectivo: {
    base_cop: number; ventas_cop: number; abonos_cop: number; gastos_cop: number;
    esperado_cop: number; contado_cop: number | null; diferencia_cop: number | null;
  };
  inventario: {
    nombre: string; inicial: number; nuevo: number; ajustes: number; vendido_contado: number; fiado: number;
    debe_quedar: number; conteo: number | null; diferencia: number | null; valor_diferencia_cop: number;
  }[];
  recibida: {
    hora: string; producto: string; unidades: number; proveedor: string | null; nota: string | null; costo_cop: number;
  }[];
  gastos: {
    hora: string; categoria: string; descripcion: string | null; metodo_pago: string; origen_dinero: string;
    sale_de_caja: boolean; monto_cop: number;
  }[];
  fiados: {
    nombre: string; celular: string; abierta_en: string; total_cop: number; pagado_cop: number; debe_cop: number;
  }[];
}

/** Reportes del negocio. Solo el administrador puede pedirlos (lo exige la base de datos). */
@Injectable({ providedIn: 'root' })
export class RegistroReportes {
  private readonly supabase = inject(Supabase).client;

  /** Resumen de un rango de fechas (formato AAAA-MM-DD, hora de Colombia). */
  async porFechas(desde: string, hasta: string): Promise<Reporte> {
    return this.pedir({ p_desde: desde, p_hasta: hasta, p_caja_id: null });
  }

  /** Resumen de una jornada: desde que se abrió la caja hasta que se cerró. */
  async porJornada(cajaId: string): Promise<Reporte> {
    return this.pedir({ p_desde: null, p_hasta: null, p_caja_id: cajaId });
  }

  /** El detalle completo de una jornada (inventario, gastos, cierre de efectivo, cuentas pendientes). */
  async informeJornada(cajaId: string): Promise<InformeJornada> {
    const { data, error } = await this.supabase.rpc('informe_jornada', { p_caja_id: cajaId });
    if (error) throw new Error(error.message);
    return this.mapearInforme(data as InformeCrudo);
  }

  /** Las últimas jornadas, para elegir cuál ver. */
  async jornadas(): Promise<Jornada[]> {
    const { data, error } = await this.supabase
      .from('cajas')
      .select('id, abierta_en, cerrada_en')
      .order('abierta_en', { ascending: false })
      .limit(30);

    if (error) throw new Error(error.message);

    return (data ?? []).map(c => ({
      id: c.id as string,
      abiertaEn: new Date(c.abierta_en as string),
      cerradaEn: c.cerrada_en ? new Date(c.cerrada_en as string) : null
    }));
  }

  private async pedir(parametros: Record<string, unknown>): Promise<Reporte> {
    const { data, error } = await this.supabase.rpc('reporte_periodo', parametros);
    if (error) throw new Error(error.message);
    return this.mapear(data as Cruda);
  }

  private mapearInforme(r: InformeCrudo): InformeJornada {
    return {
      jornada: {
        id: r.jornada.id,
        abiertaEn: new Date(r.jornada.abierta_en),
        cerradaEn: r.jornada.cerrada_en ? new Date(r.jornada.cerrada_en) : null,
        abiertaPor: r.jornada.abierta_por,
        notas: r.jornada.notas
      },
      ventas: { numero: r.ventas.numero, contado: r.ventas.contado_cop, aCuenta: r.ventas.a_cuenta_cop },
      pagos: r.pagos.map(p => ({ medio: p.medio, tipo: p.tipo, ventas: p.ventas_cop, abonos: p.abonos_cop })),
      efectivo: {
        base: r.efectivo.base_cop,
        ventas: r.efectivo.ventas_cop,
        abonos: r.efectivo.abonos_cop,
        gastos: r.efectivo.gastos_cop,
        esperado: r.efectivo.esperado_cop,
        contado: r.efectivo.contado_cop,
        diferencia: r.efectivo.diferencia_cop
      },
      inventario: r.inventario.map(i => ({
        nombre: i.nombre,
        inicial: i.inicial,
        nuevo: i.nuevo,
        ajustes: i.ajustes,
        vendidoContado: i.vendido_contado,
        fiado: i.fiado,
        debeQuedar: i.debe_quedar,
        conteo: i.conteo,
        diferencia: i.diferencia,
        valorDiferencia: i.valor_diferencia_cop
      })),
      recibida: r.recibida.map(m => ({
        hora: new Date(m.hora),
        producto: m.producto,
        unidades: m.unidades,
        proveedor: m.proveedor,
        nota: m.nota,
        costo: m.costo_cop
      })),
      gastos: r.gastos.map(g => ({
        hora: new Date(g.hora),
        categoria: g.categoria,
        descripcion: g.descripcion,
        metodoPago: g.metodo_pago,
        origen: g.origen_dinero,
        saleDeCaja: g.sale_de_caja,
        monto: g.monto_cop
      })),
      fiados: r.fiados.map(f => ({
        nombre: f.nombre,
        celular: f.celular,
        abiertaEn: new Date(f.abierta_en),
        total: f.total_cop,
        pagado: f.pagado_cop,
        debe: f.debe_cop
      }))
    };
  }

  private mapear(r: Cruda): Reporte {
    return {
      desde: r.desde,
      hasta: r.hasta,
      jornada: r.jornada
        ? {
            id: r.jornada.id,
            abiertaEn: new Date(r.jornada.abierta_en),
            cerradaEn: r.jornada.cerrada_en ? new Date(r.jornada.cerrada_en) : null,
            abiertaPor: r.jornada.abierta_por
          }
        : null,
      ventas: r.ventas_cop,
      numeroVentas: r.numero_ventas,
      anuladasNumero: r.anuladas_numero,
      anuladas: r.anuladas_cop,
      costo: r.costo_cop,
      lineasSinCosto: r.lineas_sin_costo,
      gastos: r.gastos_cop,
      compras: r.compras_cop,
      utilidadBruta: r.utilidad_bruta_cop,
      utilidadNeta: r.utilidad_neta_cop,
      cobradoPorMedio: Object.entries(r.cobrado_por_medio ?? {}).map(([medio, total]) => ({ medio, total })),
      porCobrar: { cuentas: r.por_cobrar.cuentas, saldo: r.por_cobrar.saldo_cop },
      porDia: r.por_dia.map(d => ({
        fecha: d.fecha, ventas: d.ventas_cop, costo: d.costo_cop, numeroVentas: d.numero_ventas
      })),
      porHora: r.por_hora.map(h => ({ hora: h.hora, ventas: h.ventas_cop, numeroVentas: h.numero_ventas })),
      productos: r.productos.map(p => ({
        nombre: p.nombre, cantidad: p.cantidad, ingresos: p.ingresos_cop,
        costo: p.costo_cop, utilidad: p.utilidad_cop
      })),
      productosSinVentas: r.productos_sin_ventas,
      cajas: r.cajas.map(c => ({
        id: c.id,
        abiertaEn: new Date(c.abierta_en),
        cerradaEn: new Date(c.cerrada_en),
        abiertaPor: c.abierta_por,
        esperado: c.esperado_cop,
        contado: c.contado_cop,
        diferencia: c.diferencia_cop
      })),
      inventarioFaltante: r.inventario_faltante_cop,
      inventarioSobrante: r.inventario_sobrante_cop,
      inventarioDiferencias: r.inventario_diferencias.map(d => ({
        nombre: d.nombre, diferencia: d.diferencia, valor: d.valor_cop
      })),
      cuentas: r.cuentas.map(c => ({
        nombre: c.nombre, esEquipo: c.es_equipo, consumo: c.consumo_cop, saldo: c.saldo_cop
      }))
    };
  }
}