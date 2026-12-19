/** De dónde salió un dato. Todo número que ve el usuario debe poder citarse. */
export interface Fuente {
  tipo: 'especificacion' | 'ficha' | 'usuario' | 'supuesto';
  detalle: string;
}

export type CapaId =
  | 'adhesivo_fijacion'
  | 'aislante'
  | 'malla'
  | 'adhesivo_base'
  | 'terminacion';

/** Lo que la lectura de la especificación entrega para cada capa. */
export interface CapaEspecificada {
  capa: CapaId;
  espesorMm?: number;
  fuente: Fuente;
}

export interface Especificacion {
  sistema: 'aislacion_termica';
  superficieM2: number | null;
  capas: CapaEspecificada[];
}

export interface FichaTecnica {
  id: string;
  producto: string;
  capas: CapaId[];
  unidad: string;
  /** Consumo por m² y por capa, según el fabricante. */
  rendimientoPorM2: number;
  contenidoEnvase: number;
  envase: string;
  /** 0,1 = 10 %. null = la ficha no lo informa. */
  margen: number | null;
  motivoMargen?: string;
  espesorMm?: number;
  fuente: string;
}

export interface Alerta {
  nivel: 'bloquea' | 'advierte';
  codigo:
    | 'falta_superficie'
    | 'falta_capa'
    | 'falta_ficha'
    | 'ficha_invalida'
    | 'espesor_distinto'
    | 'margen_supuesto'
    | 'sin_oferta'
    | 'vence_pronto'
    | 'vencida'
    | 'anticipo'
    | 'flete_estimado'
    | 'sujeto_a_alza'
    | 'sustituto_sin_aprobar'
    | 'plazo_excedido'
    | 'oferta_invalida';
  mensaje: string;
}

export interface ItemCubicado {
  fichaId: string;
  producto: string;
  capas: CapaId[];
  unidad: string;
  envase: string;
  cantidadPlano: number;
  margen: number;
  cantidadConMargen: number;
  envasesPlano: number;
  envases: number;
  explicacion: string;
  fuentes: Fuente[];
}

export interface OfertaItem {
  fichaId: string;
  /** Precio por envase, con o sin IVA según `incluyeIva` de la cotización. */
  precioEnvase: number;
  envasesDisponibles: number;
  sustituto?: { producto: string; aprobado: boolean };
}

export interface Cotizacion {
  proveedorId: string;
  proveedor: string;
  distanciaKm: number;
  incluyeIva: boolean;
  /** Neto. null = el proveedor no lo informó y se estima por distancia. */
  flete: number | null;
  plazoDias: number;
  /** Fecha ISO (AAAA-MM-DD), último día en que vale. */
  validaHasta: string;
  /** 0,5 = 50 %. */
  anticipo: number;
  sujetaAAlza: boolean;
  items: OfertaItem[];
}
