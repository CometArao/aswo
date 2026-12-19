export const sinTildes = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\d),(?=\d)/g, '$1.');

/**
 * Convierte lo que escribe la persona en una consulta de Postgres: deben estar
 * todas las palabras, completas o su comienzo. "planchas osb" encuentra "Plancha OSB".
 */
export function consulta(texto: string): string | null {
  const palabras = sinTildes(texto).match(/[a-z0-9]+(?:\.[0-9]+)*/g) ?? [];
  if (!palabras.length) return null;
  return palabras.map((p) => `'${/^[a-z]{4,}s$/.test(p) ? p.replace(/e?s$/, '') : p}':*`).join(' & ');
}
