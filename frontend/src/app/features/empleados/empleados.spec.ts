import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Empleados } from './empleados';
import { Auth } from '../../core/auth/auth';
import { Empleado, RegistroEmpleados } from '../../core/empleados/registro-empleados';

describe('Empleados', () => {
  let component: Empleados;
  let fixture: ComponentFixture<Empleados>;
  let empleadosFake: Empleado[];

  const api = {
    listar: async () => empleadosFake,
    crear: async (_e: unknown) => {},
    actualizar: async (_id: string, _d: unknown) => {},
    cambiarEstado: async (_id: string, _a: boolean) => {},
    restablecerClave: async (_u: string, _c: string) => {}
  };

  beforeEach(async () => {
    empleadosFake = [
      { id: 'a1', nombre: 'Administrador General', usuario: 'admin', cedula: '1000000001', celular: '3000000000', rol: 'Administrador', activo: true, requiereCambioClave: false, fechaRegistro: '2026-11-01' },
      { id: 'c1', nombre: 'Carlos Martínez', usuario: 'carlos.m', cedula: '1000000002', celular: '3001112233', rol: 'Cajero', activo: true, requiereCambioClave: false, fechaRegistro: '2026-11-05' },
      { id: 'm1', nombre: 'Laura Gómez', usuario: 'laura.g', cedula: '1000000003', celular: '3004445566', rol: 'Mesero', activo: false, requiereCambioClave: true, fechaRegistro: '2026-11-10' }
    ];

    await TestBed.configureTestingModule({
      imports: [Empleados],
      providers: [
        { provide: RegistroEmpleados, useValue: api },
        { provide: Auth, useValue: { perfil: () => ({ id: 'a1' }) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Empleados);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('carga los empleados y calcula los indicadores', () => {
    expect(component.totalEmpleados).toBe(3);
    expect(component.empleadosActivos).toBe(2);
    expect(component.totalCajeros).toBe(1);
    expect(component.totalMeseros).toBe(1);
    expect(component.cargando()).toBe(false);
  });

  it('no deja gestionar la propia cuenta ni a otros administradores', () => {
    expect(component.puedeGestionar(empleadosFake[0])).toBe(false);
    expect(component.puedeGestionar(empleadosFake[1])).toBe(true);
  });

  it('filtra por búsqueda, rol y estado', () => {
    component.busqueda = 'laura';
    expect(component.empleadosFiltrados.length).toBe(1);

    component.limpiarFiltros();
    component.filtroEstado = 'inactivo';
    expect(component.empleadosFiltrados.length).toBe(1);

    component.limpiarFiltros();
    component.filtroRol = 'Cajero';
    expect(component.empleadosFiltrados[0].usuario).toBe('carlos.m');
  });

  it('valida usuario, cédula, celular y clave al crear un empleado', () => {
    component.abrirNuevoEmpleado();
    expect(component.formularioValido).toBe(false);

    component.formulario = {
      nombre: 'Pedro Ramírez', usuario: 'pedro.r', cedula: '1234567',
      celular: '3109998877', rol: 'Mesero', clave: 'clave1234'
    };
    expect(component.formularioValido).toBe(true);

    component.formulario.usuario = 'carlos.m';
    expect(component.usuarioDuplicado).toBe(true);
    expect(component.formularioValido).toBe(false);

    component.formulario.usuario = 'pedro.r';
    component.formulario.celular = '2109998877';
    expect(component.formularioValido).toBe(false);
  });

  it('crea el empleado y recarga la lista', async () => {
    let enviado: unknown = null;
    api.crear = async (e: unknown) => { enviado = e; };

    component.abrirNuevoEmpleado();
    component.formulario = {
      nombre: 'Pedro Ramírez', usuario: 'Pedro.R', cedula: '1234567',
      celular: '3109998877', rol: 'Mesero', clave: 'clave1234'
    };
    await component.guardarEmpleado();

    expect(enviado).toMatchObject({ usuario: 'pedro.r', rol: 'Mesero' });
    expect(component.modal).toBeNull();
    expect(component.mensaje()).toContain('registrado');
  });

  it('muestra el error del servidor si no se puede crear', async () => {
    api.crear = async () => { throw new Error('Ya existe un empleado con ese usuario o esa cédula'); };

    component.abrirNuevoEmpleado();
    component.formulario = {
      nombre: 'Pedro Ramírez', usuario: 'pedro.r', cedula: '1234567',
      celular: '3109998877', rol: 'Mesero', clave: 'clave1234'
    };
    await component.guardarEmpleado();

    expect(component.error()).toContain('Ya existe');
    expect(component.modal).toBe('nuevo');
  });

  it('activa o desactiva a un empleado', async () => {
    let llamada: [string, boolean] | null = null;
    api.cambiarEstado = async (id: string, activo: boolean) => { llamada = [id, activo]; };

    component.abrirCambiarEstado(empleadosFake[1]);
    await component.cambiarEstado();

    expect(llamada).toEqual(['c1', false]);
    expect(component.mensaje()).toContain('desactivado');
  });

  it('no restablece la clave si tiene menos de 8 caracteres', async () => {
    let llamado = false;
    api.restablecerClave = async () => { llamado = true; };

    component.abrirRestablecerClave(empleadosFake[1]);
    component.nuevaClave = '1234';
    await component.restablecerClave();

    expect(llamado).toBe(false);
  });
});