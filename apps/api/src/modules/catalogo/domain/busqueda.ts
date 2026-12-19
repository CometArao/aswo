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

/**
 * Una consulta de Postgres por palabra. Los números se buscan exactos; el resto, por su
 * comienzo y sin el plural: "planchas" encuentra "Plancha".
 */
export function consultas(texto: string): string[] {
  const todas = [...new Set(palabras(texto))];
  return todas.map((p) => {
    if (/^\d/.test(p)) return `'${p}'`;
    return `'${/^[a-z]{4,}s$/.test(p) ? p.replace(/e?s$/, '') : p}':*`;
  });
}
