import { z } from 'zod';
import { CLAVES_OBRA, CLAVES_PARTIDA, type Valor } from './ficha.ts';

/** Lo que la IA debe entregar en cada turno de conversación. */
export const RespuestaIA = z.object({
  tipo: z.enum(['respuesta', 'pregunta', 'propuesta', 'fuera_de_tema']),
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
});
export type RespuestaIA = z.infer<typeof RespuestaIA>;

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
}

export const MensajePersona = z.object({ mensaje: z.string().trim().min(1).max(2000) });

export const Decision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('aceptar') }),
  z.object({ decision: z.literal('rechazar') }),
  z.object({ decision: z.literal('pedir_cambios'), comentario: z.string().trim().min(1).max(1000) }),
]);
export type Decision = z.infer<typeof Decision>;
