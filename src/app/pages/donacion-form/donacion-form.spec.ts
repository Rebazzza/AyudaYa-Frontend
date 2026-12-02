import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DonacionService } from '../../services/donacion.service';
import { CategoriaService } from '../../services/categoria.service';
import { CampanaService } from '../../services/campana.service';
import { LocalService } from '../../services/local.service';
import { SessionService } from '../../services/session.service';
import { UsuarioService } from '../../services/usuario.service';
import { AuthService } from '../../services/auth.service';
import { DonacionFormComponent } from './donacion-form';

describe('Selección de productos en donaciones', () => {
  it('usa el producto de la categoría y exige una descripción para Otro', async () => {
    await TestBed.configureTestingModule({
      imports: [DonacionFormComponent],
      providers: [
        provideRouter([]),
        { provide: DonacionService, useValue: {} },
        { provide: CategoriaService, useValue: {} },
        { provide: CampanaService, useValue: {} },
        { provide: LocalService, useValue: {} },
        { provide: UsuarioService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: SessionService, useValue: {
          getUser: () => ({ idUsuario: 1, nombreRol: 'Donante', token: 'prueba' }),
          esAdmin: () => false,
        } },
      ],
    }).compileComponents();

    const componente = TestBed.createComponent(DonacionFormComponent).componentInstance;
    componente.categorias.set([{
      idCategoria: 1, nombreCategoria: 'Alimentos', unidadMedCate: 'Kg',
      refrigerar: false, activo: true, productos: ['Arroz', 'Atún en conserva'],
    }]);
    componente.form.idLocalRecepcion = 1;
    const fila = componente.detalles()[0];
    fila.idCategoria = 1;
    componente.cambiarCategoria(fila);

    expect(componente.productosDe(fila)).toEqual(['Arroz', 'Atún en conserva']);
    componente.categorias.update((categorias) => [{ ...categorias[0], productos: [] }]);
    expect(componente.productosDe(fila)).toContain('Arroz');
    componente.categorias.update((categorias) => [{ ...categorias[0], productos: undefined as unknown as string[] }]);
    expect(componente.productosDe(fila)).toContain('Atún en conserva');
    expect(componente.validar()).toBe(false);

    fila.productoSeleccionado = 'Arroz';
    componente.cambiarProducto(fila);
    fila.cantidadDeclarada = 2;
    expect(fila.descripcionDetalle).toBe('Arroz');
    expect(componente.validar()).toBe(true);

    fila.productoSeleccionado = '__otro__';
    componente.cambiarProducto(fila);
    expect(componente.validar()).toBe(false);
    fila.descripcionDetalle = 'Harina de maíz';
    expect(componente.validar()).toBe(true);
  });
});
