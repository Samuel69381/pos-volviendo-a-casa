import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Auth } from '../../core/auth/auth';
import { Empleado, RegistroEmpleados, Rol } from '../../core/empleados/registro-empleados';

@Component({
  selector: 'app-empleados',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './empleados.html',
  styleUrl: './empleados.scss'
})
export class Empleados implements OnInit {

  private readonly api = inject(RegistroEmpleados);
  private readonly auth = inject(Auth);

  roles: Rol[] = [
    'Administrador',
    'Cajero',
    'Mesero'
  ];

  rolesAsignables: Rol[] = [
    'Administrador',
    'Cajero',
    'Mesero'
  ];

  /** Quien tiene la sesión abierta: su propia cuenta no se gestiona desde aquí. */
  get administradorActualId(): string {
    return this.auth.perfil()?.id ?? '';
  }

  busqueda = '';
  filtroRol = 'todos';
  filtroEstado = 'todos';

  modal: 'nuevo' | 'editar' | 'clave' | 'estado' | null = null;

  empleadoSeleccionado: Empleado | null = null;

  mostrarClave = false;

  // Estado que llega de la base de datos: va en signals para que la pantalla se actualice sola
  private readonly _empleados = signal<Empleado[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  get empleados(): Empleado[] {
    return this._empleados();
  }

  formulario = {
    nombre: '',
    usuario: '',
    cedula: '',
    celular: '',
    rol: 'Cajero' as Rol,
    clave: ''
  };

  nuevaClave = '';

  async ngOnInit(): Promise<void> {
    await this.cargarEmpleados();
  }

  async cargarEmpleados(): Promise<void> {
    this.cargando.set(true);

    try {
      this._empleados.set(await this.api.listar());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudieron cargar los empleados');
    } finally {
      this.cargando.set(false);
    }
  }

  get totalEmpleados(): number {
    return this.empleados.length;
  }

  get empleadosActivos(): number {
    return this.empleados.filter(
      e => e.activo
    ).length;
  }

  get empleadosInactivos(): number {
    return this.empleados.filter(
      e => !e.activo
    ).length;
  }

  get totalCajeros(): number {
    return this.empleados.filter(
      e => e.rol === 'Cajero'
    ).length;
  }

  get totalMeseros(): number {
    return this.empleados.filter(
      e => e.rol === 'Mesero'
    ).length;
  }

  get empleadosFiltrados(): Empleado[] {

    const texto = this.busqueda
      .toLowerCase()
      .trim();

    return this.empleados.filter(empleado => {

      const coincideBusqueda =
        empleado.nombre.toLowerCase().includes(texto) ||
        empleado.usuario.toLowerCase().includes(texto);

      const coincideRol =
        this.filtroRol === 'todos' ||
        empleado.rol === this.filtroRol;

      const coincideEstado =
        this.filtroEstado === 'todos' ||
        (
          this.filtroEstado === 'activo' &&
          empleado.activo
        ) ||
        (
          this.filtroEstado === 'inactivo' &&
          !empleado.activo
        );

      return coincideBusqueda &&
        coincideRol &&
        coincideEstado;
    });
  }

  get usuarioDuplicado(): boolean {

    if (this.modal !== 'nuevo') return false;

    const usuario = this.formulario.usuario
      .trim()
      .toLowerCase();

    return this.empleados.some(empleado =>
      empleado.usuario.toLowerCase() === usuario
    );
  }

  get cedulaDuplicada(): boolean {

    if (this.modal !== 'nuevo') return false;

    const cedula = this.formulario.cedula.trim();

    return this.empleados.some(empleado =>
      empleado.cedula === cedula
    );
  }

  /** Mismas reglas que la base de datos. */
  get usuarioValido(): boolean {
    return /^[a-z0-9._]{3,30}$/.test(
      this.formulario.usuario.trim().toLowerCase()
    );
  }

  get cedulaValida(): boolean {
    return /^[0-9]{6,10}$/.test(this.formulario.cedula.trim());
  }

  get celularValido(): boolean {
    return /^3[0-9]{9}$/.test(this.formulario.celular.trim());
  }

  get formularioValido(): boolean {

    if (this.guardando()) return false;

    const datosComunes =
      this.formulario.nombre.trim().length >= 5 &&
      this.celularValido &&
      this.rolesAsignables.includes(this.formulario.rol);

    if (this.modal === 'editar') return datosComunes;

    return datosComunes &&
      this.usuarioValido &&
      !this.usuarioDuplicado &&
      this.cedulaValida &&
      !this.cedulaDuplicada &&
      this.formulario.clave.length >= 8;
  }

  obtenerIniciales(nombre: string): string {
    return nombre
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(palabra => palabra.charAt(0).toUpperCase())
      .join('');
  }

  puedeGestionar(empleado: Empleado): boolean {
    return empleado.id !== this.administradorActualId &&
      empleado.rol !== 'Administrador';
  }

  limpiarFormulario(): void {

    this.formulario = {
      nombre: '',
      usuario: '',
      cedula: '',
      celular: '',
      rol: 'Cajero',
      clave: ''
    };

    this.nuevaClave = '';
    this.mostrarClave = false;
    this.error.set('');
  }

  abrirNuevoEmpleado(): void {

    this.limpiarFormulario();

    this.empleadoSeleccionado = null;
    this.mensaje.set('');
    this.modal = 'nuevo';
  }

  abrirEditarEmpleado(empleado: Empleado): void {

    if (!this.puedeGestionar(empleado)) return;

    this.limpiarFormulario();

    this.empleadoSeleccionado = empleado;

    this.formulario = {
      nombre: empleado.nombre,
      usuario: empleado.usuario,
      cedula: empleado.cedula,
      celular: empleado.celular,
      rol: empleado.rol,
      clave: ''
    };

    this.mensaje.set('');
    this.modal = 'editar';
  }

  abrirRestablecerClave(empleado: Empleado): void {

    if (!this.puedeGestionar(empleado)) return;

    this.limpiarFormulario();

    this.empleadoSeleccionado = empleado;
    this.mensaje.set('');
    this.modal = 'clave';
  }

  abrirCambiarEstado(empleado: Empleado): void {

    if (!this.puedeGestionar(empleado)) return;

    this.limpiarFormulario();

    this.empleadoSeleccionado = empleado;
    this.mensaje.set('');
    this.modal = 'estado';
  }

  cerrarModal(): void {

    this.modal = null;
    this.empleadoSeleccionado = null;

    this.limpiarFormulario();
  }

  async guardarEmpleado(): Promise<void> {

    if (!this.formularioValido) return;

    this.guardando.set(true);
    this.error.set('');

    try {

      if (this.modal === 'nuevo') {

        await this.api.crear({
          nombre: this.formulario.nombre.trim(),
          usuario: this.formulario.usuario.trim().toLowerCase(),
          cedula: this.formulario.cedula.trim(),
          celular: this.formulario.celular.trim(),
          rol: this.formulario.rol,
          clave: this.formulario.clave
        });

        this.busqueda = '';
        this.filtroRol = 'todos';
        this.filtroEstado = 'todos';

        await this.cargarEmpleados();
        this.cerrarModal();
        this.mensaje.set('Empleado registrado. Debe cambiar su contraseña al ingresar.');

      } else if (
        this.modal === 'editar' &&
        this.empleadoSeleccionado &&
        this.puedeGestionar(this.empleadoSeleccionado)
      ) {

        await this.api.actualizar(this.empleadoSeleccionado.id, {
          nombre: this.formulario.nombre.trim(),
          celular: this.formulario.celular.trim(),
          rol: this.formulario.rol
        });

        await this.cargarEmpleados();
        this.cerrarModal();
        this.mensaje.set('Información del empleado actualizada.');
      }

    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo guardar el empleado');
    } finally {
      this.guardando.set(false);
    }
  }

  async restablecerClave(): Promise<void> {

    if (
      !this.empleadoSeleccionado ||
      !this.puedeGestionar(this.empleadoSeleccionado) ||
      this.nuevaClave.length < 8 ||
      this.guardando()
    ) {
      return;
    }

    this.guardando.set(true);
    this.error.set('');

    try {
      await this.api.restablecerClave(
        this.empleadoSeleccionado.usuario,
        this.nuevaClave
      );

      await this.cargarEmpleados();
      this.cerrarModal();
      this.mensaje.set('Contraseña temporal asignada. Deberá cambiarla en su próximo ingreso.');

    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo restablecer la contraseña');
    } finally {
      this.guardando.set(false);
    }
  }

  async cambiarEstado(): Promise<void> {

    if (
      !this.empleadoSeleccionado ||
      !this.puedeGestionar(this.empleadoSeleccionado) ||
      this.guardando()
    ) {
      return;
    }

    const nuevoEstado = !this.empleadoSeleccionado.activo;

    this.guardando.set(true);
    this.error.set('');

    try {
      await this.api.cambiarEstado(this.empleadoSeleccionado.id, nuevoEstado);

      await this.cargarEmpleados();
      this.cerrarModal();

      this.mensaje.set(nuevoEstado
        ? 'Empleado activado correctamente.'
        : 'Empleado desactivado correctamente.');

    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cambiar el estado');
    } finally {
      this.guardando.set(false);
    }
  }

  limpiarFiltros(): void {

    this.busqueda = '';
    this.filtroRol = 'todos';
    this.filtroEstado = 'todos';
  }
}