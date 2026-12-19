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

const INODORO = /^(inodoro|excusado|escusado|wc|sanitario)s?$/;
const ARTEFACTO = /^(lavamano|lavaplato|lavatorio|ducha|tina|cocina)s?$/;
const DE_BANO = /^(griferia|lavamano|vanitorio|ducha|tina|sifon|monomando)s?$/;

/** Deja las palabras que las tiendas usan: "taza de baño inodoro" es un inodoro y "sellante de silicona", una silicona. */
function limpiar(todas: string[]): string[] {
  const i = todas.findIndex((p) => INODORO.test(p));
  const bano = i >= 0 || todas.some((p) => DE_BANO.test(p));
  return todas.filter((p, n) => {
    if (i >= 0 && (p === 'taza' || (n > i && INODORO.test(p)))) return false;
    if (bano && p === 'bano') return false;
    return !(/^sella(nte|dor)$/.test(p) && todas.some((x) => /^siliconas?$/.test(x)));
  });
}

/**
 * Una consulta de Postgres por palabra, primero la del material. Los números se buscan
 * exactos; el resto, por su comienzo y sin el plural: "planchas" encuentra "Plancha".
 * Algunas palabras se cambian por las que usan las tiendas.
 */
export function consultas(texto: string): string[] {
  const todas = limpiar([...new Set(palabras(texto))].filter((p) => !COMUNES.has(p)));
  // "Piso cerámico" es una cerámica para piso, no un piso ni un limpiador.
  const superficie = todas.find((p) => /^(piso|muro)s?$/.test(p));
  if (superficie && todas.length === 2 && todas.some((p) => /^ceramic[ao]s?$/.test(p))) {
    return [unaDe('ceramic'), unaDe(superficie.replace(/s$/, ''))];
  }
  return todas.map((p, i) => {
    // Como primera palabra es el artefacto; después, algo para usarlo: "pastilla inodoro".
    if (i === 0 && /^(inodoro|excusado|escusado)s?$/.test(p)) return unaDe('wc', 'sanitario');
    // La cinta para las uniones del yeso cartón se vende como cinta de fibra o de juntas.
    if (i === 1 && /^cinta/.test(todas[0]!) && /^(malla|union|uniones)$/.test(p)) return unaDe('malla', 'junta', 'fibra');
    if (i > 0 && /^(inodoro|excusado|escusado)s?$/.test(p)) return unaDe('inodoro', 'wc', 'sanitario');
    // La grifería casi nunca se vende con ese nombre: es un monomando, una llave o un monoblock.
    if (i === 0 && todas.some((x) => ARTEFACTO.test(x)) && /^(griferia|llave)s?$/.test(p)) {
      return unaDe('griferia', 'monomando', 'llave', 'monobloc', 'combinacion');
    }
    if (todas.length > 1 && /^(plancha|tablero)s?$/.test(p)) return unaDe('plancha', 'tablero');
    if (/^\d/.test(p)) return `'${p}'`;
    return `'${/^[a-z]{4,}s$/.test(p) ? p.replace(/e?s$/, '') : p}':*`;
  });
}
