import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Reportes } from './reportes';
import { InformeJornada, Jornada, RegistroReportes, Reporte } from '../../core/reportes/registro-reportes';

const reporteBase = (cambios: Partial<Reporte> = {}): Reporte => ({
  desde: '2026-12-18',
  hasta: '2026-12-18',
  jornada: null,
  ventas: 144000,
  numeroVentas: 3,
  anuladasNumero: 0,
  anuladas: 0,
  costo: 88300,
  lineasSinCosto: 0,
  gastos: 20000,
  compras: 0,
  utilidadBruta: 55700,
  utilidadNeta: 35700,
  cobradoPorMedio: [
    { medio: 'Efectivo', total: 70000 },
    { medio: 'Nequi', total: 24000 }
  ],
  porCobrar: { cuentas: 0, saldo: 0 },
  porDia: [{ fecha: '2026-12-18', ventas: 144000, costo: 88300, numeroVentas: 3 }],
  porHora: [
    { hora: 20, ventas: 40000, numeroVentas: 1 },
    { hora: 22, ventas: 104000, numeroVentas: 2 }
  ],
  productos: [
    { nombre: 'Aguila', cantidad: 30, ingresos: 120000, costo: 75000, utilidad: 45000 },
    { nombre: 'Agua', cantidad: 5, ingresos: 10000, costo: 4500, utilidad: 5500 }
  ],
  productosSinVentas: [],
  cajas: [],
  inventarioFaltante: 0,
  inventarioSobrante: 0,
  inventarioDiferencias: [],
  cuentas: [],
  ...cambios
});

const informeBase = (): InformeJornada => ({
  jornada: { id: 'c1', abiertaEn: new Date('2026-12-18T20:00:00'), cerradaEn: null, abiertaPor: 'Admin', notas: null },
  ventas: { numero: 3, contado: 64000, aCuenta: 80000 },
  pagos: [
    { medio: 'Efectivo', tipo: 'efectivo', ventas: 40000, abonos: 30000 },
    { medio: 'Nequi', tipo: 'transferencia', ventas: 24000, abonos: 0 }
  ],
  efectivo: { base: 500000, ventas: 40000, abonos: 30000, gastos: 270000, esperado: 300000, contado: 299000, diferencia: -1000 },
  inventario: [
    { nombre: 'Aguila', inicial: 0, nuevo: 100, ajustes: 0, vendidoContado: 10, fiado: 20, debeQuedar: 70, conteo: 65, diferencia: -5, valorDiferencia: -12500 },
    { nombre: 'Gatorade', inicial: 0, nuevo: 0, ajustes: 0, vendidoContado: 0, fiado: 0, debeQuedar: 0, conteo: null, diferencia: null, valorDiferencia: 0 }
  ],
  recibida: [{ hora: new Date('2026-12-18T20:30:00'), producto: 'Aguila', unidades: 100, proveedor: 'Prov', nota: null, costo: 250000 }],
  gastos: [{ hora: new Date('2026-12-18T21:00:00'), categoria: 'Hielo', descripcion: 'hielo', metodoPago: 'Efectivo', origen: 'Caja del turno', saleDeCaja: true, monto: 20000 }],
  fiados: [{ nombre: 'Pedro', celular: '3001234567', abiertaEn: new Date('2026-12-18T22:00:00'), total: 80000, pagado: 30000, debe: 50000 }]
});

describe('Reportes', () => {
  let component: Reportes;
  let fixture: ComponentFixture<Reportes>;
  let llamadas: string[];
  let respuesta: Reporte;
  let jornadas: Jornada[];

  // Se arma de nuevo en cada test, para que ninguno herede los cambios de otro
  let api: Pick<RegistroReportes, 'jornadas' | 'porFechas' | 'porJornada' | 'informeJornada'>;

  const crear = async () => {
    await TestBed.configureTestingModule({
      imports: [Reportes],
      providers: [{ provide: RegistroReportes, useValue: api }]
    }).compileComponents();

    fixture = TestBed.createComponent(Reportes);
    component = fixture.componentInstance;
    await fixture.whenStable();
  };

  beforeEach(() => {
    llamadas = [];
    respuesta = reporteBase();
    jornadas = [];

    api = {
      jornadas: async () => jornadas,
      porFechas: async (desde: string, hasta: string) => {
        llamadas.push(`fechas ${desde} ${hasta}`);
        return respuesta;
      },
      porJornada: async (id: string) => {
        llamadas.push(`jornada ${id}`);
        return respuesta;
      },
      informeJornada: async (id: string) => {
        llamadas.push(`informe ${id}`);
        return informeBase();
      }
    };
  });

  it('sin cajas cerradas, abre el reporte de hoy por fechas', async () => {
    await crear();

    expect(component.modo).toBe('fechas');
    expect(llamadas.length).toBe(1);
    expect(llamadas[0]).toMatch(/^fechas \d{4}-\d{2}-\d{2} \d{4}-\d{2}-\d{2}$/);
    expect(component.reporte()).not.toBeNull();
    expect(component.cargando()).toBe(false);
  });

  it('con una caja cerrada, abre la última jornada', async () => {
    jornadas = [
      { id: 'abierta', abiertaEn: new Date(), cerradaEn: null },
      { id: 'cerrada-2', abiertaEn: new Date(), cerradaEn: new Date() },
      { id: 'cerrada-1', abiertaEn: new Date(), cerradaEn: new Date() }
    ];
    await crear();

    expect(component.modo).toBe('jornada');
    expect(llamadas).toEqual(['jornada cerrada-2', 'informe cerrada-2']);
  });

  it('cambiar de rango vuelve a pedir el reporte', async () => {
    await crear();
    await component.elegirRango('7dias');

    expect(llamadas.length).toBe(2);
    expect(component.desde < component.hasta).toBe(true);
  });

  it('no deja pedir fechas al revés', async () => {
    await crear();
    component.desde = '2026-12-20';
    component.hasta = '2026-12-10';

    expect(component.fechasValidas).toBe(false);
    await component.verPersonalizado();
    expect(llamadas.length).toBe(1);
  });

  it('muestra el error si el reporte falla', async () => {
    await crear();
    api.porFechas = async () => { throw new Error('Solo el administrador puede hacer esta operación'); };
    await component.cargar();

    expect(component.reporte()).toBeNull();
    expect(component.error()).toContain('administrador');
  });

  it('explica la utilidad cuando el periodo fue bueno', async () => {
    await crear();
    const texto = component.conclusiones.map(c => c.texto).join(' ');

    expect(component.conclusiones[0].nivel).toBe('bien');
    expect(texto).toContain('3 ventas');
    expect(texto).toContain('Aguila');
  });

  it('avisa cuando el periodo cerró con pérdida', async () => {
    respuesta = reporteBase({ utilidadNeta: -5000 });
    await crear();

    expect(component.conclusiones[0].nivel).toBe('atencion');
    expect(component.conclusiones[0].texto).toContain('pérdida');
  });

  it('avisa de productos sin costo, diferencias de caja e inventario', async () => {
    respuesta = reporteBase({
      lineasSinCosto: 2,
      cajas: [{
        id: 'c1', abiertaEn: new Date(), cerradaEn: new Date(), abiertaPor: 'Ana',
        esperado: 300000, contado: 299000, diferencia: -1000
      }],
      inventarioFaltante: -12500,
      inventarioDiferencias: [{ nombre: 'Aguila', diferencia: -5, valor: -12500 }],
      porCobrar: { cuentas: 1, saldo: 50000 },
      anuladasNumero: 1,
      anuladas: 8000
    });
    await crear();

    const textos = component.conclusiones.map(c => c.texto).join(' | ');

    expect(textos).toContain('sin costo registrado');
    expect(textos).toContain('no cuadró');
    expect(textos).toContain('faltaron');
    expect(textos).toContain('Al contar el inventario');
    expect(textos).toContain('por cobrar');
    expect(textos).toContain('anularon');
  });

  it('si todo cuadra, lo dice', async () => {
    respuesta = reporteBase({
      cajas: [{
        id: 'c1', abiertaEn: new Date(), cerradaEn: new Date(), abiertaPor: 'Ana',
        esperado: 300000, contado: 300000, diferencia: 0
      }]
    });
    await crear();

    const textos = component.conclusiones.map(c => c.texto).join(' | ');
    expect(textos).toContain('cuadró exacto');
    expect(textos).toContain('inventario contado coincidió');
  });

  it('sin ventas, solo informa que no hay movimiento', async () => {
    respuesta = reporteBase({ numeroVentas: 0, ventas: 0, productos: [], porHora: [], porDia: [] });
    await crear();

    expect(component.conclusiones.length).toBe(1);
    expect(component.conclusiones[0].texto).toContain('No hay ventas');
  });

  it('calcula ticket promedio, cobrado y porcentajes', async () => {
    await crear();

    expect(component.ticketPromedio).toBe(48000);
    expect(component.totalCobrado).toBe(94000);
    expect(component.porcentaje(25, 100)).toBe('25 %');
    expect(component.porcentaje(5, 0)).toBe('—');
    expect(component.horaTexto(0)).toBe('12 a. m.');
    expect(component.horaTexto(22)).toBe('10 p. m.');
  });

  it('en modo jornada también trae el informe y filtra productos sin movimiento', async () => {
    jornadas = [{ id: 'c1', abiertaEn: new Date('2026-12-18T20:00:00'), cerradaEn: null, abiertaPor: 'Admin' } as Jornada];
    await crear();
    component.modo = 'jornada';
    component.jornadaId = 'c1';
    await component.cargar();

    expect(llamadas).toContain('informe c1');
    expect(component.informe()).not.toBeNull();
    expect(component.inventarioConMovimiento.map(p => p.nombre)).toEqual(['Aguila']);
    expect(component.productosSinMovimiento).toBe(1);
    expect(component.totalRecibido).toBe(250000);
    expect(component.totalGastosInforme).toBe(20000);
    expect(component.totalFiados).toBe(50000);
    expect(component.transferenciasRegistradas).toBe(24000);
  });

  it('por fechas no pide ni muestra el informe de jornada', async () => {
    await crear();
    component.modo = 'fechas';
    await component.cargar();

    expect(llamadas.some(l => l.startsWith('informe'))).toBe(false);
    expect(component.informe()).toBeNull();
  });
});