import { z } from 'zod';

/** La persona no necesita un material recomendado, o lo quiere de vuelta. */
export const Descarte = z.object({ nombre: z.string().trim().min(2).max(120), descartar: z.boolean() });
export type Descarte = z.infer<typeof Descarte>;

const VACIAS = new Set(['de', 'del', 'para', 'la', 'el', 'los', 'las', 'y']);
const palabras = (t: string) =>
  (t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((p) => !VACIAS.has(p))
    .map((p) => p.replace(/(?<=[a-z]{3})s$/, ''));

/**
 * El mismo material, aunque uno diga más: "Inodoro" e "Inodoro one piece". Manda la primera
 * palabra: "Flexible para inodoro" es otra cosa.
 */
export function mismoMaterial(a: string, b: string): boolean {
  const [x, y] = [palabras(a), palabras(b)];
  if (!x.length || x[0] !== y[0]) return false;
  const [corto, largo] = x.length < y.length ? [x, y] : [y, x];
  return corto.every((p) => largo.includes(p));
}

export const estaDescartado = (nombre: string, descartados: string[]) => descartados.some((d) => mismoMaterial(d, nombre));
