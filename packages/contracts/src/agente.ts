import { z } from 'zod';
import { TIENDAS, type Producto } from './catalogo.ts';
import { CLAVES_OBRA, CLAVES_PARTIDA, type Valor } from './ficha.ts';
import type { LineaLista } from './lista.ts';

/** Lo que se puede mostrar al lado de la conversación. */
export const PANELES = ['materiales', 'especificacion', 'pedido', 'ofertas', 'compra'] as const;
export type Panel = (typeof PANELES)[number];

/** Cambio a un material que ya está en la lista, pedido por la persona en la conversación. */
export const CambioLista = z.object({
  /** Número del material en la lista que recibió la IA. null = toda la lista, solo para quitar. */
  n: z.number().int().positive().nullable(),
  accion: z.enum(['quitar', 'fijar', 'sumar', 'restar', 'reemplazar']),
  cantidad: z.number().positive().max(1_000_000).nullable(),
  /** Para reemplazar: qué buscar en el catálogo, y en qué tienda si la dijo. */
  busqueda: z.string().min(2).max(120).nullable(),
  tienda: z.enum(TIENDAS).nullable(),
});
export type CambioLista = z.infer<typeof CambioLista>;

/** Cómo estaba una línea y cómo quedó. Sirve para mostrarlo y para deshacerlo. */
export interface CambioHecho {
  antes: LineaLista;
  /** null = se quitó. */
  despues: LineaLista | null;
}

/** Lo que la IA debe entregar en cada turno de conversación. */
export const RespuestaIA = z.object({
  tipo: z.enum(['respuesta', 'pregunta', 'propuesta', 'materiales', 'fuera_de_tema']),
  mensaje: z.string().min(1).max(1200),
  citas: z.array(z.object({ pagina: z.number().int(), cita: z.string() })),
  propuesta: z
    .object({
      partida: z.string().nullable(),
      campo: z.enum([...CLAVES_OBRA, ...CLAVES_PARTIDA]),
      valor: z.union([z.string(), z.number()]),
      unidad: z.string().nullable(),
      motivo: z.string().min(1),
      efecto: z.string().min(1),
    })
    .nullable(),
  /** Materiales que recomienda. Los productos y precios los pone el catálogo, no la IA. */
  materiales: z
    .array(
      z.object({
        nombre: z.string().min(2).max(120),
        /** Palabras con que se busca en el catálogo. */
        busqueda: z.string().min(2).max(100),
        motivo: z.string().min(1).max(300),
        /** Solo si la persona o el documento la dijeron. */
        cantidad: z.number().positive().max(1_000_000).nullable(),
      }),
    )
    .max(15),
  /** true solo si la persona pidió agregar estos materiales: el sistema los suma a la lista. */
  agregar: z.boolean(),
  /** Opciones de <mostrado> que la persona eligió: van a la lista tal como las vio. */
  elegidas: z
    .array(
      z.object({
        material: z.number().int().positive(),
        opcion: z.number().int().positive(),
        cantidad: z.number().positive().max(1_000_000).nullable(),
      }),
    )
    .max(15)
    .default([]),
  /** Cambios a materiales que ya están en la lista. Los aplica el sistema. */
  cambios: z.array(CambioLista).max(60).default([]),
  /** Materiales que la persona dijo que no necesita: no se le vuelven a recomendar. */
  noConsiderar: z.array(z.string().min(2).max(120)).max(10).default([]),
  /** Datos de la compra que la persona acaba de decir. null en cada uno que no dijo. */
  pedido: z
    .object({
      comuna: z.string().nullable(),
      calle: z.string().nullable(),
      despacho: z.boolean().nullable(),
      /** AAAA-MM-DD */
      fecha: z.string().nullable(),
      pago: z.enum(['contado', 'credito']).nullable(),
    })
    .nullable(),
  /** Nombre corto, solo mientras el pedido no tenga uno propio. */
  nombre: z.string().max(80).nullable(),
  /** Qué mostrar al lado; null = dejar lo que está. */
  panel: z.enum(PANELES).nullable(),
  /**
   * Partidas que la persona pidió quitar de la ficha: todas, o las de estos códigos.
   * No se borra nada aquí: queda como propuesta hasta que la persona la confirme.
   */
  borrar: z
    .object({ todas: z.boolean(), partidas: z.array(z.string().max(30)).max(300) })
    .nullable()
    .default(null),
});
export type RespuestaIA = z.infer<typeof RespuestaIA>;

/** Consultas que el agente elige hacer antes de responder. */
export type NombreHerramienta =
  | 'buscar_catalogo'
  | 'calcular_presupuesto'
  | 'buscar_proveedores'
  | 'comparar_ofertas'
  | 'buscar_en_documento';

/** Algo que el agente hizo de verdad para responder. */
export interface PasoAgente {
  herramienta: NombreHerramienta;
  titulo: string;
  detalle: string;
}

/** En qué está el agente mientras prepara la respuesta. */
export interface AgenteEnCurso {
  /** Lo que ya consultó. */
  pasos: PasoAgente[];
  /** «piensa»: decide o redacta. «productos»: ya redactó y busca lo que va a recomendar. */
  ahora: 'piensa' | 'productos' | NombreHerramienta;
  /** Lo que está buscando, si la consulta lo lleva. */
  consulta: string | null;
}

export interface Recomendado {
  nombre: string;
  motivo: string;
  cantidad: number | null;
  /** Lo que se encontró en el catálogo. Vacío = no hay nada parecido. */
  opciones: Producto[];
  /** Sin opciones: un producto real del catálogo que se le parece. Lo decide la persona. */
  parecido?: { producto: Producto; coincide: string[]; falta: string[] } | null;
}

export interface Propuesta {
  id: string;
  partida: string | null;
  campo: string;
  valor: Valor;
  unidad: string | null;
  motivo: string;
  efecto: string;
  estado: 'pendiente' | 'aceptada' | 'rechazada' | 'con_cambios';
  comentario: string | null;
  /** Códigos de las partidas que se quitan si la persona acepta. Solo en las propuestas de borrar. */
  borrar?: string[];
}

export const MensajePersona = z.object({
  mensaje: z.string().trim().min(1).max(2000),
  /** Tiene a la vista a quién se le va a pedir: «empieza» es la aprobación. */
  viendoRecomendacion: z.boolean().default(false),
  /** La etapa que tiene abierta y la que le toca, para que el agente conteste desde ahí. */
  viendo: z.enum(PANELES).optional(),
  sigue: z.enum(PANELES).optional(),
});

/**
 * Lo que hace la pantalla con una orden sobre el pedido: enviar lo que la persona ya vio,
 * mostrárselo antes, o esperar su «sí» para cancelar.
 */
export type AccionPedido = 'empezar' | 'recomendar' | 'confirmar_cancelar';

export const Decision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('aceptar') }),
  z.object({ decision: z.literal('rechazar') }),
  z.object({ decision: z.literal('pedir_cambios'), comentario: z.string().trim().min(1).max(1000) }),
]);
export type Decision = z.infer<typeof Decision>;
