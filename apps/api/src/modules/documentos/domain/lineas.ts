import { numerosEscritos } from '../../especificacion/domain/citas.ts';

export interface Linea {
  pagina: number;
  texto: string;
}

/** Todas las líneas en orden. Su posición sirve de referencia: la IA la indica y el código copia la cita. */
export const lineasDe = (paginas: string[]): Linea[] =>
  paginas.flatMap((p, i) => p.split(/\r?\n/).map((texto) => ({ pagina: i + 1, texto: texto.trim() })));

const SOLO_PAGINA = /^\d{1,3}$/;

/** "214|Se consultan dos tableros", sin líneas vacías ni números de página. */
export const numerar = (lineas: Linea[], desde: number, hasta: number): string =>
  lineas
    .slice(desde, hasta + 1)
    .flatMap(({ texto }, i) => (texto && !SOLO_PAGINA.test(texto) ? [`${desde + i}|${texto}`] : []))
    .join('\n');

/**
 * Copia del documento la frase que empieza en esa línea. Si el valor es un número, la
 * frase se alarga hasta contenerlo. null = la línea no existe o no respalda el número.
 */
export function citar(lineas: Linea[], indice: number, valor: string | number): { pagina: number; cita: string } | null {
  const inicio = lineas[indice];
  if (!inicio?.texto) return null;
  const sirve = (c: string) =>
    c.length >= 5 && (typeof valor !== 'number' || numerosEscritos(c).includes(valor));
  let cita = inicio.texto;
  for (let i = indice + 1; i <= indice + 3; i++) {
    if (sirve(cita) && /[.;:]$/.test(cita)) break;
    const sigue = lineas[i];
    if (!sigue || sigue.pagina !== inicio.pagina) break;
    if (sirve(cita) && cita.length > 160) break;
    cita = `${cita} ${sigue.texto}`.trim();
  }
  return sirve(cita) ? { pagina: inicio.pagina, cita } : null;
}
