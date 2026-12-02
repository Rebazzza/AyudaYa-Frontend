export interface Categoria {
  idCategoria: number;
  nombreCategoria: string;
  unidadMedCate: string;
  refrigerar: boolean;
  activo: boolean;
  productos: string[];
}

export interface CategoriaRequest {
  nombreCategoria: string;
  unidadMedCate: string;
  refrigerar?: boolean;
  productos: string[];
}
