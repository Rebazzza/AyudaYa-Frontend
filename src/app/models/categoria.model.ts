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

const PRODUCTOS_INICIALES: Record<string, string[]> = {
  alimentos: ['Arroz', 'Atún en conserva', 'Fideos', 'Lentejas', 'Frejoles', 'Aceite', 'Leche envasada', 'Azúcar'],
  medicinas: ['Paracetamol', 'Suero oral', 'Gasas', 'Alcohol etílico', 'Vendas', 'Mascarillas', 'Guantes'],
  ropa: ['Polos', 'Pantalones', 'Casacas', 'Chompas', 'Ropa de bebé', 'Calzado', 'Frazadas'],
  'aseo personal': ['Jabón', 'Champú', 'Pasta dental', 'Cepillos dentales', 'Papel higiénico', 'Pañales', 'Toallas higiénicas'],
  'agua y bebidas': ['Agua embotellada', 'Bidones de agua', 'Bebidas rehidratantes'],
};

/** Compatibilidad con categorías creadas antes de que el backend incluyera productos. */
export function productosDeCategoria(categoria: Categoria): string[] {
  if (Array.isArray(categoria.productos) && categoria.productos.length) return categoria.productos;
  return PRODUCTOS_INICIALES[categoria.nombreCategoria.trim().toLocaleLowerCase('es-PE')] ?? [];
}
