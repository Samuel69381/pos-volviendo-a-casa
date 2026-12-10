import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Caja } from '../../../core/caja/caja';
import { DatosCierre, RegistroCierre } from '../../../core/caja/registro-cierre';

const SIN_DATOS: DatosCierre = {
  turno: { id: '—', responsable: '—', fecha: new Date(), horaApertura: '—', baseInicial: 0 },
  ventas: { efectivo: 0, nequi: 0, bancolombia: 0 },
  pagosCuentas: { efectivo: 0, nequi: 0, bancolombia: 0 },
  compras: { efectivo: 0, nequi: 0, bancolombia: 0, efectivoCaja: 0 },
  gastos: { efectivo: 0, nequi: 0, bancolombia: 0, efectivoCaja: 0 },
  inventario: { totalProductos: 0, productosVerificados: 0, productosConDiferencias: 0, completado: false },
  cuentasPendientes: { cantidad: 0, saldoTotal: 0 },
  efectivoEsperado: 0
};

@Component({
  selector: 'app-cierre-caja',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './cierre-caja.html',
  styleUrl: './cierre-caja.scss'
})
export class CierreCaja implements OnInit {
  private readonly api = inject(RegistroCierre);
  private readonly caja = inject(Caja);

  // Todo lo que viene de la base de datos vive en esta señal
  private readonly datos = signal<DatosCierre>(SIN_DATOS);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly cierreHecho = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  efectivoContado: number | null = null;
  observaciones = '';
  confirmacion = false;

  get turno() { return this.datos().turno; }
  get ventas() { return this.datos().ventas; }
  get pagosCuentas() { return this.datos().pagosCuentas; }
  get compras() { return this.datos().compras; }
  get gastos() { return this.datos().gastos; }
  get inventario() { return this.datos().inventario; }
  get cuentasPendientes() { return this.datos().cuentasPendientes; }

  get cierreRealizado(): boolean {
    return this.cierreHecho();
  }

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set('');
    try {
      this.datos.set(await this.api.cargar());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cargar el cierre');
    } finally {
      this.cargando.set(false);
    }
  }

  get totalVentas(): number {
    return this.ventas.efectivo + this.ventas.nequi + this.ventas.bancolombia;
  }

  get totalPagosCuentas(): number {
    return this.pagosCuentas.efectivo + this.pagosCuentas.nequi + this.pagosCuentas.bancolombia;
  }

  get totalCompras(): number {
    return this.compras.efectivo + this.compras.nequi + this.compras.bancolombia;
  }

  get totalGastos(): number {
    return this.gastos.efectivo + this.gastos.nequi + this.gastos.bancolombia;
  }

  get totalEfectivo(): number {
    return this.ventas.efectivo + this.pagosCuentas.efectivo;
  }

  get totalNequi(): number {
    return this.ventas.nequi + this.pagosCuentas.nequi;
  }

  get totalBancolombia(): number {
    return this.ventas.bancolombia + this.pagosCuentas.bancolombia;
  }

  get totalRecaudado(): number {
    return this.totalEfectivo + this.totalNequi + this.totalBancolombia;
  }

  /** Lo calcula la base de datos: base + efectivo cobrado − lo que salió de la caja. */
  get efectivoEsperado(): number {
    return this.datos().efectivoEsperado;
  }

  get conteoValido(): boolean {
    return this.efectivoContado !== null &&
      Number.isSafeInteger(this.efectivoContado) &&
      this.efectivoContado >= 0;
  }

  get diferencia(): number | null {
    if (!this.conteoValido) {
      return null;
    }

    return this.efectivoContado! - this.efectivoEsperado;
  }

  get estadoCuadre(): string {
    if (this.diferencia === null) {
      return 'Pendiente de conteo';
    }

    if (this.diferencia === 0) {
      return 'Caja cuadrada';
    }

    return this.diferencia < 0
      ? 'Faltante de efectivo'
      : 'Sobrante de efectivo';
  }

  get progresoInventario(): number {
    if (!this.inventario.totalProductos) {
      return 0;
    }

    return Math.round(
      this.inventario.productosVerificados /
      this.inventario.totalProductos * 100
    );
  }

  get requiereObservaciones(): boolean {
    return (
      this.diferencia !== null &&
      this.diferencia !== 0
    ) || this.inventario.productosConDiferencias > 0;
  }

  get puedeCerrar(): boolean {
    return this.conteoValido &&
      this.inventario.completado &&
      this.confirmacion &&
      !this.cierreRealizado &&
      !this.cargando() &&
      !this.guardando() &&
      (
        !this.requiereObservaciones ||
        this.observaciones.trim().length > 0
      );
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(valor);
  }

  porcentajeIngreso(valor: number): number {
    return this.totalRecaudado
      ? valor / this.totalRecaudado * 100
      : 0;
  }

  actualizarConteo(): void {
    this.confirmacion = false;
    this.mensaje.set('');
  }

  async cerrarCaja(): Promise<void> {
    if (!this.puedeCerrar) {
      return;
    }

    this.guardando.set(true);
    this.error.set('');

    try {
      const diferencia = await this.api.cerrar(this.efectivoContado as number, this.observaciones.trim());
      this.cierreHecho.set(true);

      const detalle = diferencia === 0
        ? 'La caja cuadró.'
        : `Diferencia de efectivo: ${this.formatoMoneda(diferencia)}.`;
      this.mensaje.set(`Caja cerrada. ${detalle} El inventario se ajustó a lo contado.`);

      // Actualiza el estado de la caja: ya no hay turno abierto
      await this.caja.cargar().catch(() => undefined);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cerrar la caja');
    } finally {
      this.guardando.set(false);
    }
  }

  reiniciarConteo(): void {
    if (this.cierreRealizado) {
      return;
    }

    this.efectivoContado = null;
    this.observaciones = '';
    this.confirmacion = false;
    this.mensaje.set('');
    this.error.set('');
  }
}
