/**
 * Palabras de un texto, sin tildes ni mayúsculas. El catálogo y lo que escribe la persona
 * pasan por aquí: así "11,1mm" y "11.1 mm", o "1,22x2,44" y "1.22 x 2.44", son lo mismo.
 */
export const palabras = (texto: string): string[] =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1.')
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1 ')
    .match(/\d+(?:\.\d+)*|[a-z][a-z0-9]*/g) ?? [];

const COMUNES = new Set(['de', 'para']);

/** Las palabras de un nombre sin importar el orden: dos iguales son el mismo producto. */
export const huellaNombre = (nombre: string) =>
  [...new Set(palabras(nombre))].filter((p) => !COMUNES.has(p)).sort().join(' ');

const unaDe = (...opciones: string[]) => `(${opciones.map((o) => `'${o}':*`).join(' | ')})`;

/**
 * Una consulta de Postgres por palabra, primero la del material. Los números se buscan
 * exactos; el resto, por su comienzo y sin el plural: "planchas" encuentra "Plancha".
 * Algunas palabras se cambian por las que usan las tiendas.
 */
export function consultas(texto: string): string[] {
  const todas = [...new Set(palabras(texto))].filter((p) => !COMUNES.has(p));
  // "Piso cerámico" es una cerámica para piso, no un piso ni un limpiador.
  const superficie = todas.find((p) => /^(piso|muro)s?$/.test(p));
  if (superficie && todas.length === 2 && todas.some((p) => /^ceramic[ao]s?$/.test(p))) {
    return [unaDe('ceramic'), unaDe(superficie.replace(/s$/, ''))];
  }
  return todas.map((p, i) => {
    // Como primera palabra es el artefacto; después, algo para usarlo: "pastilla inodoro".
    if (i === 0 && /^(inodoro|excusado|escusado)s?$/.test(p)) return unaDe('wc', 'sanitario');
    if (todas.length > 1 && /^(plancha|tablero)s?$/.test(p)) return unaDe('plancha', 'tablero');
    if (/^\d/.test(p)) return `'${p}'`;
    return `'${/^[a-z]{4,}s$/.test(p) ? p.replace(/e?s$/, '') : p}':*`;
  });
}
