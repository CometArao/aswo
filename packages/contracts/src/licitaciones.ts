import { z } from 'zod';

/** «1393093-128-LE26»: organismo, número y tipo con año. También se acepta el enlace de Mercado Público. */
export const CODIGO_LICITACION = /^\d{1,9}-\d{1,6}-[A-Z][A-Z0-9]{0,2}\d{2}$/;

/**
 * Enlace a la ficha del portal que no trae el código, como «DetailsAcquisition.aspx?qs=…».
 * El servidor abre esa ficha pública para saber de qué licitación es.
 */
export function enlaceFicha(texto: string): string | null {
  const m = /^https?:\/\/(?:www\.)?mercadopublico\.cl\/Procurement\/Modules\/RFB\/DetailsAcquisition\.aspx\?(?:[^#\s]*&)?qs=([A-Za-z0-9+/=%]{6,200})/i.exec(texto.trim());
  return m ? decodeURIComponent(m[1]!) : null;
}

/** Saca el código de lo que pegó la persona: el código solo o un enlace que lo contenga. */
export function codigoLicitacion(texto: string): string | null {
  const limpio = texto.trim().toUpperCase();
  const encontrado = /(?<!\d)\d{1,9}-\d{1,6}-[A-Z][A-Z0-9]{0,2}\d{2}(?![A-Z0-9])/.exec(limpio)?.[0];
  return encontrado && CODIGO_LICITACION.test(encontrado) ? encontrado : null;
}

export interface ItemLicitacion {
  descripcion: string;
  cantidad: number | null;
  unidad: string | null;
  /** Código de producto UNSPSC que usa Mercado Público. */
  categoria: string | null;
  /** Lo que escribió el organismo para el ítem, como «Malla cerco 1,80 x 2,50 m galvanizada». */
  detalle: string | null;
}

export interface PlazoLicitacion {
  nombre: string;
  /** ISO, ya en hora de Chile. */
  fecha: string;
}

export interface CriterioLicitacion {
  nombre: string;
  /** Porcentaje, como 45. null si el portal no lo dice. */
  ponderacion: number | null;
}

/** Documentos que el portal pide para ofertar y para contratar. */
export interface DocumentosLicitacion {
  administrativos: string[];
  tecnicos: string[];
  economicos: string[];
  /** Lo que pide al adjudicado (persona jurídica). */
  contratar: string[];
}

/** Lo que se lee de una licitación pública. Solo lectura: nada se envía al portal. */
export interface VistaLicitacion {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  /** Estado en palabras del portal, como «Publicada» o «Cerrada». */
  estado: string | null;
  tipo: string | null;
  organismo: string | null;
  region: string | null;
  direccion: string | null;
  publicada: string | null;
  cierre: string | null;
  adjudicacion: string | null;
  items: ItemLicitacion[];
  /** Ficha pública, donde se descargan las bases y anexos. */
  url: string;
  consultada: string;
  comuna: string | null;
  plazos: PlazoLicitacion[];
  criterios: CriterioLicitacion[];
  documentos: DocumentosLicitacion;
  /** Plazo y forma de pago, como «30 días contra factura · Transferencia electrónica». */
  pago: string | null;
  garantias: string | null;
  subcontratacion: string | null;
  /** Página de anexos del portal. Pide una verificación en el navegador: se abre allá, no la descarga el servidor. */
  urlAdjuntos: string | null;
  /** Solo en las Compras Ágiles, que traen otros datos que una licitación. */
  compraAgil?: {
    /** En pesos. */
    presupuesto: number | null;
    entregaDias: number | null;
    /** Nombres de los archivos publicados. */
    archivos: string[];
  };
}

/**
 * Por qué ya no se puede ofertar; null = sigue abierta. Manda la hora de cierre: el portal
 * demora en cambiar el estado.
 */
export function licitacionCerrada(l: Pick<VistaLicitacion, 'estado' | 'cierre' | 'compraAgil'>, ahora = Date.now()): string | null {
  const que = l.compraAgil ? 'Compra Ágil' : 'licitación';
  if (l.cierre && Date.parse(l.cierre) <= ahora) {
    const cierre = new Date(l.cierre).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Santiago' });
    return `Esta ${que} cerró el ${cierre} y ya no recibe ofertas.`;
  }
  return /cerrad|desiert|adjudicad|revocad|suspendid|cancelad|seleccionad|emitida/i.test(l.estado ?? '')
    ? `Esta ${que} está ${l.estado!.toLowerCase()} en Mercado Público y no recibe ofertas.`
    : null;
}

const raices = (t: string) =>
  new Set(t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter((p) => p.length > 3));

/**
 * La licitación pide la obra completa en un solo ítem («1 Unidad» con el nombre del proyecto).
 * Ese ítem no es un material ni una partida: lo que hay que comprar está en los adjuntos.
 */
export function pideObraCompleta(l: Pick<VistaLicitacion, 'nombre' | 'items'>): boolean {
  const [item, ...otros] = l.items;
  if (!item || otros.length || (item.cantidad ?? 1) !== 1) return false;
  const obra = raices(l.nombre);
  const detalle = raices(item.detalle ?? item.descripcion);
  const comunes = [...detalle].filter((p) => obra.has(p)).length;
  const servicio = /construcci|remodelaci|\bobras?\b|reparaci|mantenimiento de edific|contratista/i.test(item.descripcion);
  return comunes >= 3 && comunes / Math.min(obra.size, detalle.size) >= 0.6 ? true : servicio && /^(unidad|un|global|gl)?$/i.test(item.unidad ?? '');
}

export const DOCUMENTOS_VACIOS: DocumentosLicitacion = { administrativos: [], tecnicos: [], economicos: [], contratar: [] };

/** Lo que la persona eligió hacer con la licitación al crear la obra. */
export const VincularLicitacion = z.object({
  texto: z.string().trim().min(3).max(500),
  /** Cada ítem como partida, con su cantidad. Si viene una especificación, las partidas salen de ella. */
  partidas: z.boolean(),
});
export type VincularLicitacion = z.infer<typeof VincularLicitacion>;

/** Dónde va cada adjunto de una Compra Ágil al traerlo a la obra. */
export type DestinoAdjunto = 'especificacion' | 'itemizado' | 'planos' | 'otro';

/** Un archivo publicado en una Compra Ágil, que el portal deja bajar sin verificación. */
export interface AdjuntoLicitacion {
  id: string;
  nombre: string;
  destino: DestinoAdjunto;
}
