import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '../../core/auth/auth';
import {
  Equipo,
  EstadoTorneo,
  NuevoEquipo,
  NuevoTorneo,
  RegistroTorneos,
  Torneo
} from '../../core/torneos/registro-torneos';
import { Torneos } from './torneos';

describe('Torneos', () => {
  let fixture: ComponentFixture<Torneos>;
  let component: Torneos;
  let torneosCreados: NuevoTorneo[];
  let equiposInscritos: NuevoEquipo[];
  let cambiosEstado: { id: string; estado: EstadoTorneo }[];
  let fallar: string | null;
  let confirmOriginal: typeof window.confirm;

  // Datos falsos: no se toca la base de datos real
  const torneos: Torneo[] = [
    { id: 't1', nombre: 'Torneo empresarial', modalidad: 'Fútbol 7', fechaInicio: '2026-12-05',
      maxEquipos: 2, estado: 'En curso', descripcion: '' },
    { id: 't2', nombre: 'Copa Volviendo a Casa', modalidad: 'Fútbol 5', fechaInicio: '2026-12-19',
      maxEquipos: 16, estado: 'Inscripciones abiertas', descripcion: 'Campeonato de fin de año.' },
    { id: 't3', nombre: 'Torneo de veteranos', modalidad: 'Fútbol 7', fechaInicio: '',
      maxEquipos: 8, estado: 'Finalizado', descripcion: '' }
  ];

  const equipos: Equipo[] = [
    { id: 'e1', torneoId: 't1', nombre: 'LOS GALÁCTICOS', responsable: 'Carlos Martínez', celular: '', jugadores: 10 },
    { id: 'e2', torneoId: 't1', nombre: 'REAL CARIBE', responsable: 'Andrés Pérez', celular: '', jugadores: 9 },
    { id: 'e3', torneoId: 't2', nombre: 'DEPORTIVO UNIÓN', responsable: 'Miguel Torres', celular: '', jugadores: 8 }
  ];

  const apiFalsa = {
    torneos: async () => torneos,
    equipos: async () => equipos,
    crearTorneo: async (torneo: NuevoTorneo) => {
      if (fallar) throw new Error(fallar);
      torneosCreados.push(torneo);
      return 'nuevo-id';
    },
    inscribirEquipo: async (equipo: NuevoEquipo) => {
      if (fallar) throw new Error(fallar);
      equiposInscritos.push(equipo);
    },
    cambiarEstado: async (id: string, estado: EstadoTorneo) => {
      if (fallar) throw new Error(fallar);
      cambiosEstado.push({ id, estado });
    }
  };

  beforeEach(async () => {
    torneosCreados = [];
    equiposInscritos = [];
    cambiosEstado = [];
    fallar = null;
    confirmOriginal = window.confirm;

    await TestBed.configureTestingModule({
      imports: [Torneos],
      providers: [
        { provide: RegistroTorneos, useValue: apiFalsa },
        { provide: Auth, useValue: { esAdmin: () => true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Torneos);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    window.confirm = confirmOriginal;
  });

  it('se crea', () => {
    expect(component).toBeTruthy();
  });

  it('carga los datos y cuenta torneos y equipos', () => {
    expect(component.cargando()).toBe(false);
    expect(component.torneosActivos).toBe(2);
    expect(component.torneosFinalizados).toBe(1);
    expect(component.totalEquipos).toBe(3);
  });

  it('empieza seleccionando el primer torneo que no está finalizado', () => {
    expect(component.torneoSeleccionadoId).toBe('t1');
    expect(component.equiposDelTorneo.length).toBe(2);
  });

  it('calcula la ocupación de cada torneo', () => {
    expect(component.cantidadEquipos('t1')).toBe(2);
    expect(component.porcentajeOcupacion(torneos[0])).toBe(100);
    expect(component.porcentajeOcupacion(torneos[1])).toBeCloseTo(6.25);
  });

  it('no deja inscribir si el cupo está lleno o el torneo finalizó', () => {
    component.seleccionarTorneo(torneos[0]); // cupo lleno (2 de 2)
    expect(component.puedeInscribir).toBe(false);

    component.seleccionarTorneo(torneos[2]); // finalizado
    expect(component.puedeInscribir).toBe(false);

    component.seleccionarTorneo(torneos[1]); // con cupo
    expect(component.puedeInscribir).toBe(true);
  });

  it('valida el torneo nuevo', () => {
    component.abrirModalTorneo();
    expect(component.torneoValido).toBe(false); // sin nombre

    component.nuevoTorneo.nombre = 'Copa de verano';
    expect(component.torneoValido).toBe(true);

    component.nuevoTorneo.maxEquipos = 1;
    expect(component.torneoValido).toBe(false);
  });

  it('filtra torneos por estado y por texto', () => {
    component.filtroEstado = 'Finalizado';
    expect(component.torneosFiltrados.length).toBe(1);

    component.filtroEstado = 'todos';
    component.busqueda = 'copa';
    expect(component.torneosFiltrados.length).toBe(1);
    expect(component.torneosFiltrados[0].id).toBe('t2');
  });

  it('crea el torneo, lo selecciona y cierra el modal', async () => {
    component.abrirModalTorneo();
    component.nuevoTorneo.nombre = '  Copa de verano  ';
    component.nuevoTorneo.modalidad = 'Fútbol 5';
    component.nuevoTorneo.maxEquipos = 10;

    await component.crearTorneo();

    expect(torneosCreados.length).toBe(1);
    expect(torneosCreados[0].nombre).toBe('Copa de verano');
    expect(torneosCreados[0].maxEquipos).toBe(10);
    expect(component.torneoSeleccionadoId).toBe('nuevo-id');
    expect(component.modal).toBeNull();
    expect(component.mensaje()).toContain('Torneo creado');
  });

  it('si falla crear el torneo, muestra el error y deja el modal abierto', async () => {
    fallar = 'Ya existe un torneo llamado Copa de verano';
    component.abrirModalTorneo();
    component.nuevoTorneo.nombre = 'Copa de verano';

    await component.crearTorneo();

    expect(component.error()).toContain('Ya existe');
    expect(component.modal).toBe('torneo');
  });

  it('inscribe un equipo en el torneo seleccionado', async () => {
    component.seleccionarTorneo(torneos[1]);
    component.abrirModalEquipo();
    component.nuevoEquipo.nombre = '  Real Caribe  ';
    component.nuevoEquipo.responsable = 'Luis Gómez';
    component.nuevoEquipo.celular = '3001234567';
    component.nuevoEquipo.jugadores = 9;

    await component.inscribirEquipo();

    expect(equiposInscritos.length).toBe(1);
    expect(equiposInscritos[0].torneoId).toBe('t2');
    expect(equiposInscritos[0].nombre).toBe('Real Caribe');
    expect(equiposInscritos[0].jugadores).toBe(9);
    expect(component.modal).toBeNull();
    expect(component.mensaje()).toContain('Equipo inscrito');
  });

  it('si falla la inscripción, muestra el error del servidor', async () => {
    fallar = 'Celular inválido: deben ser 10 dígitos y empezar por 3';
    component.seleccionarTorneo(torneos[1]);
    component.abrirModalEquipo();
    component.nuevoEquipo.nombre = 'Nuevo FC';
    component.nuevoEquipo.responsable = 'Pedro';
    component.nuevoEquipo.celular = '3001234567';

    await component.inscribirEquipo();

    expect(component.error()).toContain('Celular inválido');
    expect(component.modal).toBe('equipo');
  });

  it('cambia el estado del torneo', async () => {
    await component.cambiarEstado(torneos[1], 'En curso');

    expect(cambiosEstado).toEqual([{ id: 't2', estado: 'En curso' }]);
    expect(component.mensaje()).toContain('Estado del torneo actualizado');
  });

  it('pide confirmación para finalizar y no cambia nada si se cancela', async () => {
    window.confirm = () => false;
    const seleccionado = component.torneoSeleccionadoId;

    await component.cambiarEstado(torneos[1], 'Finalizado');
    await new Promise(resolver => setTimeout(resolver));

    expect(cambiosEstado.length).toBe(0);
    expect(component.torneoSeleccionadoId).toBe(seleccionado);
  });

  it('finaliza el torneo cuando se confirma', async () => {
    window.confirm = () => true;

    await component.cambiarEstado(torneos[1], 'Finalizado');

    expect(cambiosEstado).toEqual([{ id: 't2', estado: 'Finalizado' }]);
  });

  it('no cambia el estado de un torneo finalizado ni al mismo estado', async () => {
    await component.cambiarEstado(torneos[2], 'En curso');
    await component.cambiarEstado(torneos[1], 'Inscripciones abiertas');

    expect(cambiosEstado.length).toBe(0);
  });

  it('formatea las fechas', () => {
    expect(component.formatoFecha('2026-12-19')).toBe('19/12/2026');
    expect(component.formatoFecha('')).toBe('Sin fecha');
  });
});