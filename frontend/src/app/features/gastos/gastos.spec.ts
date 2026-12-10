import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GastoRegistrado, NuevoGasto, RegistroGastos } from '../../core/caja/registro-gastos';
import { Gastos } from './gastos';

describe('Gastos', () => {
  let fixture: ComponentFixture<Gastos>;
  let component: Gastos;
  let registrados: NuevoGasto[];
  let fallar: boolean;

  // Datos falsos: no se toca la base de datos real
  const existentes: GastoRegistrado[] = [
    { id: 'g1', concepto: 'Transporte de mercancía', categoria: 'Transporte',
      fecha: '2026-12-09T15:00:00Z', valor: 15000, metodoPago: 'Efectivo',
      origenDinero: 'Caja del turno', saleDeCaja: true, observaciones: '' },
    { id: 'g2', concepto: 'Reparación de ventilador', categoria: 'Mantenimiento',
      fecha: '2026-12-09T16:00:00Z', valor: 35000, metodoPago: 'Nequi',
      origenDinero: 'Recursos externos', saleDeCaja: false, observaciones: '' }
  ];

  const apiFalsa = {
    listar: async () => existentes,
    registrar: async (gasto: NuevoGasto) => {
      if (fallar) throw new Error('No hay caja abierta');
      registrados.push(gasto);
    }
  };

  beforeEach(async () => {
    registrados = [];
    fallar = false;

    await TestBed.configureTestingModule({
      imports: [Gastos],
      providers: [{ provide: RegistroGastos, useValue: apiFalsa }]
    }).compileComponents();

    fixture = TestBed.createComponent(Gastos);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function llenarFormulario(): void {
    component.concepto = '  Bolsas de basura  ';
    component.categoria = 'Aseo';
    component.valor = 8000;
  }

  it('se crea', () => {
    expect(component).toBeTruthy();
  });

  it('carga los gastos de la caja', () => {
    expect(component.totalRegistros).toBe(2);
    expect(component.cargando()).toBe(false);
  });

  it('suma el total y solo cuenta como salida de efectivo lo que salió de la caja', () => {
    expect(component.totalGastos).toBe(50000);
    expect(component.gastosEfectivo).toBe(15000);
  });

  it('el gasto no es válido si falta concepto, categoría o valor', () => {
    expect(component.gastoValido).toBe(false);

    llenarFormulario();
    expect(component.gastoValido).toBe(true);

    component.valor = 0;
    expect(component.gastoValido).toBe(false);

    component.valor = 1500.5;
    expect(component.gastoValido).toBe(false);

    component.valor = 8000;
    component.categoria = 'Inventada';
    expect(component.gastoValido).toBe(false);
  });

  it('filtra por búsqueda y por categoría', () => {
    component.busqueda = 'ventilador';
    expect(component.gastosFiltrados.length).toBe(1);

    component.busqueda = '';
    component.filtroCategoria = 'Transporte';
    expect(component.gastosFiltrados.length).toBe(1);
    expect(component.gastosFiltrados[0].id).toBe('g1');
  });

  it('registra el gasto con los datos limpios y reinicia el formulario', async () => {
    llenarFormulario();
    component.metodoPago = 'Nequi';
    component.origenDinero = 'Recursos externos';
    component.observaciones = '  Para el baño  ';

    await component.registrarGasto();

    expect(registrados.length).toBe(1);
    expect(registrados[0].concepto).toBe('Bolsas de basura');
    expect(registrados[0].categoria).toBe('Aseo');
    expect(registrados[0].valor).toBe(8000);
    expect(registrados[0].metodoPago).toBe('Nequi');
    expect(registrados[0].origenDinero).toBe('Recursos externos');
    expect(registrados[0].observaciones).toBe('Para el baño');

    expect(component.concepto).toBe('');
    expect(component.valor).toBeNull();
    expect(component.mensaje()).toContain('Gasto registrado');
  });

  it('no registra nada si el formulario no es válido', async () => {
    await component.registrarGasto();

    expect(registrados.length).toBe(0);
  });

  it('si falla el registro, muestra el error y conserva lo escrito', async () => {
    fallar = true;
    llenarFormulario();

    await component.registrarGasto();

    expect(component.error()).toContain('No hay caja abierta');
    expect(component.concepto).toBe('  Bolsas de basura  ');
    expect(component.guardando()).toBe(false);
  });
});