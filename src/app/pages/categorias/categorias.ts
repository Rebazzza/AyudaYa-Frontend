import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CategoriaService } from '../../services/categoria.service';
import { SessionService } from '../../services/session.service';
import { Categoria, CategoriaRequest, productosDeCategoria } from '../../models/categoria.model';
import { PaginationComponent, paginar } from '../../components/pagination/pagination';

@Component({
  selector: 'app-categorias',
  standalone: true,
  imports: [FormsModule, PaginationComponent],
  templateUrl: './categorias.html',
})
export class CategoriasComponent implements OnInit {
  private categoriaService = inject(CategoriaService);
  private session = inject(SessionService);

  esAdmin = this.session.esAdmin();

  categorias = signal<Categoria[]>([]);
  loading = signal(true);
  saving = signal(false);
  backendAdmiteProductos = signal(true);
  error = signal('');
  showForm = signal(false);
  editandoId = signal<number | null>(null);

  pagina = signal(0);
  paginaCategorias = paginar(this.categorias, this.pagina, 10);

  form: CategoriaRequest = {
    nombreCategoria: '',
    unidadMedCate: '',
    refrigerar: false,
    productos: [],
  };

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.loading.set(true);
    this.categoriaService.listar().subscribe({
      next: (data) => {
        this.categorias.set(data);
        this.backendAdmiteProductos.set(data.every((categoria) => Array.isArray(categoria.productos)));
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  abrirNueva() {
    this.editandoId.set(null);
    this.form = { nombreCategoria: '', unidadMedCate: '', refrigerar: false, productos: [''] };
    this.error.set('');
    this.showForm.set(true);
  }

  abrirEdicion(c: Categoria) {
    this.editandoId.set(c.idCategoria);
    this.form = {
      nombreCategoria: c.nombreCategoria,
      unidadMedCate: c.unidadMedCate,
      refrigerar: c.refrigerar,
      productos: [...productosDeCategoria(c)],
    };
    this.error.set('');
    this.showForm.set(true);
  }

  cancelar() {
    this.showForm.set(false);
    this.editandoId.set(null);
    this.error.set('');
  }

  agregarProducto() {
    if (this.form.productos.length < 50) this.form.productos.push('');
  }

  quitarProducto(index: number) {
    this.form.productos.splice(index, 1);
  }

  cantidadProductos(categoria: Categoria): number {
    return productosDeCategoria(categoria).length;
  }

  guardar() {
    if (!this.backendAdmiteProductos()) {
      this.error.set('El backend todavía no admite listas de productos. Actualízalo antes de guardar categorías.');
      return;
    }
    if (!this.form.nombreCategoria.trim() || !this.form.unidadMedCate.trim()) {
      this.error.set('El nombre y la unidad de medida son obligatorios.');
      return;
    }
    const productos = this.form.productos.map((nombre) => nombre.trim());
    if (productos.length === 0) {
      this.error.set('Agrega al menos un producto a la categoría.');
      return;
    }
    if (productos.some((nombre) => !nombre || nombre.length > 100)) {
      this.error.set('Completa los productos o quita las filas vacías. Cada nombre admite hasta 100 caracteres.');
      return;
    }
    if (productos.some((nombre) => nombre.toLocaleLowerCase() === 'otro') ||
        new Set(productos.map((nombre) => nombre.toLocaleLowerCase())).size !== productos.length) {
      this.error.set('No repitas productos. “Otro” ya aparece automáticamente en el formulario de donación.');
      return;
    }

    this.saving.set(true);
    this.error.set('');

    const request = {
      ...this.form,
      refrigerar: this.form.refrigerar ?? false,
      productos,
    };

    const action = this.editandoId()
      ? this.categoriaService.actualizar(this.editandoId()!, request)
      : this.categoriaService.crear(request);

    action.subscribe({
      next: () => {
        this.saving.set(false);
        this.showForm.set(false);
        this.editandoId.set(null);
        this.cargar();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err.error?.message || err.message || 'Error al guardar la categoría');
      },
    });
  }

  deshabilitar(id: number, nombre: string) {
    if (!confirm(`¿Deshabilitar la categoría "${nombre}"?`)) return;

    this.categoriaService.deshabilitar(id).subscribe({
      next: () => this.cargar(),
      error: (err) => {
        this.error.set(err.error?.message || 'No se pudo deshabilitar la categoría');
      },
    });
  }
}
