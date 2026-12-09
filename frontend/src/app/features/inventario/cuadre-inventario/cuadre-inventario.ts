import { CommonModule } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Catalogo } from '../../../core/catalogo/catalogo';
import { Cuadre } from '../../../core/catalogo/cuadre';

interface ProductoInventario {
  id: string;
  nombre: string;
  categoria: string;
  inicial: number;
  compras: number;
  ventas: number;
  ajustes: number;
  esperado: number;
  conteo: number | null;
}

type FiltroCuadre = 'todos' | 'pendientes' | 'diferencias' | 'correctos';

@Component({
  selector: 'app-cuadre-inventario',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './cuadre-inventario.html',
  styleUrl: './cuadre-inventario.scss'
})
export class CuadreInventario implements OnInit {
  private readonly cuadre = inject(Cuadre);
  private readonly catalogo = inject(Catalogo);

  busqueda = '';
  filtro: FiltroCuadre = 'todos';

  readonly productos = signal<ProductoInventario[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  /** Trae el cuadre de la caja abierta y le pega la categoría de cada producto. */
  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set('');
    try {
      const [filas] = await Promise.all([this.cuadre.cargar(), this.catalogo.cargar()]);

      const categorias = new Map(this.catalogo.categorias().map(c => [c.id, c.nombre]));
      const categoriaDe = new Map(
        this.catalogo.productos().map(p => [p.id, categorias.get(p.categoria_id ?? '') ?? 'Sin categoría'])
      );

      this.productos.set(
        filas.map(f => ({
          id: f.producto_id,
          nombre: f.producto,
          categoria: categoriaDe.get(f.producto_id) ?? 'Sin categoría',
          inicial: f.inicial,
          compras: f.comprado,
          ventas: f.vendido,
          ajustes: f.ajustes,
          esperado: f.debe_haber,
          conteo: f.contado
        }))
      );
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cargar el cuadre');
    } finally {
      this.cargando.set(false);
    }
  }

  stockEsperado(p: ProductoInventario): number {
    return p.esperado;
  }

  conteoValido(p: ProductoInventario): boolean {
    return typeof p.conteo === 'number' && Number.isInteger(p.conteo) && p.conteo >= 0;
  }

  diferencia(p: ProductoInventario): number | null {
    return this.conteoValido(p) ? (p.conteo as number) - p.esperado : null;
  }

  get totalProductos(): number {
    return this.productos().length;
  }

  get productosContados(): number {
    return this.productos().filter(p => this.conteoValido(p)).length;
  }

  get productosPendientes(): number {
    return this.totalProductos - this.productosContados;
  }

  get productosConDiferencias(): number {
    return this.productos().filter(p => {
      const d = this.diferencia(p);
      return d !== null && d !== 0;
    }).length;
  }

  get progreso(): number {
    return this.totalProductos === 0 ? 0 : Math.round((this.productosContados / this.totalProductos) * 100);
  }

  get productosFiltrados(): ProductoInventario[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.productos().filter(p => {
      const coincide =
        !texto || p.nombre.toLowerCase().includes(texto) || p.categoria.toLowerCase().includes(texto);

      const d = this.diferencia(p);
      const cumpleFiltro =
        this.filtro === 'todos' ||
        (this.filtro === 'pendientes' && d === null) ||
        (this.filtro === 'diferencias' && d !== null && d !== 0) ||
        (this.filtro === 'correctos' && d === 0);

      return coincide && cumpleFiltro;
    });
  }

  actualizarConteo(): void {
    this.mensaje.set('');
  }

  /** Borra los conteos escritos en pantalla (no toca lo ya guardado en la base de datos). */
  limpiarConteo(): void {
    this.productos.update(lista => lista.map(p => ({ ...p, conteo: null })));
    this.mensaje.set('');
  }

  /** Guarda el conteo de todos los productos. El stock real se corrige al cerrar la caja. */
  async finalizarCuadre(): Promise<void> {
    if (this.productosPendientes > 0 || this.guardando()) return;

    this.guardando.set(true);
    this.error.set('');
    this.mensaje.set('');
    try {
      for (const p of this.productos()) {
        await this.cuadre.contar(p.id, p.conteo as number);
      }
      await this.cargar();
      this.mensaje.set('Cuadre guardado. El stock se corregirá con lo contado al cerrar la caja.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo guardar el cuadre');
    } finally {
      this.guardando.set(false);
    }
  }
}