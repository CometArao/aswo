import { z } from 'zod';

/** Láminas DXF por obra. */
export const MAX_PLANOS = 12;

export type TipoLamina = 'planta' | 'estructura' | 'corte' | 'sanitaria' | 'electrica' | 'otra';

/** Dato que sale de los planos, de la persona o de un supuesto del presupuesto tipo. */
export interface ParametroPlano {
  clave: string;
  nombre: string;
  unidad: string;
  valor: number | null;
  /** Medido en el plano, aunque la persona lo haya cambiado. */
  medido: number | null;
  /** Plano y capa de donde sale. */
  fuente: string | null;
  origen: 'plano' | 'persona' | 'supuesto' | 'falta';
}

export interface MaterialPlano {
  nombre: string;
  unidad: string;
  neto: number;
  conMargen: number;
  envases: number | null;
  envase: string | null;
  pedir: number;
  unidadPedido: string;
}

export interface PartidaPlano {
  codigo: string;
  nombre: string;
  unidad: string;
  criterio: string;
  desarrollo: string;
  cantidad: number | null;
  faltan: string[];
  materiales: MaterialPlano[];
}

/** La misma obra vista en la especificación y en el plano. */
export interface CrucePlano {
  /** Código de la partida en la especificación. */
  partida: string;
  nombre: string;
  /** Partida medida en el plano, o los recintos que la forman. */
  plano: string;
  cantidad: number;
  unidad: string;
  /** Lo que ya dice la ficha; null = no dice cuánto. */
  enFicha: string | null;
  /** falta: el plano la completa. calza y difiere: hay una cantidad en la misma unidad. revisar: no se pueden comparar. */
  estado: 'falta' | 'calza' | 'difiere' | 'revisar';
}

export interface VistaPlanos {
  laminas: Array<{ nombre: string; tipo: TipoLamina }>;
  parametros: ParametroPlano[];
  avisos: string[];
  partidas: PartidaPlano[];
  /** Materiales de todas las partidas, juntos y con el margen. */
  materiales: MaterialPlano[];
  margen: number;
  /** Partidas de la especificación que este plano también mide. */
  cruces: CrucePlano[];
  /** Cuántos de esos materiales ya están en la lista con la cantidad de hoy. */
  enLista: number;
  /** Superficies escritas en el plano. Con ellas no se miden muros ni losas. */
  recintos?: Array<{ nombre: string; area: number; plano: string; perimetro?: number }>;
  /** Planos en PDF: no se miden; se calcula con las medidas escritas (por ahora, cierres perimetrales). */
  pdf?: boolean;
}

export const CambioParametroPlano = z.object({
  clave: z.string().regex(/^[a-z_]{2,20}$/),
  /** null vuelve a lo medido en el plano. */
  valor: z.number('Escribe un número.').positive('Debe ser mayor que cero.').max(1_000_000).nullable(),
});
export type CambioParametroPlano = z.infer<typeof CambioParametroPlano>;
