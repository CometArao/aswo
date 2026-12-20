/** Material que pide la especificación, sumado entre todas sus partidas. */
export interface MaterialEspecificado {
  clave: string;
  nombre: string;
  /** Cómo se compra: saco, galón, plancha. */
  unidad: string;
  cantidad: number;
  partidas: string[];
  /** Cómo se llegó a la cantidad. */
  desarrollo: string;
  /** Usa un rendimiento habitual: hay que confirmarlo con la ficha técnica del producto. */
  supuesto: boolean;
}

/** Los materiales de la especificación, con lo que falta para tenerlos todos. */
export interface VistaMaterialesEspecificacion {
  materiales: MaterialEspecificado[];
  /** Partidas con materiales que todavía no se pueden calcular. */
  pendientes: Array<{ partida: string; nombre: string; motivo: 'cantidad' | 'unidad' | 'diseno' }>;
  /** Materiales que el documento pide sin decir cuánto llevan. */
  porRevisar: Array<{ partida: string; material: string }>;
  /** Cuántos ya están en la lista con la cantidad de hoy. */
  enLista: number;
}
