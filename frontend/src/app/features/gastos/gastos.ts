import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { GastoRegistrado, RegistroGastos } from '../../core/caja/registro-gastos';

@Component({
  selector: 'app-gastos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './gastos.html',
  styleUrl: './gastos.scss'
})
export class Gastos implements OnInit {
  private readonly api = inject(RegistroGastos);

  categorias = [
    'Transporte',
    'Servicios públicos',
    'Mantenimiento',
    'Aseo',
    'Personal',
    'Otros'
  ];

  concepto = '';
  categoria = '';
  valor: number | null = null;
  metodoPago = 'Efectivo';
  origenDinero = 'Caja del turno';
  observaciones = '';

  busqueda = '';
  filtroCategoria = 'todas';

  readonly gastos = signal<GastoRegistrado[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    await this.cargarGastos();
  }

  /** Trae los gastos reales de la caja abierta. */
  async cargarGastos(): Promise<void> {
    this.cargando.set(true);
    try {
      this.gastos.set(await this.api.listar());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudieron cargar los gastos');
    } finally {
      this.cargando.set(false);
    }
  }

  get totalGastos(): number {
    return this.gastos().reduce((total, gasto) => total + gasto.valor, 0);
  }

  /** Lo que de verdad salió del efectivo de la caja (y se descuenta al cerrar). */
  get gastosEfectivo(): number {
    return this.gastos()
      .filter(gasto => gasto.saleDeCaja)
      .reduce((total, gasto) => total + gasto.valor, 0);
  }

  get totalRegistros(): number {
    return this.gastos().length;
  }

  get gastosFiltrados(): GastoRegistrado[] {
    const texto = this.busqueda.toLowerCase().trim();

    return this.gastos().filter(gasto => {
      const coincideBusqueda =
        gasto.concepto.toLowerCase().includes(texto) ||
        gasto.categoria.toLowerCase().includes(texto);

      const coincideCategoria =
        this.filtroCategoria === 'todas' ||
        gasto.categoria === this.filtroCategoria;

      return coincideBusqueda && coincideCategoria;
    });
  }

  get gastoValido(): boolean {
    return this.concepto.trim().length > 0 &&
      this.categorias.includes(this.categoria) &&
      this.valor !== null &&
      Number.isInteger(this.valor) &&
      this.valor > 0;
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(valor);
  }

  /** Recibe la fecha y hora guardada y la muestra como 09/12/2026 10:30 p. m. */
  formatoFecha(fecha: string): string {
    return new Date(fecha).toLocaleString('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  async registrarGasto(): Promise<void> {
    if (!this.gastoValido || this.guardando()) return;

    this.guardando.set(true);
    this.mensaje.set('');
    this.error.set('');

    try {
      await this.api.registrar({
        concepto: this.concepto.trim(),
        categoria: this.categoria,
        valor: this.valor as number,
        metodoPago: this.metodoPago,
        origenDinero: this.origenDinero,
        observaciones: this.observaciones.trim()
      });

      this.reiniciarFormulario();
      await this.cargarGastos();
      this.mensaje.set('Gasto registrado correctamente.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo registrar el gasto');
    } finally {
      this.guardando.set(false);
    }
  }

  private reiniciarFormulario(): void {
    this.concepto = '';
    this.categoria = '';
    this.valor = null;
    this.metodoPago = 'Efectivo';
    this.origenDinero = 'Caja del turno';
    this.observaciones = '';
  }

  limpiarFormulario(): void {
    this.reiniciarFormulario();
    this.mensaje.set('');
    this.error.set('');
  }
}
