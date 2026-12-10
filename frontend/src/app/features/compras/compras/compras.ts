import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RegistroGastos } from '../../../core/caja/registro-gastos';
import { ProductoCompra, RegistroCompras } from '../../../core/catalogo/registro-compras';

interface DetalleCompra {
  producto: ProductoCompra;
  cantidad: number;
  costoUnitario: number;
}

// Las compras pagadas también se registran como gasto con esta categoría.
// El Cierre de caja la usa para separar "Compras" de "Gastos".
const CATEGORIA_COMPRA = 'Compra de mercancía';

@Component({
  selector: 'app-compras',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './compras.html',
  styleUrl: './compras.scss'
})
export class Compras implements OnInit {
  private readonly api = inject(RegistroCompras);
  private readonly gastosApi = inject(RegistroGastos);

  proveedor = '';
  fecha = this.obtenerFechaLocal();
  metodoPago = 'Efectivo';
  origenDinero = 'Caja del turno';
  referencia = '';
  observaciones = '';

  busqueda = '';

  readonly productos = signal<ProductoCompra[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  detalleCompra: DetalleCompra[] = [];

  async ngOnInit(): Promise<void> {
    await this.cargarProductos();
  }

  /** Trae los productos reales (con su stock y costo actual). */
  async cargarProductos(): Promise<void> {
    this.cargando.set(true);
    try {
      this.productos.set(await this.api.productos());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudieron cargar los productos');
    } finally {
      this.cargando.set(false);
    }
  }

  obtenerFechaLocal(): string {
    const fecha = new Date();

    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, '0');
    const day = String(fecha.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  get productosFiltrados(): ProductoCompra[] {
    const texto = this.busqueda.toLowerCase().trim();

    return this.productos().filter(producto =>
      producto.nombre.toLowerCase().includes(texto) ||
      producto.categoria.toLowerCase().includes(texto)
    );
  }

  agregarProducto(producto: ProductoCompra): void {
    const existente = this.detalleCompra.find(
      item => item.producto.id === producto.id
    );

    if (existente) {
      existente.cantidad++;
    } else {
      this.detalleCompra.push({
        producto,
        cantidad: 1,
        costoUnitario: producto.costo
      });
    }

    this.mensaje.set('');
  }

  eliminarProducto(id: string): void {
    this.detalleCompra = this.detalleCompra.filter(
      item => item.producto.id !== id
    );

    this.mensaje.set('');
  }

  subtotal(item: DetalleCompra): number {
    return (item.cantidad || 0) * (item.costoUnitario || 0);
  }

  get totalUnidades(): number {
    return this.detalleCompra.reduce(
      (total, item) => total + (item.cantidad || 0), 0
    );
  }

  get totalCompra(): number {
    return this.detalleCompra.reduce(
      (total, item) => total + this.subtotal(item), 0
    );
  }

  get compraValida(): boolean {
    return !!this.fecha &&
      this.detalleCompra.length > 0 &&
      this.detalleCompra.every(item =>
        Number.isInteger(item.cantidad) &&
        item.cantidad > 0 &&
        Number.isInteger(item.costoUnitario) &&
        item.costoUnitario > 0
      );
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(valor);
  }

  private reiniciarFormulario(): void {
    this.proveedor = '';
    this.fecha = this.obtenerFechaLocal();
    this.metodoPago = 'Efectivo';
    this.origenDinero = 'Caja del turno';
    this.referencia = '';
    this.observaciones = '';
    this.detalleCompra = [];
    this.busqueda = '';
  }

  limpiarCompra(): void {
    this.reiniciarFormulario();
    this.mensaje.set('');
    this.error.set('');
  }

  /** La base de datos solo tiene "proveedor" y "nota": el resto de datos va dentro de la nota. */
  private armarNota(): string | null {
    const partes: string[] = [`Pago: ${this.metodoPago}`];

    if (this.metodoPago !== 'Crédito') partes.push(`Origen: ${this.origenDinero}`);
    if (this.referencia.trim()) partes.push(`Ref: ${this.referencia.trim()}`);
    if (this.fecha !== this.obtenerFechaLocal()) partes.push(`Fecha de la compra: ${this.fecha}`);
    if (this.observaciones.trim()) partes.push(this.observaciones.trim());

    return partes.join(' · ');
  }

  /**
   * Registra el pago de lo que ya quedó guardado como un gasto "Compra de mercancía".
   * Si se pagó en efectivo de la caja, el Cierre de caja lo descuenta del efectivo esperado.
   * A crédito no hay pago todavía, así que no se registra nada.
   */
  private async registrarPago(valor: number): Promise<void> {
    if (valor <= 0 || this.metodoPago === 'Crédito') return;

    const proveedor = this.proveedor.trim();
    await this.gastosApi.registrar({
      concepto: proveedor ? `Compra a ${proveedor}` : 'Compra de mercancía',
      categoria: CATEGORIA_COMPRA,
      valor,
      metodoPago: this.metodoPago,
      origenDinero: this.origenDinero,
      observaciones: this.referencia.trim() ? `Ref: ${this.referencia.trim()}` : ''
    });
  }

  /**
   * Guarda producto por producto. Los que ya quedaron guardados salen de la lista,
   * así que si algo falla a la mitad puedes corregir y reintentar sin duplicar.
   */
  async registrarCompra(): Promise<void> {
    if (!this.compraValida || this.guardando()) return;

    this.guardando.set(true);
    this.mensaje.set('');
    this.error.set('');

    const pendientes = [...this.detalleCompra];
    const unidades = this.totalUnidades;
    const nota = this.armarNota();
    const proveedor = this.proveedor.trim() || null;
    let guardados = 0;
    let valorGuardado = 0;
    let actual = '';
    let fallo = '';

    try {
      for (const item of pendientes) {
        actual = item.producto.nombre;
        await this.api.registrar({
          productoId: item.producto.id,
          cantidad: item.cantidad,
          costoUnitario: item.costoUnitario,
          proveedor,
          nota
        });
        guardados++;
        valorGuardado += this.subtotal(item);
        this.detalleCompra = this.detalleCompra.filter(d => d !== item);
      }
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'Error desconocido';
      fallo =
        `Se guardaron ${guardados} de ${pendientes.length} productos. Falló "${actual}": ${motivo}. ` +
        `Los ya guardados salieron de la lista; corrige y vuelve a registrar.`;
    }

    // El pago se registra por lo que sí quedó guardado
    let falloPago = '';
    try {
      await this.registrarPago(valorGuardado);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'Error desconocido';
      falloPago =
        `La mercancía quedó registrada, pero no se pudo registrar el pago (${this.formatoMoneda(valorGuardado)}): ` +
        `${motivo}. Regístralo en Gastos con la categoría "${CATEGORIA_COMPRA}".`;
    }

    if (fallo) {
      this.error.set(falloPago ? `${fallo} ${falloPago}` : fallo);
    } else {
      this.reiniciarFormulario();
      if (falloPago) {
        this.error.set(falloPago);
      } else {
        this.mensaje.set(
          `Compra registrada: ${guardados} producto(s), ${unidades} unidades. El inventario ya está actualizado.`
        );
      }
    }

    this.guardando.set(false);
    await this.cargarProductos();
  }
}