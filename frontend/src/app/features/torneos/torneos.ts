import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Auth } from '../../core/auth/auth';
import {
  Equipo,
  EstadoTorneo,
  RegistroTorneos,
  Torneo
} from '../../core/torneos/registro-torneos';

@Component({
  selector: 'app-torneos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './torneos.html',
  styleUrl: './torneos.scss'
})
export class Torneos implements OnInit {
  private readonly api = inject(RegistroTorneos);
  private readonly auth = inject(Auth);

  /** Solo el administrador cambia el estado de un torneo. */
  readonly esAdmin = computed(() => this.auth.esAdmin());

  modalidades = [
    'Fútbol 5',
    'Fútbol 6',
    'Fútbol 7',
    'Fútbol 8',
    'Fútbol 11'
  ];

  estados: EstadoTorneo[] = [
    'Inscripciones abiertas',
    'En curso',
    'Finalizado'
  ];

  busqueda = '';
  busquedaEquipo = '';
  filtroEstado = 'todos';

  torneoSeleccionadoId: string | null = null;

  /** Equipo que se está editando (null = se está inscribiendo uno nuevo). */
  equipoEditando: Equipo | null = null;

  modal: 'torneo' | 'equipo' | null = null;

  // Lo que viene de la base de datos
  readonly torneos = signal<Torneo[]>([]);
  readonly equipos = signal<Equipo[]>([]);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  nuevoTorneo = {
    nombre: '',
    modalidad: 'Fútbol 7',
    fechaInicio: '',
    maxEquipos: 12,
    descripcion: ''
  };

  nuevoEquipo = {
    nombre: '',
    responsable: '',
    celular: '',
    jugadores: 8
  };

  async ngOnInit(): Promise<void> {
    await this.cargarDatos();

    // Empieza con el primer torneo que no esté finalizado
    const primero = this.torneos().find(t => t.estado !== 'Finalizado') ?? this.torneos()[0];
    this.torneoSeleccionadoId = primero?.id ?? null;
  }

  /** Trae torneos y equipos reales. */
  async cargarDatos(): Promise<void> {
    this.cargando.set(true);
    try {
      const [torneos, equipos] = await Promise.all([this.api.torneos(), this.api.equipos()]);
      this.torneos.set(torneos);
      this.equipos.set(equipos);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudieron cargar los torneos');
    } finally {
      this.cargando.set(false);
    }
  }

  obtenerFechaLocal(): string {
    const fecha = new Date();

    const year = fecha.getFullYear();
    const month = String(
      fecha.getMonth() + 1
    ).padStart(2, '0');

    const day = String(
      fecha.getDate()
    ).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  get torneosActivos(): number {
    return this.torneos().filter(
      t => t.estado !== 'Finalizado'
    ).length;
  }

  get torneosFinalizados(): number {
    return this.torneos().filter(
      t => t.estado === 'Finalizado'
    ).length;
  }

  get totalEquipos(): number {
    return this.equipos().length;
  }

  get torneosFiltrados(): Torneo[] {

    const texto = this.busqueda.toLowerCase().trim();

    return this.torneos().filter(torneo => {

      const coincideBusqueda =
        torneo.nombre.toLowerCase().includes(texto) ||
        torneo.modalidad.toLowerCase().includes(texto);

      const coincideEstado =
        this.filtroEstado === 'todos' ||
        torneo.estado === this.filtroEstado;

      return coincideBusqueda && coincideEstado;
    });
  }

  get torneoSeleccionado(): Torneo | undefined {
    return this.torneos().find(
      t => t.id === this.torneoSeleccionadoId
    );
  }

  get equiposDelTorneo(): Equipo[] {
    return this.equipos().filter(
      e => e.torneoId === this.torneoSeleccionadoId
    );
  }

  get equiposFiltrados(): Equipo[] {

    const texto = this.busquedaEquipo
      .toLowerCase()
      .trim();

    return this.equiposDelTorneo.filter(equipo =>
      equipo.nombre.toLowerCase().includes(texto) ||
      equipo.responsable.toLowerCase().includes(texto)
    );
  }

  cantidadEquipos(torneoId: string): number {
    return this.equipos().filter(
      e => e.torneoId === torneoId
    ).length;
  }

  porcentajeOcupacion(torneo: Torneo): number {
    return Math.min(
      100,
      this.cantidadEquipos(torneo.id) /
      torneo.maxEquipos * 100
    );
  }

  seleccionarTorneo(torneo: Torneo): void {
    this.torneoSeleccionadoId = torneo.id;
    this.busquedaEquipo = '';
    this.mensaje.set('');
  }

  get puedeInscribir(): boolean {

    const torneo = this.torneoSeleccionado;

    return !!torneo &&
      torneo.estado !== 'Finalizado' &&
      this.cantidadEquipos(torneo.id) < torneo.maxEquipos;
  }

  get torneoValido(): boolean {
    return this.nuevoTorneo.nombre.trim().length > 0 &&
      !!this.nuevoTorneo.fechaInicio &&
      this.modalidades.includes(this.nuevoTorneo.modalidad) &&
      Number.isInteger(this.nuevoTorneo.maxEquipos) &&
      this.nuevoTorneo.maxEquipos >= 2;
  }

  /** El celular del responsable es obligatorio: 10 dígitos y empieza por 3. */
  get celularValido(): boolean {
    return /^3[0-9]{9}$/.test(this.nuevoEquipo.celular.trim());
  }

  get equipoValido(): boolean {
    return this.nuevoEquipo.nombre.trim().length > 0 &&
      this.nuevoEquipo.responsable.trim().length > 0 &&
      this.celularValido &&
      Number.isInteger(this.nuevoEquipo.jugadores) &&
      this.nuevoEquipo.jugadores > 0 &&
      (this.equipoEditando !== null || this.puedeInscribir);
  }

  abrirModalTorneo(): void {

    this.nuevoTorneo = {
      nombre: '',
      modalidad: 'Fútbol 7',
      fechaInicio: this.obtenerFechaLocal(),
      maxEquipos: 12,
      descripcion: ''
    };

    this.error.set('');
    this.mensaje.set('');
    this.modal = 'torneo';
  }

  abrirModalEquipo(): void {

    if (!this.puedeInscribir) return;

    this.nuevoEquipo = {
      nombre: '',
      responsable: '',
      celular: '',
      jugadores: 8
    };

    this.equipoEditando = null;
    this.error.set('');
    this.mensaje.set('');
    this.modal = 'equipo';
  }

  /** Abre el formulario con los datos del equipo para corregirlos. */
  editarEquipo(equipo: Equipo): void {
    if (this.torneoSeleccionado?.estado === 'Finalizado') return;

    this.nuevoEquipo = {
      nombre: equipo.nombre,
      responsable: equipo.responsable,
      celular: equipo.celular,
      jugadores: equipo.jugadores
    };

    this.equipoEditando = equipo;
    this.error.set('');
    this.mensaje.set('');
    this.modal = 'equipo';
  }

  cerrarModal(): void {
    this.modal = null;
    this.equipoEditando = null;
    this.error.set('');
  }

  async crearTorneo(): Promise<void> {

    if (!this.torneoValido || this.guardando()) return;

    this.guardando.set(true);
    this.error.set('');

    try {
      const id = await this.api.crearTorneo({
        nombre: this.nuevoTorneo.nombre.trim(),
        modalidad: this.nuevoTorneo.modalidad,
        fechaInicio: this.nuevoTorneo.fechaInicio,
        maxEquipos: this.nuevoTorneo.maxEquipos,
        descripcion: this.nuevoTorneo.descripcion.trim()
      });

      await this.cargarDatos();

      this.filtroEstado = 'todos';
      this.busqueda = '';
      this.torneoSeleccionadoId = id;
      this.busquedaEquipo = '';

      this.modal = null;
      this.mensaje.set('Torneo creado correctamente.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo crear el torneo');
    } finally {
      this.guardando.set(false);
    }
  }

  async inscribirEquipo(): Promise<void> {

    if (!this.equipoValido || this.guardando()) return;

    this.guardando.set(true);
    this.error.set('');

    try {
      await this.api.inscribirEquipo({
        torneoId: this.torneoSeleccionadoId as string,
        nombre: this.nuevoEquipo.nombre.trim(),
        responsable: this.nuevoEquipo.responsable.trim(),
        celular: this.nuevoEquipo.celular.trim(),
        jugadores: this.nuevoEquipo.jugadores
      });

      await this.cargarDatos();

      this.modal = null;
      this.mensaje.set('Equipo inscrito correctamente.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo inscribir el equipo');
    } finally {
      this.guardando.set(false);
    }
  }

  /** Inscribe un equipo nuevo o guarda los cambios, según lo que se esté haciendo. */
  async guardarEquipo(): Promise<void> {
    if (this.equipoEditando) {
      await this.guardarCambiosEquipo();
    } else {
      await this.inscribirEquipo();
    }
  }

  private async guardarCambiosEquipo(): Promise<void> {
    if (!this.equipoValido || this.guardando() || !this.equipoEditando) return;

    this.guardando.set(true);
    this.error.set('');

    try {
      await this.api.editarEquipo(this.equipoEditando.id, {
        nombre: this.nuevoEquipo.nombre.trim(),
        responsable: this.nuevoEquipo.responsable.trim(),
        celular: this.nuevoEquipo.celular.trim(),
        jugadores: this.nuevoEquipo.jugadores
      });

      await this.cargarDatos();

      this.modal = null;
      this.equipoEditando = null;
      this.mensaje.set('Equipo actualizado correctamente.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo actualizar el equipo');
    } finally {
      this.guardando.set(false);
    }
  }

  /** Retira el equipo del torneo (solo administrador). No borra sus cuentas ni ventas. */
  async retirarEquipo(equipo: Equipo): Promise<void> {
    if (!window.confirm(`¿Retirar a ${equipo.nombre} del torneo?`)) return;

    this.mensaje.set('');
    this.error.set('');

    try {
      await this.api.retirarEquipo(equipo.id);
      await this.cargarDatos();
      this.mensaje.set('Equipo retirado del torneo.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo retirar el equipo');
    }
  }

  async cambiarEstado(
    torneo: Torneo,
    estado: EstadoTorneo
  ): Promise<void> {

    if (!this.estados.includes(estado)) return;

    if (torneo.estado === 'Finalizado' || torneo.estado === estado) return;

    if (
      estado === 'Finalizado' &&
      !window.confirm('¿Deseas finalizar este torneo?')
    ) {
      this.reiniciarDetalle();
      return;
    }

    this.mensaje.set('');
    this.error.set('');

    try {
      await this.api.cambiarEstado(torneo.id, estado);
      await this.cargarDatos();
      this.mensaje.set('Estado del torneo actualizado.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cambiar el estado');
      // El selector quedó mostrando el estado que no se aplicó: lo vuelve a dibujar
      this.reiniciarDetalle();
    }
  }

  /** Vuelve a dibujar el detalle para que el selector muestre el estado real del torneo. */
  private reiniciarDetalle(): void {
    const id = this.torneoSeleccionadoId;
    this.torneoSeleccionadoId = null;
    this.torneos.update(lista => [...lista]);

    setTimeout(() => {
      this.torneoSeleccionadoId = id;
      this.torneos.update(lista => [...lista]);
    });
  }

  formatoFecha(fecha: string): string {
    return fecha ? fecha.split('-').reverse().join('/') : 'Sin fecha';
  }
}