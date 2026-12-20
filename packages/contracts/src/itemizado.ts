/** Una línea del itemizado o presupuesto. Los oficiales suelen traer la cantidad en blanco: la pone quien oferta. */
export interface ItemPresupuesto {
  codigo: string;
  descripcion: string;
  unidad: string | null;
  cantidad: number | null;
  hoja: string;
  fila: number;
}

export interface Asignada {
  partida: string;
  item: ItemPresupuesto;
  /** Cómo se encontró: mismo código (y nombre parecido) o solo por el nombre. */
  por: 'codigo' | 'nombre';
  /** Qué pasó con la cantidad de la partida. */
  resultado: 'nueva' | 'igual' | 'conflicto' | 'se_mantiene' | 'sin_cantidad';
}

/** Lo que se sacó del itemizado y a qué partidas fue. */
export interface VistaItemizado {
  archivo: string;
  fecha: string;
  items: number;
  asignadas: Asignada[];
  /** Líneas del itemizado que no calzan con ninguna partida. */
  sinPartida: ItemPresupuesto[];
  /** Partidas creadas desde el itemizado porque la ficha no tenía ninguna. */
  creadas: number;
  /** Título de cada capítulo por su número: «3» → «CAMARINES». */
  capitulos?: Record<string, string>;
}

export const MAX_ITEMIZADO_MB = 10;
