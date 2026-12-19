import type { CruceCatalogo, Producto } from '@aswo/contracts';
import { consultas, huellaNombre } from './busqueda.ts';

/** Con menos palabras en común que esto, ya es otro producto. */
const MINIMO_COMUN = 0.6;

const esNumero = (c: string) => /^'\d/.test(c);

/** Todo lo que dice la fila. */
export const consultaCompleta = (nombre: string) => consultas(nombre).join(' & ');

/** El mismo material con las mismas medidas, aunque falten otras palabras. null = no hay qué soltar. */
export function consultaParecida(nombre: string): string | null {
  const todas = consultas(nombre);
  const material = todas.find((c) => !esNumero(c));
  const resto = todas.filter((c) => c !== material && !esNumero(c));
  if (!material || !resto.length) return null;
  return [material, ...todas.filter(esNumero), `(${resto.join(' | ')})`].join(' & ');
}

const preferido = (a: Producto, b: Producto) =>
  Number(!a.imagen) - Number(!b.imagen) || Number(a.precio === null) - Number(b.precio === null) || (a.precio ?? 0) - (b.precio ?? 0);

/** El que se llama igual. Si hay varios, uno con foto, con precio y el más barato. */
export function elegirExacto(nombre: string, candidatos: Producto[]): CruceCatalogo {
  const huella = huellaNombre(nombre);
  const iguales = candidatos.filter((p) => [p.nombre, `${p.nombre} ${p.marca ?? ''}`].some((n) => huellaNombre(n) === huella));
  const [producto] = iguales.sort(preferido);
  return producto ? { producto, exacto: true } : null;
}

/** Lo que describe al material, en singular: las medidas ya las exige la consulta. */
const descripcion = (texto: string) =>
  new Set(
    huellaNombre(texto)
      .split(' ')
      .filter((p) => /^[a-z]{3}/.test(p))
      .map((p) => (/^[a-z]{4,}s$/.test(p) ? p.replace(/e?s$/, '') : p)),
  );

/** El que comparte más palabras con la fila y agrega menos. */
export function elegirParecido(nombre: string, candidatos: Producto[]): CruceCatalogo {
  const pedidas = descripcion(nombre);
  // La primera es el material: si no calza igual es porque la consulta usó un sinónimo.
  const material = [...nombre.split(/\s+/)].map((p) => [...descripcion(p)][0]).find(Boolean);
  const [mejor] = candidatos
    .map((producto) => {
      const suyas = descripcion(`${producto.nombre} ${producto.marca ?? ''}`);
      const comunes = [...pedidas].filter((p) => p === material || suyas.has(p)).length;
      return { producto, parte: comunes / Math.max(1, pedidas.size), sobran: suyas.size - comunes };
    })
    .filter((c) => c.parte >= MINIMO_COMUN)
    .sort((a, b) => b.parte - a.parte || a.sobran - b.sobran || preferido(a.producto, b.producto));
  return mejor ? { producto: mejor.producto, exacto: false } : null;
}
