import { z } from 'zod';

/** Tope de ASWO por solicitud. */
export const MAX_MATERIALES = 300;

/** Material elegido por una persona, del catálogo o escrito a mano. */
export const MaterialElegido = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre del material.').max(200),
  unidad: z.string().trim().min(1, 'Falta la unidad de un material.').max(20, 'La unidad tiene máximo 20 letras.'),
  cantidad: z.number('Revisa las cantidades.').positive('Las cantidades deben ser mayores que cero.').max(1_000_000),
  nota: z.string().trim().max(1000),
});

/** Línea de la lista de una obra. Guardar dos veces la misma clave la reemplaza. */
export const LineaLista = MaterialElegido.extend({
  clave: z.string().regex(/^[\w-]{1,40}$/),
  /** Precio publicado por la tienda, con IVA. Solo de referencia. */
  referencia: z.number().nonnegative().nullable(),
});
export type LineaLista = z.infer<typeof LineaLista>;
