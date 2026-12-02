import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { DonacionService } from '../../services/donacion.service';
import { CategoriaService } from '../../services/categoria.service';
import { CampanaService } from '../../services/campana.service';
import { LocalService } from '../../services/local.service';
import { SessionService } from '../../services/session.service';
import { DonanteResumen, UsuarioService } from '../../services/usuario.service';
import { AuthService } from '../../services/auth.service';
import { Campana } from '../../models/campana.model';
import { Categoria, productosDeCategoria } from '../../models/categoria.model';
import { Local, CapacidadLocal } from '../../models/local.model';
import { DetalleDonacionRegistroRequest } from '../../models/donacion.model';
import { environment } from '../../../environments/environment';

interface DetalleForm {
  idCategoria: number;
  productoSeleccionado: string;
  descripcionDetalle: string;
  cantidadDeclarada: number;
  fechaVencimiento: string;
}

@Component({
  selector: 'app-donacion-form',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './donacion-form.html',
})
export class DonacionFormComponent implements OnInit {
  private donacionService = inject(DonacionService);
  private categoriaService = inject(CategoriaService);
  private campanaService = inject(CampanaService);
  private localService = inject(LocalService);
  private session = inject(SessionService);
  private usuarioService = inject(UsuarioService);
  private auth = inject(AuthService);

  user = this.session.getUser();
  esDonante = this.user?.nombreRol === 'Donante';
  esAdmin = this.session.esAdmin();
  esTrabajador =
    this.user?.nombreRol === 'Personal de Apoyo' ||
    this.user?.nombreRol === 'TrabajadorCentroAcopio';
  /** Solo el administrador y el personal de apoyo pueden abrir la trazabilidad. */
  puedeVerTrazabilidad = this.esAdmin || this.esTrabajador;

  categorias = signal<Categoria[]>([]);
  campanas = signal<Campana[]>([]);
  locales = signal<Local[]>([]);
  donantes = signal<DonanteResumen[]>([]);
  donantesError = signal('');
  capacidades = signal<Record<number, CapacidadLocal>>({});

  form = {
    idUsuario: this.esDonante ? (this.user?.idUsuario ?? 0) : 0,
    idLocalRecepcion: 0,
    idCampana: 0,
  };

  campanaSeleccionada = computed(
    () => this.campanas().find((c) => c.idCampana === this.form.idCampana) ?? null,
  );

  detalles = signal<DetalleForm[]>([this.nuevaFila()]);

  detallesValidos = signal(true);
  error = signal('');
  loading = signal(false);
  creada = signal<{ idDonacion: number; codigoSeguimiento: string } | null>(null);
  /** TC-FUNC-04: imagen del código QR generada por el backend para el código de seguimiento. */
  qrUrl = signal<string | null>(null);

  dialogoDonante = signal(false);
  creandoDonante = signal(false);
  donanteError = signal('');
  donanteForm = {
    dniUsuario: '',
    nombreUsuario: '',
    apellidosUsuario: '',
    correoUsuario: '',
    telefonoUsuario: '',
  };
  donanteContrasena = '';
  donanteContrasenaConfirm = '';

  ngOnInit() {
    this.categoriaService.listarActivas().subscribe((data) => this.categorias.set(data));
    this.campanaService.listarDisponibles().subscribe({
      next: (data) => this.campanas.set(data),
      error: () => this.campanas.set([]),
    });
    this.cargarLocales();
    if (!this.esDonante) this.recargarDonantes();
  }

  cargarLocales() {
    this.localService.listar().subscribe((data) => {
      this.locales.set(data);
      if (data.length === 0) return;

      forkJoin(
        data.map((l) =>
          this.localService.capacidad(l.idLocal).pipe(catchError(() => of(null))),
        ),
      ).subscribe((capacidades) => {
        const mapa: Record<number, CapacidadLocal> = {};
        for (const c of capacidades) {
          if (c) mapa[c.idLocal] = c;
        }
        this.capacidades.set(mapa);
      });
    });
  }

  localLleno(idLocal: number): boolean {
    return this.capacidades()[idLocal]?.lleno === true;
  }

  localSinVolumen(idLocal: number): boolean {
    return (this.capacidades()[idLocal]?.donacionesSinVolumen ?? 0) > 0;
  }

  localNoDisponible(idLocal: number): boolean {
    return this.localLleno(idLocal) || this.localSinVolumen(idLocal);
  }

  get localSeleccionadoLleno(): boolean {
    return this.form.idLocalRecepcion > 0 && this.localNoDisponible(this.form.idLocalRecepcion);
  }

  recargarDonantes() {
    this.donantesError.set('');
    this.usuarioService
      .listarDonantes()
      .subscribe({
        next: (data) => this.donantes.set(data),
        error: () => this.donantesError.set('No se pudo cargar la lista de donantes.'),
      });
  }

  abrirDialogoDonante() {
    this.donanteForm = {
      dniUsuario: '',
      nombreUsuario: '',
      apellidosUsuario: '',
      correoUsuario: '',
      telefonoUsuario: '',
    };
    this.donanteContrasena = '';
    this.donanteContrasenaConfirm = '';
    this.donanteError.set('');
    this.dialogoDonante.set(true);
  }

  cerrarDialogoDonante() {
    if (this.creandoDonante()) return;
    this.dialogoDonante.set(false);
  }

  get donantePasswordsMatch(): boolean {
    return this.donanteContrasena === this.donanteContrasenaConfirm;
  }

  crearDonante() {
    this.donanteError.set('');

    const f = this.donanteForm;
    if (!f.dniUsuario.trim() || !f.nombreUsuario.trim() || !f.apellidosUsuario.trim() || !f.correoUsuario.trim() || !f.telefonoUsuario.trim()) {
      this.donanteError.set('Completa todos los campos del donante.');
      return;
    }
    if (!/^[0-9]{8}$/.test(f.dniUsuario.trim()) || !/^[0-9]{9}$/.test(f.telefonoUsuario.trim())) {
      this.donanteError.set('El DNI debe tener 8 dígitos y el teléfono 9 dígitos.');
      return;
    }
    if (!this.donantePasswordsMatch) {
      this.donanteError.set('Las contraseñas no coinciden.');
      return;
    }
    if (!this.donanteContrasena) {
      this.donanteError.set('Ingresa una contraseña.');
      return;
    }

    this.creandoDonante.set(true);
    const body = { ...f, 'contraseña': this.donanteContrasena, tipoRegistro: 'DONANTE' as const };
    this.auth.register(body).subscribe({
      next: (usuario) => {
        this.creandoDonante.set(false);
        this.dialogoDonante.set(false);
        this.recargarDonantes();
        this.form.idUsuario = usuario.idUsuario;
      },
      error: (err) => {
        this.creandoDonante.set(false);
        this.donanteError.set(err.error?.message || 'Error al crear el donante');
      },
    });
  }

  nuevaFila(): DetalleForm {
    return {
      idCategoria: 0,
      productoSeleccionado: '',
      descripcionDetalle: '',
      cantidadDeclarada: 0,
      fechaVencimiento: '',
    };
  }

  agregarDetalle() {
    this.detalles.update((rows) => [...rows, this.nuevaFila()]);
  }

  quitarDetalle(i: number) {
    this.detalles.update((rows) => rows.filter((_, idx) => idx !== i));
  }

  unidadDe(fila: DetalleForm): string {
    const cat = this.categorias().find((c) => c.idCategoria === fila.idCategoria);
    return cat ? cat.unidadMedCate : '';
  }

  productosDe(fila: DetalleForm): string[] {
    const categoria = this.categorias().find((c) => c.idCategoria === fila.idCategoria);
    return categoria ? productosDeCategoria(categoria) : [];
  }

  cambiarCategoria(fila: DetalleForm) {
    fila.productoSeleccionado = '';
    fila.descripcionDetalle = '';
  }

  cambiarProducto(fila: DetalleForm) {
    fila.descripcionDetalle = fila.productoSeleccionado === '__otro__' ? '' : fila.productoSeleccionado;
  }

  formatearFecha(fecha: string): string | null {
    if (!fecha) return null;
    return `${fecha}T00:00:00`;
  }

  registrarOtra() {
    this.creada.set(null);
    this.qrUrl.set(null);
    this.form.idUsuario = this.esDonante ? (this.user?.idUsuario ?? 0) : 0;
    this.form.idLocalRecepcion = 0;
    this.form.idCampana = 0;
    this.detalles.set([this.nuevaFila()]);
    this.error.set('');
    this.detallesValidos.set(true);
  }

  validar() {
    const rows = this.detalles();
    const ok =
      rows.length > 0 &&
      rows.every((f) => f.idCategoria > 0 && f.cantidadDeclarada > 0 &&
        !!f.productoSeleccionado && !!f.descripcionDetalle.trim()) &&
      this.form.idLocalRecepcion > 0 &&
      this.form.idUsuario > 0;

    this.detallesValidos.set(ok);
    return ok;
  }

  onSubmit() {
    this.error.set('');

    if (this.localSeleccionadoLleno) {
      this.error.set('El centro de acopio está lleno o tiene donaciones antiguas sin volumen medido.');
      return;
    }

    if (!this.validar()) {
      this.error.set('Completa local, donante y al menos un detalle con categoría, producto y cantidad mayor a 0.');
      return;
    }

    const payload = {
      idUsuario: this.form.idUsuario,
      idLocalRecepcion: this.form.idLocalRecepcion,
      idCampana: this.form.idCampana > 0 ? this.form.idCampana : null,
      detalles: this.detalles().map((f) => ({
        idCategoria: f.idCategoria,
        descripcionDetalle: f.descripcionDetalle,
        cantidadDeclarada: Number(f.cantidadDeclarada),
        fechaVencimiento: this.formatearFecha(f.fechaVencimiento),
      })) as DetalleDonacionRegistroRequest[],
    };

    this.loading.set(true);

    this.donacionService.crear(payload).subscribe({
      next: (donacion) => {
        this.loading.set(false);
        this.creada.set({ idDonacion: donacion.idDonacion, codigoSeguimiento: donacion.codigoSeguimiento });
        if (donacion.codigoSeguimiento) {
          this.qrUrl.set(`${environment.apiUrl}/documentos/qr/${donacion.codigoSeguimiento}`);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Error al registrar la donación');
      },
    });
  }
}
