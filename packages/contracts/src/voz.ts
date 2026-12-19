import { z } from 'zod';

/** Lo que el agente lee en voz alta: su mensaje, que ya viene limitado a 1200 letras. */
export const TextoParaVoz = z.object({ texto: z.string().trim().min(1).max(1200) });
export type TextoParaVoz = z.infer<typeof TextoParaVoz>;
