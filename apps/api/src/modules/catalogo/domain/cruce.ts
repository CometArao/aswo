import type { CruceCatalogo, Producto } from '@aswo/contracts';
import { consultas, huellaNombre, palabras } from './busqueda.ts';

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

/** Cómo viene envasado: «Sacos cemento 25 kg» es cemento, no un saco. */
const EMPAQUE = /^(sacos?|bolsas?|cajas?|rollos?|tarros?|baldes?|galon(es)?|paquetes?|packs?|kits?|unidad(es)?|und|un|tiras?|barras?)\b\.?\s*(de\s+)?/i;

/** El nombre sin el envase del comienzo. Si no queda nada, el nombre tal cual. */
export const sinEmpaque = (nombre: string) => nombre.trim().replace(EMPAQUE, '').trim() || nombre.trim();

/**
 * Parte de lo que define al material pedido (sin medidas) que tiene que estar en el producto.
 * «Fuente de sirena» pide fuente y sirena: una «Fuente 28 L» solo tiene la mitad, es otra cosa.
 */
const MINIMO_SUGERENCIA = 0.6;

/** Unidades y relleno: no son características del producto. */
const UNIDADES = new Set(['mts', 'mt', 'mtr', 'mtrs', 'metro', 'metros', 'uni', 'unid', 'unidad', 'unidades', 'und', 'kgs', 'kilo', 'kilos', 'cms', 'mms', 'pulg', 'aprox', 'tipo', 'con', 'sin', 'para']);
/** Raíz sin género ni número: «galvanizado» y «galvanizada» son lo mismo. */
const raiz = (p: string) => (p.length > 5 ? p.replace(/(as|os|es|a|o|s)$/, '') : p);
const caracteristicas = (texto: string) => new Set([...descripcion(texto)].filter((p) => !UNIDADES.has(p)));

/** Medidas de un texto, como «1.80», «60», «25». */
const medidas = (texto: string) => new Set(palabras(texto).filter((p) => /^\d/.test(p)));

/**
 * El producto es lo pedido o algo de verdad parecido: comparte al menos el 60 % de lo que
 * define al material, y si se pidieron dos o más características, al menos dos.
 */
export function esParecido(nombre: string, producto: Producto): boolean {
  // Las mismas consultas del catálogo: entienden sinónimos («inodoro» es «WC») y plurales.
  const pedidas = consultas(sinEmpaque(nombre))
    .map((c) => [...c.matchAll(/'([^']+)'/g)].map((m) => m[1]!))
    .filter((ps) => ps.length && !/^\d/.test(ps[0]!) && !ps.every((x) => x.length < 3 || UNIDADES.has(x)));
  if (!pedidas.length) return true;
  const suyas = palabras(`${producto.nombre} ${producto.marca ?? ''}`);
  const n = pedidas.filter((ps) => ps.some((b) => suyas.some((w) => w.startsWith(b) || raiz(w) === raiz(b)))).length;
  return n / pedidas.length >= MINIMO_SUGERENCIA && n >= Math.min(2, pedidas.length);
}

/**
 * El producto más parecido a lo pedido entre productos reales con foto: tiene que ser el mismo
 * material (la primera palabra) y compartir lo que lo define (ver esParecido). Las medidas ordenan.
 */
export function elegirSugerencia(
  nombre: string,
  candidatos: Producto[],
): { producto: Producto; exacto: boolean; coincide: string[]; falta: string[] } | null {
  const exacto = elegirExacto(nombre, candidatos.filter((p) => p.imagen));
  nombre = sinEmpaque(nombre);
  const pedidas = [...caracteristicas(nombre)];
  const numeros = [...medidas(nombre)];
  const material = [...nombre.split(/\s+/)].map((p) => [...descripcion(p)][0]).find(Boolean);
  if (!material && !exacto) return null;
  const evaluados = candidatos
    .filter((p) => p.imagen && /^https?:\/\//i.test(p.imagen))
    .map((producto) => {
      const texto = `${producto.nombre} ${producto.marca ?? ''}`;
      const suyas = caracteristicas(texto);
      const raices = [...suyas].map(raiz);
      const susMedidas = medidas(texto);
      const coincide = [
        ...pedidas.filter((p) => raices.some((r) => r.startsWith(raiz(p)) || raiz(p).startsWith(r))),
        ...numeros.filter((n) => susMedidas.has(n)),
      ];
      const total = pedidas.length + numeros.length;
      return {
        producto,
        coincide,
        falta: [...pedidas, ...numeros].filter((p) => !coincide.includes(p)),
        tieneMaterial: coincide.includes(material ?? ''),
        parecido: esParecido(nombre, producto),
        parte: coincide.length / Math.max(1, total),
        sobran: suyas.size - coincide.length,
      };
    })
    .filter((c) => c.tieneMaterial && c.parecido)
    .sort((a, b) => b.parte - a.parte || a.sobran - b.sobran || preferido(a.producto, b.producto));
  if (exacto?.producto) {
    const e = evaluados.find((c) => c.producto.id === exacto.producto.id);
    return { producto: exacto.producto, exacto: true, coincide: e?.coincide ?? pedidas, falta: [] };
  }
  const [mejor] = evaluados;
  return mejor ? { producto: mejor.producto, exacto: false, coincide: mejor.coincide, falta: mejor.falta } : null;
}

/** El que comparte más palabras con la fila y agrega menos. */
export function elegirParecido(nombre: string, candidatos: Producto[]): CruceCatalogo {
  const pedidas = descripcion(nombre);
  // La primera es el material: si no calza igual es porque la consulta usó un sinónimo.
  const material = [...nombre.split(/\s+/)].map((p) => [...descripcion(p)][0]).find(Boolean);
  // Un parecido se propone solo si tiene foto: la persona tiene que poder ver qué es.
  const [mejor] = candidatos
    .filter((p) => p.imagen)
    .map((producto) => {
      const suyas = descripcion(`${producto.nombre} ${producto.marca ?? ''}`);
      const comunes = [...pedidas].filter((p) => p === material || suyas.has(p)).length;
      return { producto, parte: comunes / Math.max(1, pedidas.size), sobran: suyas.size - comunes };
    })
    .filter((c) => c.parte >= MINIMO_COMUN)
    .sort((a, b) => b.parte - a.parte || a.sobran - b.sobran || preferido(a.producto, b.producto));
  return mejor ? { producto: mejor.producto, exacto: false } : null;
}
