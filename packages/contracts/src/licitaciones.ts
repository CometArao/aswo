/** «1393093-128-LE26»: organismo, número y tipo con año. También se acepta el enlace de Mercado Público. */
export const CODIGO_LICITACION = /^\d{1,9}-\d{1,6}-[A-Z][A-Z0-9]{0,2}\d{2}$/;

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
}
