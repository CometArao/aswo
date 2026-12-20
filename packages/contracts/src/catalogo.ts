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

/** El producto del catálogo para una fila cargada; null = no está. */
export type CruceCatalogo = {
  producto: Producto;
  /** Se llama igual. Si no, es uno parecido y lo confirma la persona. */
  exacto: boolean;
} | null;

/**
 * Producto real del catálogo, con foto, parecido a una línea de la lista que no tiene producto.
 * Lo propone el agente; la persona decide si lo usa.
 */
export interface SugerenciaParecido {
  /** Línea de la lista a la que se le sugiere. */
  clave: string;
  /** Lo que pidió la persona. */
  pedido: string;
  producto: Producto;
  /** Se llama igual: es el mismo producto. */
  exacto: boolean;
  /** Características en las que coincide, como «malla», «galvanizada», «1.80». */
  coincide: string[];
  /** Lo que pidió y el producto no dice. */
  falta: string[];
}

export const UsarParecido = z.object({
  clave: z.string().regex(/^[\w-]{1,40}$/),
  producto: z.number().int().positive(),
});
export type UsarParecido = z.infer<typeof UsarParecido>;

export interface ResultadoCatalogo {
  productos: Producto[];
  hayMas: boolean;
  /** Ninguno tiene todas las palabras buscadas. */
  parecidos: boolean;
}

/** Cada tienda nombra sus categorías a su manera: aquí se juntan las que son de obra. */
export const FAMILIAS = {
  construccion: {
    nombre: 'Construcción',
    categorias: [
      'Materiales de Construcción',
      'Construcción',
      'Materiales de Obra',
      'Ladrillos y Bloques',
      'Fierro',
      'Barras',
      'Fierros, Mallas y Alambres',
      'Todo Construcción',
      'Cemento, Morteros y Aditivos',
      'Morteros',
      'Aditivos para Cemento',
      'Aditivos',
      'Yesos',
    ],
  },
  maderas: {
    nombre: 'Maderas y tableros',
    categorias: [
      'Maderas y Tableros',
      'Tableros mueblería',
      'Melamina',
      'Tableros',
    ],
  },
  techo: {
    nombre: 'Techo y tabiques',
    categorias: [
      'Techo y Aislante',
      'Techumbre',
      'Tabiquería',
      'Aislantes Térmicos',
      'Aislación',
      'Soluciones de Techo',
      'Planchas de Fibrocemento',
      'Siding Fibrocemento',
      'Perfil Tabique no Estructural',
      'Perfil Estructural',
      'Perfil Galvanizado',
      'Perfiles de Acero y Galvanizados',
    ],
  },
  ferreteria: {
    nombre: 'Ferretería',
    categorias: [
      'Ferretería',
      'Ver Todo Ferretería',
      'Ferretería y Gasfitería',
      'Fijaciones',
      'Fijaciones y tornillería',
      'Fijaciones y Adhesivos',
      'Fijaciones Adhesivas',
      'Adhesivos',
      'Herrajes y Quincallería',
      'Herramientas',
    ],
  },
  pinturas: {
    nombre: 'Pinturas',
    categorias: [
      'Pinturas',
      'Pinturas especiales',
      'Pinturas Especiales',
      'Protectores de Maderas',
      'Pintura para Techos',
      'Pinturas para Muros',
      'Pintura para Interior',
      'Pinturas para Exterior',
      'Pinturas Impermeabilizantes',
    ],
  },
  pisos: {
    nombre: 'Pisos y cerámicas',
    categorias: [
      'Pisos y Revestimientos',
      'Pisos',
      'Todo Pisos',
      'Pisos de Baño',
      'Pisos Flotantes',
      'Pisos Vinílicos',
      'Pisos y Superficies',
      'Pisos de Madera y Deck',
      'Cerámicas',
      'Mosaicos y Listeles',
      'Adhesivos para Pisos',
    ],
  },
  puertas: {
    nombre: 'Puertas y ventanas',
    categorias: [
      'Puertas y Ventanas',
      'Puertas',
      'Todo Puertas',
      'Puertas de Exterior',
      'Puertas, Ventanas y Molduras',
      'Puertas de Interior y Clóset',
      'Ventanas',
      'Todo Ventanas',
      'Ventanas de Aluminio',
    ],
  },
  gasfiteria: {
    nombre: 'Gasfitería',
    categorias: [
      'Gasfitería',
      'Ver Todo Gasfitería',
      'Bombas de Agua',
      'Bombas Sumergibles',
    ],
  },
  electricidad: {
    nombre: 'Electricidad',
    categorias: [
      'Electricidad',
      'Ver Todo Electricidad',
      'Cables y Alambres',
      'Placas Electricas',
    ],
  },
} as const satisfies Record<string, { nombre: string; categorias: readonly string[] }>;
export type Familia = keyof typeof FAMILIAS;

export const ORDENES_CATALOGO = { usados: 'Más utilizados', precio: 'Precio', nombre: 'Nombre' } as const;
export type OrdenCatalogo = keyof typeof ORDENES_CATALOGO;

/** Lo que se ve al entrar al catálogo, antes de buscar. */
export interface PortadaCatalogo {
  total: number;
  familias: Array<{ clave: Familia; total: number }>;
  /** Los que están en más listas. Vacío si todavía no hay suficientes. */
  masUsados: Producto[];
}

export const BuscarProductos = z.object({
  /** Sin texto se recorre el catálogo completo. */
  q: z.string().trim().min(2, 'Escribe al menos 2 letras.').max(100).optional(),
  tienda: z.enum(TIENDAS).optional(),
  familia: z.enum(Object.keys(FAMILIAS) as [Familia, ...Familia[]]).optional(),
  orden: z.enum(Object.keys(ORDENES_CATALOGO) as [OrdenCatalogo, ...OrdenCatalogo[]]).optional(),
  pagina: z.coerce.number().int().min(1).max(100).default(1),
});
export type BuscarProductos = z.infer<typeof BuscarProductos>;
