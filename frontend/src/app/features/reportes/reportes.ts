import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  InformeInventario, InformeJornada, Jornada, RegistroReportes, Reporte
} from '../../core/reportes/registro-reportes';

type Modo = 'jornada' | 'fechas';
type Rango = 'hoy' | 'ayer' | '7dias' | 'mes' | 'personalizado';

/** Una frase del resumen: dice qué pasó y si hay algo que atender. */
export interface Conclusion {
  nivel: 'bien' | 'atencion' | 'info';
  texto: string;
}

// Fecha local como AAAA-MM-DD (sin pasar por UTC, que de noche cambia el día)
const aTexto = (fecha: Date): string => {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
};

@Component({
  selector: 'app-reportes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reportes.html',
  styleUrl: './reportes.scss'
})
export class Reportes implements OnInit {

  private readonly api = inject(RegistroReportes);

  // Lo que llega de la base de datos va en signals para que la pantalla se actualice sola
  readonly reporte = signal<Reporte | null>(null);
  readonly informe = signal<InformeJornada | null>(null);
  readonly jornadas = signal<Jornada[]>([]);
  readonly cargando = signal(true);
  readonly error = signal('');

  modo: Modo = 'fechas';
  rango: Rango = 'hoy';
  desde = aTexto(new Date());
  hasta = aTexto(new Date());
  jornadaId = '';

  // Evita que una respuesta lenta pise a una más reciente
  private solicitud = 0;

  async ngOnInit(): Promise<void> {
    try {
      this.jornadas.set(await this.api.jornadas());
    } catch {
      // Si no se pueden listar, igual se puede ver por fechas
    }

    const ultimaCerrada = this.jornadasCerradas[0];

    if (ultimaCerrada) {
      this.modo = 'jornada';
      this.jornadaId = ultimaCerrada.id;
    }

    await this.cargar();
  }

  get jornadasCerradas(): Jornada[] {
    return this.jornadas().filter(j => j.cerradaEn !== null);
  }

  // ---------- Cambios de filtro ----------

  async elegirModo(modo: Modo): Promise<void> {
    if (modo === this.modo) return;

    if (modo === 'jornada' && this.jornadasCerradas.length === 0) {
      this.error.set('Todavía no hay cajas cerradas para ver por jornada.');
      return;
    }

    this.modo = modo;

    if (modo === 'jornada' && !this.jornadaId) {
      this.jornadaId = this.jornadasCerradas[0].id;
    }

    await this.cargar();
  }

  async cambiarJornada(id: string): Promise<void> {
    this.jornadaId = id;
    await this.cargar();
  }

  async elegirRango(rango: Rango): Promise<void> {
    this.rango = rango;

    const hoy = new Date();

    if (rango === 'hoy') {
      this.desde = this.hasta = aTexto(hoy);
    } else if (rango === 'ayer') {
      const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
      this.desde = this.hasta = aTexto(ayer);
    } else if (rango === '7dias') {
      this.desde = aTexto(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6));
      this.hasta = aTexto(hoy);
    } else if (rango === 'mes') {
      this.desde = aTexto(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
      this.hasta = aTexto(hoy);
    } else {
      return; // personalizado: espera a que escoja las fechas y presione "Ver reporte"
    }

    await this.cargar();
  }

  get fechasValidas(): boolean {
    return !!this.desde && !!this.hasta && this.desde <= this.hasta;
  }

  async verPersonalizado(): Promise<void> {
    if (!this.fechasValidas) return;
    await this.cargar();
  }

  async cargar(): Promise<void> {
    const numero = ++this.solicitud;

    this.cargando.set(true);
    this.error.set('');

    try {
      const porJornada = this.modo === 'jornada' && !!this.jornadaId;

      // Por jornada se pide también el detalle para el informe completo
      const [datos, detalle] = porJornada
        ? await Promise.all([this.api.porJornada(this.jornadaId), this.api.informeJornada(this.jornadaId)])
        : [await this.api.porFechas(this.desde, this.hasta), null];

      if (numero !== this.solicitud) return;
      this.reporte.set(datos);
      this.informe.set(detalle);
    } catch (e) {
      if (numero !== this.solicitud) return;
      this.reporte.set(null);
      this.informe.set(null);
      this.error.set(e instanceof Error ? e.message : 'No se pudo cargar el reporte');
    } finally {
      if (numero === this.solicitud) this.cargando.set(false);
    }
  }

  // ---------- Informe de la jornada ----------

  /** Productos que tuvieron algún movimiento; los demás solo estorban en el informe. */
  get inventarioConMovimiento(): InformeInventario[] {
    return (this.informe()?.inventario ?? []).filter(i =>
      i.inicial !== 0 || i.nuevo !== 0 || i.ajustes !== 0 || i.vendidoContado !== 0 ||
      i.fiado !== 0 || (i.conteo ?? 0) !== 0 || (i.diferencia ?? 0) !== 0);
  }

  get productosSinMovimiento(): number {
    return (this.informe()?.inventario.length ?? 0) - this.inventarioConMovimiento.length;
  }

  get totalRecibido(): number {
    return this.informe()?.recibida.reduce((suma, m) => suma + m.costo, 0) ?? 0;
  }

  get unidadesRecibidas(): number {
    return this.informe()?.recibida.reduce((suma, m) => suma + m.unidades, 0) ?? 0;
  }

  get totalGastosInforme(): number {
    return this.informe()?.gastos.reduce((suma, g) => suma + g.monto, 0) ?? 0;
  }

  get totalFiados(): number {
    return this.informe()?.fiados.reduce((suma, f) => suma + f.debe, 0) ?? 0;
  }

  get transferenciasRegistradas(): number {
    return this.informe()?.pagos
      .filter(p => p.tipo === 'transferencia')
      .reduce((suma, p) => suma + p.ventas + p.abonos, 0) ?? 0;
  }

  /** Abre el diálogo de imprimir; allí se elige "Guardar como PDF". */
  imprimir(): void {
    const tituloAnterior = document.title;
    const r = this.reporte();
    const dia = r?.jornada ? aTexto(r.jornada.abiertaEn) : `${this.desde}_a_${this.hasta}`;

    document.title = `Informe ${dia}`;
    window.print();
    document.title = tituloAnterior;
  }

  // ---------- Formato ----------

  moneda(valor: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(valor);
  }

  porcentaje(parte: number, total: number): string {
    if (!total) return '—';
    return `${Math.round((parte / total) * 100)} %`;
  }

  /** Ancho de las barras de los gráficos, relativo al valor más alto. */
  ancho(valor: number, maximo: number): number {
    return maximo > 0 ? Math.max(3, Math.round((valor / maximo) * 100)) : 0;
  }

  maximoDia(r: Reporte): number {
    return Math.max(0, ...r.porDia.map(d => d.ventas));
  }

  maximoHora(r: Reporte): number {
    return Math.max(0, ...r.porHora.map(h => h.ventas));
  }

  horaTexto(hora: number): string {
    const sufijo = hora < 12 ? 'a. m.' : 'p. m.';
    const doce = hora % 12 === 0 ? 12 : hora % 12;
    return `${doce} ${sufijo}`;
  }

  get ticketPromedio(): number {
    const r = this.reporte();
    return r && r.numeroVentas > 0 ? Math.round(r.ventas / r.numeroVentas) : 0;
  }

  get totalCobrado(): number {
    return this.reporte()?.cobradoPorMedio.reduce((suma, m) => suma + m.total, 0) ?? 0;
  }

  get diferenciaCajas(): number {
    return this.reporte()?.cajas.reduce((suma, c) => suma + c.diferencia, 0) ?? 0;
  }

  // ---------- Conclusiones ----------

  /** El resumen en palabras: lo que el administrador necesita saber sin leer las tablas. */
  get conclusiones(): Conclusion[] {
    const r = this.reporte();
    if (!r) return [];

    if (r.numeroVentas === 0) {
      return [{ nivel: 'info', texto: 'No hay ventas registradas en este periodo.' }];
    }

    const lista: Conclusion[] = [];
    const m = (valor: number) => this.moneda(valor);

    // 1. Cómo le fue
    if (r.utilidadNeta >= 0) {
      lista.push({
        nivel: 'bien',
        texto: `Vendiste ${m(r.ventas)} en ${r.numeroVentas} ventas. Al descontar el costo de la mercancía (${m(r.costo)}) y los gastos (${m(r.gastos)}), te quedó una utilidad de ${m(r.utilidadNeta)}, el ${this.porcentaje(r.utilidadNeta, r.ventas)} de lo vendido.`
      });
    } else {
      lista.push({
        nivel: 'atencion',
        texto: `Vendiste ${m(r.ventas)} en ${r.numeroVentas} ventas, pero el costo de la mercancía (${m(r.costo)}) y los gastos (${m(r.gastos)}) fueron mayores: el periodo cerró con una pérdida de ${m(Math.abs(r.utilidadNeta))}.`
      });
    }

    // 2. Confiabilidad de la utilidad
    if (r.lineasSinCosto > 0) {
      lista.push({
        nivel: 'atencion',
        texto: `${r.lineasSinCosto} producto(s) se vendieron sin costo registrado, así que la utilidad puede salir más alta de lo real. Registra sus compras para que el costo quede guardado.`
      });
    }

    // 3. Productos
    if (r.productos.length > 0) {
      const masUtilidad = [...r.productos].sort((a, b) => b.utilidad - a.utilidad)[0];
      const masVendido = [...r.productos].sort((a, b) => b.cantidad - a.cantidad)[0];

      lista.push({
        nivel: 'info',
        texto: masUtilidad.nombre === masVendido.nombre
          ? `${masUtilidad.nombre} es el producto estrella: el más vendido (${masVendido.cantidad} unidades) y el que más utilidad deja (${m(masUtilidad.utilidad)}).`
          : `El que más utilidad deja es ${masUtilidad.nombre} (${m(masUtilidad.utilidad)}); el más vendido es ${masVendido.nombre} (${masVendido.cantidad} unidades).`
      });

      const sinGanancia = r.productos.filter(p => p.costo > 0 && p.utilidad <= 0);
      if (sinGanancia.length > 0) {
        lista.push({
          nivel: 'atencion',
          texto: `Se vendieron sin ganancia: ${sinGanancia.map(p => p.nombre).join(', ')}. Revisa su precio o su costo.`
        });
      }
    }

    // 4. Cuándo se vende más
    if (this.modo === 'fechas' && r.porDia.length > 1) {
      const orden = [...r.porDia].sort((a, b) => b.ventas - a.ventas);
      lista.push({
        nivel: 'info',
        texto: `El mejor día fue el ${this.fechaCorta(orden[0].fecha)} (${m(orden[0].ventas)}) y el más flojo el ${this.fechaCorta(orden[orden.length - 1].fecha)} (${m(orden[orden.length - 1].ventas)}).`
      });
    }

    if (r.porHora.length > 0) {
      const pico = [...r.porHora].sort((a, b) => b.ventas - a.ventas)[0];
      lista.push({
        nivel: 'info',
        texto: `La hora con más ventas es ${this.horaTexto(pico.hora)} (${m(pico.ventas)}).`
      });
    }

    // 5. Efectivo de las cajas cerradas
    if (r.cajas.length > 0) {
      const conDiferencia = r.cajas.filter(c => c.diferencia !== 0);
      const etiqueta = r.cajas.length === 1 ? 'La caja' : `Las ${r.cajas.length} cajas`;

      if (conDiferencia.length === 0) {
        lista.push({ nivel: 'bien', texto: `${etiqueta} cuadró exacto: el efectivo contado fue igual al esperado.` });
      } else {
        const faltante = conDiferencia.filter(c => c.diferencia < 0).reduce((s, c) => s + c.diferencia, 0);
        const sobrante = conDiferencia.filter(c => c.diferencia > 0).reduce((s, c) => s + c.diferencia, 0);
        const partes: string[] = [];
        if (faltante < 0) partes.push(`faltaron ${m(Math.abs(faltante))}`);
        if (sobrante > 0) partes.push(`sobraron ${m(sobrante)}`);

        lista.push({
          nivel: 'atencion',
          texto: `En ${conDiferencia.length} de ${r.cajas.length} cierre(s) el efectivo no cuadró: ${partes.join(' y ')}.`
        });
      }
    }

    // 6. Inventario contado en esos cierres
    if (r.inventarioFaltante < 0 || r.inventarioSobrante > 0) {
      const peores = r.inventarioDiferencias.slice(0, 3)
        .map(d => `${d.nombre} (${d.diferencia > 0 ? '+' : ''}${d.diferencia})`)
        .join(', ');
      const partes: string[] = [];
      if (r.inventarioFaltante < 0) partes.push(`faltó mercancía por ${m(Math.abs(r.inventarioFaltante))}`);
      if (r.inventarioSobrante > 0) partes.push(`sobró mercancía por ${m(r.inventarioSobrante)}`);

      lista.push({
        nivel: 'atencion',
        texto: `Al contar el inventario ${partes.join(' y ')}, al costo. Los más afectados: ${peores}.`
      });
    } else if (r.cajas.length > 0) {
      lista.push({ nivel: 'bien', texto: 'El inventario contado coincidió con lo que debía haber.' });
    }

    // 7. Plata pendiente y anulaciones
    if (r.porCobrar.cuentas > 0 && r.porCobrar.saldo > 0) {
      lista.push({
        nivel: 'atencion',
        texto: `Hay ${r.porCobrar.cuentas} cuenta(s) abiertas con ${m(r.porCobrar.saldo)} por cobrar: consumos que ya salieron y todavía no se pagan.`
      });
    }

    if (r.anuladasNumero > 0) {
      lista.push({
        nivel: 'atencion',
        texto: `Se anularon ${r.anuladasNumero} venta(s) por ${m(r.anuladas)}. Conviene revisar el motivo si no las esperabas.`
      });
    }

    // 8. Contexto
    if (r.compras > 0) {
      lista.push({
        nivel: 'info',
        texto: `Compraste mercancía por ${m(r.compras)}. Eso es inventario, no un gasto: pesa en la utilidad solo cuando se vende.`
      });
    }

    if (r.productosSinVentas.length > 0) {
      lista.push({
        nivel: 'info',
        texto: `No se vendieron: ${r.productosSinVentas.slice(0, 6).join(', ')}${r.productosSinVentas.length > 6 ? ` y ${r.productosSinVentas.length - 6} más` : ''}.`
      });
    }

    return lista;
  }

  private fechaCorta(fecha: string): string {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' })
      .format(new Date(anio, mes - 1, dia));
  }
}