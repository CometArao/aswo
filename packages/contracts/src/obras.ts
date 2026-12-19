import { z } from 'zod';
import type { Propuesta, Recomendado } from './agente.ts';
import type { Cubicacion } from './cubicacion.ts';
import { CLAVES_OBRA, CLAVES_PARTIDA, type Avance, type Ficha, type Nivel } from './ficha.ts';
import type { LineaLista } from './lista.ts';

export const NuevaObra = z.object({
  nombre: z.string().trim().min(3, 'Escribe el nombre de la obra.').max(120, 'Máximo 120 letras.'),
});

/** Dato que escribe una persona. Queda confirmado. */
export const DatoPersona = z.object({
  partida: z.string().nullable(),
  campo: z.enum([...CLAVES_OBRA, ...CLAVES_PARTIDA]),
  valor: z.union([z.string().trim().min(1, 'Escribe un valor.').max(2000), z.number().nonnegative()]),
  unidad: z.string().trim().max(20).nullable(),
});
export type DatoPersona = z.infer<typeof DatoPersona>;

export const NuevaPartida = z.object({
  codigo: z.string().trim().min(1, 'Escribe un código.').max(30),
  nombre: z.string().trim().min(2, 'Escribe el nombre de la partida.').max(200),
});
export type NuevaPartida = z.infer<typeof NuevaPartida>;

export const DisenoAprobado = z.object({ partida: z.string() });

export type EstadoObra = 'leyendo' | 'lista' | 'error';

export interface ResumenObra {
  id: string;
  nombre: string;
  estado: EstadoObra;
  creada: string;
  partidas: number;
  /** Materiales en la lista de la obra. */
  materiales: number;
  listaPara: Nivel | null;
  pendientes: number;
}

export interface Mensaje {
  rol: 'persona' | 'agente' | 'aviso';
  texto: string;
  citas: Array<{ pagina: number; cita: string }>;
  propuestaId: string | null;
  recomendados: Recomendado[];
}

export interface VistaObra {
  id: string;
  nombre: string;
  estado: EstadoObra;
  /** Por qué falló la lectura, si falló. */
  error: string | null;
  creada: string;
  paginas: number;
  ficha: Ficha;
  avance: Avance;
  /** Una por partida, en el mismo orden. */
  cubicaciones: Cubicacion[];
  propuestas: Propuesta[];
  mensajes: Mensaje[];
  /** Datos que la IA informó y no se pudieron comprobar. */
  descartes: string[];
  /** Materiales elegidos. No dependen de la ficha. */
  lista: LineaLista[];
}
