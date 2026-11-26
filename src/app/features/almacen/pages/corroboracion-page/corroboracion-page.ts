import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { catchError, of } from 'rxjs';
import { DonacionService } from '../../../../services/donacion.service';
import { CategoriaService } from '../../../../services/categoria.service';
import { Categoria } from '../../../../models/categoria.model';
import { ImagenService } from '../../../../services/imagen.service';
import { AlmacenService } from '../../../../services/almacen.service';
import { TrabajadorService } from '../../../../services/trabajador.service';
import { SessionService } from '../../../../services/session.service';
import { Donacion } from '../../../../models/donacion.model';
import { IMAGE_ALLOWED_TYPES, MAX_EVIDENCES_PER_DONATION, MAX_IMAGE_SIZE_BYTES } from '../../../../shared/config/file-upload.config';

interface FilaCorroboracion {
  idDetalle: number;
  categoria: string;
  descripcion: string;
  prometido: number;
  recibido: number | null;
  fechaVencimiento: string | null;
}

interface ItemAdicional {
  idCategoria: number;
  categoria: string;
  descripcionDetalle: string;
  cantidadVerificada: number;
}

type Incidencia = 'EXCEDENTE' | 'FALTANTE';

@Component({
  selector: 'app-corroboracion-page',
  standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe],
  templateUrl: './corroboracion-page.html',
})
export class CorroboracionPageComponent implements OnInit {
  private donacionService = inject(DonacionService);
  private categoriaService = inject(CategoriaService);
  private imagenService = inject(ImagenService);
  private almacenService = inject(AlmacenService);
  private trabajadorService = inject(TrabajadorService);
  private session = inject(SessionService);
  private route = inject(ActivatedRoute);

  pendientes = signal<Donacion[]>([]);
  codigoInput = signal('');
  seleccion = signal<Donacion | null>(null);
  filas = signal<FilaCorroboracion[]>([]);
  categorias = signal<Categoria[]>([]);
  adicionales = signal<ItemAdicional[]>([]);
  adicionalForm: { idCategoria: number; descripcionDetalle: string; cantidadVerificada: number | null } = {
    idCategoria: 0, descripcionDetalle: '', cantidadVerificada: null,
  };

  cargandoPendientes = signal(true);
  codigoError = signal('');
  enviando = signal(false);
  exito = signal('');
  error = signal('');

  evidencias = signal<File[]>([]);
  previews = signal<string[]>([]);
  evidenciaError = signal('');

  modalAbierto = signal(false);

  lat = signal<number | null>(null);
  lon = signal<number | null>(null);
  volumenVerificadoM3 = signal<number | null>(null);
  gpsNavegando = signal(false);
  gpsError = signal('');

  usuario = this.session.getUser();

  formatosPermitidos = IMAGE_ALLOWED_TYPES;
  maxTamanoBytes = MAX_IMAGE_SIZE_BYTES;
  maxEvidencias = MAX_EVIDENCES_PER_DONATION;

  totalItems = computed(() =>
    this.filas().reduce((acc, f) => acc + (f.prometido ?? 0), 0),
  );

  conIncidencias = computed(
    () => this.filas().filter((f) => f.recibido != null && f.recibido !== f.prometido).length
      + this.adicionales().length,
  );

  incidenciaOf(fila: FilaCorroboracion): Incidencia | null {
    if (fila.recibido == null) return null;
    if (fila.recibido === fila.prometido) return null;
    return fila.recibido > fila.prometido ? 'EXCEDENTE' : 'FALTANTE';
  }

  puedeValidar = computed(
    () =>
      this.filas().length > 0 &&
      this.volumenVerificadoM3() != null && this.volumenVerificadoM3()! >= 0.001 &&
      Math.abs(Math.round(this.volumenVerificadoM3()! * 1000) - this.volumenVerificadoM3()! * 1000) < 1e-7 &&
      this.filas().every(
        (f) => f.recibido != null && Number.isFinite(f.recibido) && f.recibido >= 0,
      ),
  );

  huecosEvidencia = computed(() => this.maxEvidencias - this.evidencias().length);

  ngOnInit() {
    this.categoriaService.listarActivas().subscribe({
      next: data => this.categorias.set(data),
      error: () => this.error.set('No se pudieron cargar las categorías para ítems adicionales.'),
    });
    // Atajo desde el alta de donación: /almacen/verificar?codigo=AYU-XXX
    // precarga el código y selecciona la donación sin buscarla a mano.
    const codigo = this.route.snapshot.queryParamMap.get('codigo')?.trim().toUpperCase();
    if (codigo) {
      this.codigoInput.set(codigo);
      this.cargarPendientes(() => this.buscarPorCodigo());
    } else {
      this.cargarPendientes();
    }
  }

  cargarPendientes(alFinalizar?: () => void) {
    this.cargandoPendientes.set(true);
    this.codigoError.set('');
    this.donacionService.listar().subscribe({
      next: (data) => {
        this.pendientes.set(this.filtrarVerificables(data));
        this.cargandoPendientes.set(false);
        alFinalizar?.();
      },
      error: () => {
        this.pendientes.set([]);
        this.cargandoPendientes.set(false);
        this.codigoError.set('No se pudieron cargar las donaciones.');
        alFinalizar?.();
      },
    });
  }

  private filtrarVerificables(data: Donacion[]): Donacion[] {
    return data.filter((d) => d.estadoActual === 'REGISTRADO');
  }

  onCodigoChange(event: Event) {
    this.codigoInput.set((event.target as HTMLInputElement).value.toUpperCase());
  }

  buscarPorCodigo() {
    const codigo = this.codigoInput().trim().toUpperCase();
    if (!codigo) {
      this.codigoError.set('Ingresa el código de seguimiento de la donación.');
      return;
    }
    this.cargandoPendientes.set(true);
    this.codigoError.set('');
    this.error.set('');

    this.donacionService.porCodigo(codigo).subscribe({
      next: (donacion) => {
        this.cargandoPendientes.set(false);
        if (donacion.estadoActual !== 'REGISTRADO') {
          this.error.set('No se encontró una donación corroborable con ese código.');
          return;
        }
        this.pendientes.update((list) =>
          list.some((d) => d.idDonacion === donacion.idDonacion) ? list : [donacion, ...list],
        );
        this.cargarDonacion(donacion);
      },
      error: () => {
        this.cargandoPendientes.set(false);
        this.codigoError.set('No se encontró una donación corroborable con ese código.');
      },
    });
  }

  seleccionarPendiente(event: Event) {
    const id = Number((event.target as HTMLSelectElement).value);
    const d = this.pendientes().find((x) => x.idDonacion === id);
    if (d) this.cargarDonacion(d);
  }

  cargarDonacion(d: Donacion) {
    this.limpiar();
    this.seleccion.set(d);
    this.adicionales.set([]);
    this.filas.set(
      d.detalles.map((det) => ({
        idDetalle: det.idDetalle,
        categoria: det.nombreCategoria,
        descripcion: det.descripcionDetalle,
        prometido: det.cantidadDeclarada,
        recibido: null,
        fechaVencimiento: det.fechaVencimiento,
      })),
    );
  }

  onRecibidoChange(fila: FilaCorroboracion, event: Event) {
    const raw = (event.target as HTMLInputElement).value;
    const valor = raw === '' ? null : Number(raw);
    const limpio = valor != null && Number.isFinite(valor) && valor >= 0 ? valor : null;
    this.filas.update((rows) =>
      rows.map((r) => (r.idDetalle === fila.idDetalle ? { ...r, recibido: limpio } : r)),
    );
    this.error.set('');
  }

  agregarAdicional() {
    const f = this.adicionalForm;
    const categoria = this.categorias().find(c => c.idCategoria === Number(f.idCategoria));
    if (!categoria || f.cantidadVerificada == null || !Number.isFinite(f.cantidadVerificada)
        || f.cantidadVerificada <= 0 || f.cantidadVerificada > 99999999.99
        || Math.abs(Math.round(f.cantidadVerificada * 100) - f.cantidadVerificada * 100) > 1e-7) {
      this.error.set('Selecciona una categoría y una cantidad mayor a cero con hasta dos decimales.');
      return;
    }
    this.adicionales.update(items => [...items, {
      idCategoria: categoria.idCategoria,
      categoria: categoria.nombreCategoria,
      descripcionDetalle: f.descripcionDetalle.trim().slice(0, 200),
      cantidadVerificada: f.cantidadVerificada!,
    }]);
    this.adicionalForm = { idCategoria: 0, descripcionDetalle: '', cantidadVerificada: null };
    this.error.set('');
  }

  quitarAdicional(index: number) {
    this.adicionales.update(items => items.filter((_, i) => i !== index));
  }

  onSeleccionarEvidencias(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';

    const invalidos = files.filter(
      (f) => !this.formatosPermitidos.includes(f.type) || f.size > this.maxTamanoBytes,
    );
    if (invalidos.length > 0) {
      this.evidenciaError.set('Formato no permitido. Solo JPG, PNG o WebP (máx. 10 MB).');
      return;
    }
    const disponibles = this.huecosEvidencia();
    if (files.length > disponibles) {
      this.evidenciaError.set(`Solo puedes adjuntar hasta ${this.maxEvidencias} fotos de evidencia.`);
      return;
    }
    this.evidenciaError.set('');
    const nuevasPreviews = files.map((f) => URL.createObjectURL(f));
    this.evidencias.update((prev) => [...prev, ...files]);
    this.previews.set([...this.previews(), ...nuevasPreviews]);
  }

  quitarEvidencia(index: number) {
    const remover = this.previews()[index];
    if (remover) URL.revokeObjectURL(remover);
    this.evidencias.update((prev) => prev.filter((_, i) => i !== index));
    this.previews.update((prev) => prev.filter((_, i) => i !== index));
    this.evidenciaError.set('');
  }

  obtenerGPS() {
    if (this.lat() != null && this.lon() != null) return;
    if (!navigator.geolocation) {
      this.gpsError.set('Tu navegador no soporta geolocalización.');
      return;
    }
    this.gpsNavegando.set(true);
    this.gpsError.set('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.lat.set(pos.coords.latitude);
        this.lon.set(pos.coords.longitude);
        this.gpsNavegando.set(false);
      },
      (err) => {
        this.gpsNavegando.set(false);
        this.gpsError.set('No se pudo obtener el GPS (' + (err.message || 'permiso denegado') + ').');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  confirmar() {
    const d = this.seleccion();
    if (!d || !this.puedeValidar()) return;
    this.obtenerGPS();
    if (this.conIncidencias() > 0) {
      this.modalAbierto.set(true);
    } else {
      this.enviar();
    }
  }

  cerrarModal() {
    this.modalAbierto.set(false);
  }

  confirmarConIncidencias() {
    this.modalAbierto.set(false);
    this.enviar();
  }

  private enviar() {
    const d = this.seleccion();
    if (!d || !this.puedeValidar()) return;
    this.enviando.set(true);
    this.error.set('');

    if (this.session.esAdmin()) {
      this.corroborarYEnviar(d);
      return;
    }

    this.trabajadorService.obtenerTrabajadorPorUsuario(this.usuario?.idUsuario ?? 0).subscribe({
      next: (trabajador) => {
        if (!trabajador) {
          this.enviando.set(false);
          this.error.set(
            'No se encontró un perfil de trabajador asociado a tu cuenta. Verifica que estés registrado como Personal de Apoyo.',
          );
          return;
        }
        this.corroborarYEnviar(d, trabajador.idTrabajador);
      },
      error: () => {
        this.enviando.set(false);
        this.error.set('No se pudo verificar tu perfil de trabajador. Intenta nuevamente.');
      },
    });
  }

  private corroborarYEnviar(d: Donacion, idTrabajador?: number) {
    const detalles = this.filas().map((f) => ({
      idDetalle: f.idDetalle,
      cantidadVerificada: f.recibido!,
    }));

    this.almacenService
      .corroborarRecepcion({
        idDonacion: d.idDonacion,
        idLocal: d.idLocalRecepcion,
        volumenVerificadoM3: this.volumenVerificadoM3()!,
        idTrabajador,
        latitud: this.lat() ?? undefined,
        longitud: this.lon() ?? undefined,
        detalles,
        adicionales: this.adicionales().map(({ idCategoria, descripcionDetalle, cantidadVerificada }) =>
          ({ idCategoria, descripcionDetalle, cantidadVerificada })),
      })
      .subscribe({
        next: () => {
          this.subirEvidencias(d);
        },
        error: (err) => {
          this.enviando.set(false);
          this.error.set(err.error?.message || 'Error al confirmar la recepción. Intenta nuevamente.');
        },
      });
  }

  private subirEvidencias(d: Donacion) {
    const files = this.evidencias();
    if (files.length === 0) {
      this.finalizar(d);
      return;
    }
    this.imagenService
      .subirEvidencias(d.idDonacion, files)
      .pipe(catchError(() => of(null)))
      .subscribe({
        next: () => this.finalizar(d, ' '),
        error: () => this.finalizar(d),
      });
  }

  private finalizar(d: Donacion, extra = '') {
    this.enviando.set(false);
    this.exito.set(
      `Recepción corroborada correctamente para ${d.codigoSeguimiento}.${extra.trim() ? ' No se pudieron adjuntar las evidencias.' : ''}`,
    );
    this.pendientes.update((list) => list.filter((x) => x.idDonacion !== d.idDonacion));
    this.seleccion.set(null);
    this.filas.set([]);
    this.volumenVerificadoM3.set(null);
    this.adicionales.set([]);
    this.previews().forEach((p) => URL.revokeObjectURL(p));
    this.evidencias.set([]);
    this.previews.set([]);
    this.gpsError.set('');
  }

  private limpiar() {
    this.error.set('');
    this.exito.set('');
    this.codigoError.set('');
    this.previews().forEach((p) => URL.revokeObjectURL(p));
    this.evidencias.set([]);
    this.previews.set([]);
    this.evidenciaError.set('');
    this.gpsError.set('');
    this.lat.set(null);
    this.volumenVerificadoM3.set(null);
    this.lon.set(null);
  }
}
