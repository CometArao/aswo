import { z } from 'zod';

export const TIENDAS = ['imperial', 'construmart', 'sodimac', 'easy'] as const;

export const NOMBRE_TIENDA: Record<(typeof TIENDAS)[number], string> = {
  imperial: 'Imperial',
  construmart: 'Construmart',
  sodimac: 'Sodimac',
  easy: 'Easy',
};

export const ProductoNuevo = z.object({
  tienda: z.enum(TIENDAS),
  sku: z.string().min(1),
  nombre: z.string().min(1),
  marca: z.string().nullable(),
  categoria: z.string().nullable(),
  unidad: z.string().min(1),
  /** Con IVA. */
  precio: z.number().int().positive().nullable(),
  /** Día en que se vio ese precio. */
  precioAl: z.iso.date(),
  url: z.httpUrl().nullable(),
  imagen: z.httpUrl().nullable(),
  grupo: z.string().nullable(),
});
export type ProductoNuevo = z.infer<typeof ProductoNuevo>;

export type Producto = ProductoNuevo & { id: number };

export interface ResultadoCatalogo {
  productos: Producto[];
  hayMas: boolean;
  /** Ninguno tiene todas las palabras buscadas. */
  parecidos: boolean;
}

export const BuscarProductos = z.object({
  q: z.string().trim().min(2, 'Escribe al menos 2 letras.').max(100),
  tienda: z.enum(TIENDAS).optional(),
  pagina: z.coerce.number().int().min(1).max(100).default(1),
});
export type BuscarProductos = z.infer<typeof BuscarProductos>;
