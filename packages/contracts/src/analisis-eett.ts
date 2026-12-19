/** Progreso en vivo mientras se extrae, analiza y audita una especificación técnica. */
export interface ProgresoLectura {
  etapa: 'extrayendo' | 'ocr' | 'dividiendo' | 'analizando' | 'auditando';
  porcentaje: number;
  detalle: string;
  paginasTotales: number;
  paginasProcesadas: number;
  paginasVisuales: number;
  bloquesTotales: number;
  bloquesProcesados: number;
}

export interface ResumenEjecutivoEett {
  proyecto: string | null;
  normas: string[];
  permisos: string[];
  plazos: string[];
  garantias: string[];
}

export interface PartidaEett {
  /** Orden secuencial real de aparición (evita colisiones cuando un código se repite en el PDF). */
  orden: number;
  capituloCodigo: string | null;
  capituloTitulo: string | null;
  codigo: string;
  titulo: string;
  /** Subtítulo del documento que la agrupa. */
  grupo?: string | null;
  paginaInicio: number;
  paginaFin: number;
  usoVision: boolean;
  materiales: string[];
  normas: string[];
  requiereIto: boolean;
  entregables: string[];
  cita: string | null;
}

export interface AlertaAuditoriaEett {
  id: string;
  severidad: 'alta' | 'media' | 'baja';
  tipo: 'contradiccion' | 'duplicado' | 'numeracion' | 'requisito' | 'ambiguedad';
  codigo: string | null;
  pagina: number;
  titulo: string;
  descripcion: string;
  cita: string | null;
}

export interface AnalisisEett {
  sha256: string;
  cacheado: boolean;
  paginasTotales: number;
  paginasEscaneadas: number;
  paginasVisuales: number;
  capitulos: number;
  resumen: ResumenEjecutivoEett;
  partidas: PartidaEett[];
  alertas: AlertaAuditoriaEett[];
  /** Títulos y secciones administrativas: se ven, pero no son partidas. */
  secciones?: Array<{ codigo: string; titulo: string; pagina: number }>;
  /** Partidas que la IA no alcanzó a leer: solo se conoce su título. */
  sinLeer?: string[];
}
