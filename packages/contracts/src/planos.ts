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

export interface VistaPlanos {
  laminas: Array<{ nombre: string; tipo: TipoLamina }>;
  parametros: ParametroPlano[];
  avisos: string[];
  partidas: PartidaPlano[];
  /** Materiales de todas las partidas, juntos y con el margen. */
  materiales: MaterialPlano[];
  margen: number;
  /** Cuántos de esos materiales ya están en la lista con la cantidad de hoy. */
  enLista: number;
}

export const CambioParametroPlano = z.object({
  clave: z.string().regex(/^[a-z_]{2,20}$/),
  /** null vuelve a lo medido en el plano. */
  valor: z.number('Escribe un número.').positive('Debe ser mayor que cero.').max(1_000_000).nullable(),
});
export type CambioParametroPlano = z.infer<typeof CambioParametroPlano>;
