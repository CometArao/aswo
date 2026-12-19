import { z } from 'zod';

/** Ferretería encontrada en fuentes públicas. Todavía no es proveedor en ASWO. */
export const FerreteriaNueva = z.object({
  /** Identificador en OpenStreetMap. */
  id: z.string().min(1),
  nombre: z.string().min(1),
  comuna: z.string(),
  direccion: z.string().nullable(),
  lat: z.number(),
  lon: z.number(),
  correo: z.string().nullable(),
  telefono: z.string().nullable(),
  web: z.httpUrl().nullable(),
});
export type FerreteriaNueva = z.infer<typeof FerreteriaNueva>;
