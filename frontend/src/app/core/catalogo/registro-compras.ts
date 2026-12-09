import { inject, Injectable } from '@angular/core';
import { Supabase } from '../supabase';

export interface ProductoCompra {
  id: string;
  nombre: string;
  categoria: string;
  stock: number;
  costo: number;
}

export interface LineaCompra {
  productoId: string;
  cantidad: number;
  costoUnitario: number;
  proveedor: string | null;
  nota: string | null;
}

// Compras: entrada de mercancía al inventario (suma stock y recalcula el costo promedio)
@Injectable({ providedIn: 'root' })
export class RegistroCompras {
  private readonly supabase = inject(Supabase).client;

  /** Productos que se pueden comprar: activos y con control de inventario. */
  async productos(): Promise<ProductoCompra[]> {
    const [categorias, productos] = await Promise.all([
      this.supabase.from('categorias').select('id, nombre'),
      this.supabase
        .from('productos')
        .select('id, nombre, categoria_id, stock, costo_cop')
        .eq('activo', true)
        .eq('controla_stock', true)
        .order('orden')
    ]);

    if (categorias.error || productos.error) {
      throw new Error('No se pudieron cargar los productos');
    }

    const nombres = new Map(categorias.data.map(c => [c.id, c.nombre]));

    return productos.data.map(p => ({
      id: p.id,
      nombre: p.nombre,
      categoria: nombres.get(p.categoria_id ?? '') ?? 'Sin categoría',
      stock: p.stock,
      costo: p.costo_cop ?? 0
    }));
  }

  /** Registra la entrada de UN producto (la base de datos lo hace así). */
  async registrar(linea: LineaCompra): Promise<void> {
    const { error } = await this.supabase.rpc('registrar_compra', {
      p_producto_id: linea.productoId,
      p_cantidad: linea.cantidad,
      p_costo_unitario: linea.costoUnitario,
      p_proveedor: linea.proveedor,
      p_nota: linea.nota
    });
    if (error) throw new Error(error.message);
  }
}