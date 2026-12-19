import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RegistroGastos } from '../../../core/caja/registro-gastos';
import { LineaCompra, ProductoCompra, RegistroCompras } from '../../../core/catalogo/registro-compras';
import { Compras } from './compras';

describe('Compras', () => {
  let fixture: ComponentFixture<Compras>;
  let component: Compras;
  let guardadas: LineaCompra[];
  let fallarEn: string | null;

  // Datos falsos: no se toca la base de datos real
  const productos: ProductoCompra[] = [
    { id: 'p1', nombre: 'Coca-Cola', categoria: 'Bebidas', stock: 20, costo: 1800 },
    { id: 'p2', nombre: 'Agua Cristal', categoria: 'Bebidas', stock: 18, costo: 1000 }
  ];

  const apiFalsa = {
    productos: async () => productos,
    registrar: async (linea: LineaCompra) => {
      if (linea.productoId === fallarEn) throw new Error('Producto no encontrado');
      guardadas.push(linea);
    }
  };

  beforeEach(async () => {
    guardadas = [];
    fallarEn = null;

    await TestBed.configureTestingModule({
      imports: [Compras],
      providers: [{ provide: RegistroCompras, useValue: apiFalsa },
        // Las compras pagadas con la caja también se anotan como gasto
        { provide: RegistroGastos, useValue: { registrar: async () => {} } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Compras);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('se crea', () => {
    expect(component).toBeTruthy();
  });

  it('carga los productos', () => {
    expect(component.productos().length).toBe(2);
    expect(component.cargando()).toBe(false);
  });

  it('agrega un producto y suma la cantidad si se agrega otra vez', () => {
    component.agregarProducto(productos[0]);
    component.agregarProducto(productos[0]);

    expect(component.detalleCompra.length).toBe(1);
    expect(component.detalleCompra[0].cantidad).toBe(2);
    expect(component.detalleCompra[0].costoUnitario).toBe(1800);
  });

  it('calcula unidades y total de la compra', () => {
    component.agregarProducto(productos[0]);
    component.agregarProducto(productos[1]);
    component.detalleCompra[0].cantidad = 10; // 10 x 1800 = 18.000
    component.detalleCompra[1].cantidad = 5;  // 5 x 1000  = 5.000

    expect(component.totalUnidades).toBe(15);
    expect(component.totalCompra).toBe(23000);
  });

  it('no es válida si está vacía o tiene cantidad o costo inválidos', () => {
    expect(component.compraValida).toBe(false);

    component.agregarProducto(productos[0]);
    expect(component.compraValida).toBe(true);

    component.detalleCompra[0].cantidad = 0;
    expect(component.compraValida).toBe(false);

    component.detalleCompra[0].cantidad = 3;
    component.detalleCompra[0].costoUnitario = 0;
    expect(component.compraValida).toBe(false);
  });

  it('filtra los productos por nombre', () => {
    component.busqueda = 'agua';

    expect(component.productosFiltrados.length).toBe(1);
    expect(component.productosFiltrados[0].nombre).toBe('Agua Cristal');
  });

  it('elimina un producto del detalle', () => {
    component.agregarProducto(productos[0]);
    component.eliminarProducto('p1');

    expect(component.detalleCompra.length).toBe(0);
  });

  it('registra cada producto con proveedor y nota, y limpia el formulario', async () => {
    component.proveedor = 'Distribuidora Caribe';
    component.metodoPago = 'Efectivo';
    component.referencia = 'F-123';
    component.agregarProducto(productos[0]);
    component.agregarProducto(productos[1]);
    component.detalleCompra[0].cantidad = 10;

    await component.registrarCompra();

    expect(guardadas.length).toBe(2);
    expect(guardadas[0].productoId).toBe('p1');
    expect(guardadas[0].cantidad).toBe(10);
    expect(guardadas[0].proveedor).toBe('Distribuidora Caribe');
    expect(guardadas[0].nota).toContain('Pago: Efectivo');
    expect(guardadas[0].nota).toContain('Ref: F-123');
    expect(component.detalleCompra.length).toBe(0);
    expect(component.mensaje()).toContain('Compra registrada');
  });

  it('manda proveedor vacío como null', async () => {
    component.agregarProducto(productos[0]);
    await component.registrarCompra();

    expect(guardadas[0].proveedor).toBeNull();
  });

  it('si falla un producto, deja en la lista solo el que falló', async () => {
    component.agregarProducto(productos[0]);
    component.agregarProducto(productos[1]);
    fallarEn = 'p2';

    await component.registrarCompra();

    expect(guardadas.length).toBe(1);
    expect(component.detalleCompra.length).toBe(1);
    expect(component.detalleCompra[0].producto.id).toBe('p2');
    expect(component.error()).toContain('Se guardaron 1 de 2');
    expect(component.error()).toContain('Agua Cristal');
  });

  it('no registra nada si la compra no es válida', async () => {
    await component.registrarCompra();

    expect(guardadas.length).toBe(0);
  });
});