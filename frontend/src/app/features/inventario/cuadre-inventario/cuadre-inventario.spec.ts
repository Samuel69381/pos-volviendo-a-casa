import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Catalogo } from '../../../core/catalogo/catalogo';
import { Cuadre, FilaCuadre } from '../../../core/catalogo/cuadre';
import { CuadreInventario } from './cuadre-inventario';

describe('CuadreInventario', () => {
  let fixture: ComponentFixture<CuadreInventario>;
  let component: CuadreInventario;
  let conteosGuardados: { id: string; contado: number }[];

  // Datos falsos: no se toca la base de datos real
  const filas: FilaCuadre[] = [
    { producto_id: 'p1', producto: 'Coca-Cola', inicial: 8, comprado: 4, vendido: 2,
      ajustes: 0, debe_haber: 10, contado: null, diferencia: null },
    { producto_id: 'p2', producto: 'Agua Cristal', inicial: 5, comprado: 0, vendido: 0,
      ajustes: 0, debe_haber: 5, contado: null, diferencia: null }
  ];

  const cuadreFalso = {
    cargar: async () => filas,
    contar: async (id: string, contado: number) => {
      conteosGuardados.push({ id, contado });
    }
  };

  const catalogoFalso = {
    cargar: async () => {},
    categorias: () => [{ id: 'c1', nombre: 'Bebidas' }],
    productos: () => [
      { id: 'p1', nombre: 'Coca-Cola', categoria_id: 'c1' },
      { id: 'p2', nombre: 'Agua Cristal', categoria_id: 'c1' }
    ]
  };

  beforeEach(async () => {
    conteosGuardados = [];

    await TestBed.configureTestingModule({
      imports: [CuadreInventario],
      providers: [
        { provide: Cuadre, useValue: cuadreFalso },
        { provide: Catalogo, useValue: catalogoFalso }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CuadreInventario);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('se crea', () => {
    expect(component).toBeTruthy();
  });

  it('carga los productos con su categoría y todos quedan pendientes', () => {
    expect(component.totalProductos).toBe(2);
    expect(component.productos()[0].categoria).toBe('Bebidas');
    expect(component.productosPendientes).toBe(2);
    expect(component.progreso).toBe(0);
  });

  it('calcula el progreso y las diferencias', () => {
    component.productos()[0].conteo = 10; // esperado 10 → correcto
    component.productos()[1].conteo = 4;  // esperado 5  → faltante de 1

    expect(component.productosContados).toBe(2);
    expect(component.progreso).toBe(100);
    expect(component.diferencia(component.productos()[0])).toBe(0);
    expect(component.diferencia(component.productos()[1])).toBe(-1);
    expect(component.productosConDiferencias).toBe(1);
  });

  it('no acepta conteos negativos', () => {
    component.productos()[0].conteo = -3;
    expect(component.conteoValido(component.productos()[0])).toBe(false);
  });

  it('filtra por pendientes', () => {
    component.productos()[0].conteo = 10;
    component.filtro = 'pendientes';

    expect(component.productosFiltrados.length).toBe(1);
    expect(component.productosFiltrados[0].nombre).toBe('Agua Cristal');
  });

  it('no guarda si todavía hay productos pendientes', async () => {
    component.productos()[0].conteo = 10;
    await component.finalizarCuadre();

    expect(conteosGuardados.length).toBe(0);
  });

  it('guarda el conteo de todos los productos al finalizar', async () => {
    component.productos()[0].conteo = 10;
    component.productos()[1].conteo = 4;
    await component.finalizarCuadre();

    expect(conteosGuardados).toEqual([
      { id: 'p1', contado: 10 },
      { id: 'p2', contado: 4 }
    ]);
    expect(component.mensaje()).toContain('Cuadre guardado');
  });
});