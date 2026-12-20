import { z } from 'zod';

/** Estándar de especificación técnica, versión 1.0. */
export const NIVELES = ['cubicar', 'cotizar', 'comprar'] as const;
export type Nivel = (typeof NIVELES)[number];

export interface Campo {
  nombre: string;
  /** Primer nivel que no se puede alcanzar sin este dato. */
  nivel: Nivel;
  /** Si está, ayuda; si falta, no detiene la obra. */
  opcional?: true;
}

export const CAMPOS_OBRA = {
  obra: { nombre: 'Nombre de la obra', nivel: 'cotizar' },
  comuna: { nombre: 'Comuna', nivel: 'cotizar' },
  alcance: { nombre: 'Alcance y límites', nivel: 'cubicar', opcional: true },
  condiciones_sitio: { nombre: 'Condiciones del sitio', nivel: 'cotizar', opcional: true },
  documentos: { nombre: 'Documentos y cuál manda', nivel: 'cubicar', opcional: true },
  /** Solo lo que diga el documento: la fecha que ven los proveedores se elige en el pedido. */
  fecha_requerida: { nombre: 'Para cuándo se necesitan los materiales', nivel: 'comprar', opcional: true },
} as const satisfies Record<string, Campo>;

export const CAMPOS_PARTIDA = {
  accion: { nombre: 'Acción', nivel: 'cubicar', opcional: true },
  ubicacion: { nombre: 'Ubicación', nivel: 'cubicar', opcional: true },
  cantidad: { nombre: 'Cantidad', nivel: 'cubicar' },
  base_cantidad: { nombre: 'Qué mide la cantidad: obra o material, capas y pérdidas', nivel: 'cubicar', opcional: true },
  materiales: { nombre: 'Materiales y propiedades', nivel: 'cubicar' },
  accesorios: { nombre: 'Accesorios', nivel: 'cubicar', opcional: true },
  ejecucion: { nombre: 'Ejecución', nivel: 'cubicar', opcional: true },
  quien_suministra: { nombre: 'Quién suministra', nivel: 'cotizar', opcional: true },
  variacion: { nombre: 'En qué puede variar', nivel: 'comprar', opcional: true },
  respaldo: { nombre: 'Ficha técnica o certificado', nivel: 'comprar', opcional: true },
} as const satisfies Record<string, Campo>;

export type CampoObra = keyof typeof CAMPOS_OBRA;
export type CampoPartida = keyof typeof CAMPOS_PARTIDA;
export const CLAVES_OBRA = Object.keys(CAMPOS_OBRA) as [CampoObra, ...CampoObra[]];
export const CLAVES_PARTIDA = Object.keys(CAMPOS_PARTIDA) as [CampoPartida, ...CampoPartida[]];

export type Valor = string | number;
export type Origen =
  | { tipo: 'documento'; pagina: number; cita: string }
  | { tipo: 'persona'; fecha: string }
  /** Fila del itemizado o presupuesto en Excel que subió la persona. */
  | { tipo: 'itemizado'; archivo: string; hoja: string; fila: number; cita: string }
  /** Ítem de la licitación en Mercado Público. */
  | { tipo: 'licitacion'; codigo: string; item: number; cita: string };

export interface Alternativa {
  valor: Valor;
  unidad: string | null;
  origen: Origen;
}

export type Dato =
  | { estado: 'falta' }
  | ({ estado: 'leido' | 'confirmado' } & Alternativa)
  | { estado: 'conflicto'; alternativas: Alternativa[] };

export interface Partida {
  codigo: string;
  nombre: string;
  /** Una partida por diseñar no se puede cubicar hasta aprobar su diseño. */
  tipo: 'definida' | 'por_disenar';
  datos: Record<CampoPartida, Dato>;
}

export interface Ficha {
  obra: Record<CampoObra, Dato>;
  partidas: Partida[];
}

export interface Pendiente {
  nivel: Nivel;
  /** null = dato de la obra completa. */
  partida: string | null;
  campo: CampoObra | CampoPartida | 'partidas' | 'diseno';
  mensaje: string;
}

export interface Avance {
  /** Último nivel alcanzado; null = todavía no se puede cubicar. */
  listaPara: Nivel | null;
  pendientes: Pendiente[];
}

const datoLeido = {
  valor: z.union([z.string(), z.number()]),
  unidad: z.string().nullable(),
  pagina: z.number().int(),
  cita: z.string(),
};

/** Lo que la IA debe entregar al leer un documento. */
export const LecturaIA = z.object({
  obra: z.array(z.object({ campo: z.enum(CLAVES_OBRA), ...datoLeido })),
  partidas: z.array(
    z.object({
      codigo: z.string(),
      nombre: z.string(),
      tipo: z.enum(['definida', 'por_disenar']),
      datos: z.array(z.object({ campo: z.enum(CLAVES_PARTIDA), ...datoLeido })),
    }),
  ),
});
export type LecturaIA = z.infer<typeof LecturaIA>;
