import { MAX_MATERIALES, type MaterialElegido } from './lista.ts';

/** Acepta 1.250,5 y 1250.5. Devuelve null si no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/.test(limpio)) {
    return Number(limpio.replaceAll('.', '').replace(',', '.'));
  }
  return /^\d+\.\d+$/.test(limpio) ? Number(limpio) : null;
}

const NUMERO_DICHO = '(?:\\d|(?:una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\\s)';
const CORTE = new RegExp(`(?:[,;.]\\s+(?:y\\s+|adem[aá]s\\s+)?|\\s+y\\s+|\\s+m[aá]s\\s+)(?=${NUMERO_DICHO})`, 'i');
const MULETILLA = /^(?:(?:eh+|ya|mira|bueno|necesito|quiero|anota|agrega|ponme|dame|son|y)[,.\s]+)+/i;

/** Una lista dicha de corrido, con un material por línea: «necesito 20 sacos de cemento y 3 cajas de clavos». */
export const lineasDictadas = (texto: string): string =>
  texto
    .trim()
    .split(CORTE)
    .map((l) => l.trim().replace(MULETILLA, '').replace(/[.,;]+$/, ''))
    .filter(Boolean)
    .join('\n');

export interface Carga {
  materiales: MaterialElegido[];
  /** Filas que no se pudieron leer, como venían. */
  omitidas: string[];
}

/** Los caracteres de Windows-1252 desde el byte 0x80 al 0x9F. Los que faltan quedan como vienen. */
const W1252 = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ';
/** "HormigÃ³n" → "Hormigón": un CSV en UTF-8 que Excel abrió como si fuera de Windows. */
const repararTildes = (t: string) =>
  t.replace(/([ÂÃ])([\x80-\xBF\u0152-\u2122])/g, (par, primera: string, segunda: string) => {
    const i = W1252.indexOf(segunda);
    const byte = i >= 0 ? 0x80 + i : segunda.charCodeAt(0);
    return byte <= 0xbf ? String.fromCharCode(primera === 'Ã' ? byte + 0x40 : byte) : par;
  });

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const COLUMNAS = {
  nombre: /^(nombre|material(es)?|producto|descripcion|item|insumo|partida)( (de |del )?(articulo|producto|material)(es|s)?)?$/,
  cantidad: /^(cantidad|cant\.?|qty|total)$/,
  unidad: /^(unidad(es)?|un\.?|und\.?|u\.?|medida|unidad de medida|(presentacion|formato)( del? (producto|articulo|material))?)$/,
  nota: /^(nota|detalle|observacion(es)?|especificacion(es)?|marca)$/,
};
type Columna = keyof typeof COLUMNAS;

/** Unidades con que se escribe una lista a mano: "20 sacos de cemento". */
const UNIDADES =
  'un|und|unid|unidad|unidades|saco|sacos|plancha|planchas|caja|cajas|tira|tiras|rollo|rollos|bolsa|bolsas|barra|barras|tineta|tinetas|galon|galón|galones|paquete|paquetes|par|pares|pallet|pallets|kg|kilo|kilos|ton|toneladas?|m|mt|mts|metros?|ml|m2|m²|m3|m³|lt|lts|litros?|l';
const FRASE = new RegExp(`^[-•*·]?\\s*([\\d.,]+)\\s*(?:x\\s+)?(?:(${UNIDADES})\\.?\\s+)?(?:de\\s+)?(.+)$`, 'i');

/** Separa un texto pegado o un CSV en filas. Excel pega con tabulaciones. */
export function separarFilas(texto: string): string[][] {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const separador = ['\t', ';'].find((s) => lineas.some((l) => l.includes(s)));
  // La coma solo separa columnas si hay un encabezado: también es el decimal chileno.
  const conComa = !separador && lineas[0] && lineas[0].split(',').filter((c) => columnaDe(c)).length >= 2;
  const s = separador ?? (conComa ? ',' : null);
  return s ? lineas.map((l) => cortar(l, s)) : lineas.map((l) => [l.trim()]);
}

/** Respeta las comillas del CSV. */
function cortar(linea: string, separador: string): string[] {
  const celdas = [''];
  let citado = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]!;
    if (c === '"' && citado && linea[i + 1] === '"') celdas[celdas.length - 1] += linea[++i]!;
    else if (c === '"') citado = !citado;
    else if (c === separador && !citado) celdas.push('');
    else celdas[celdas.length - 1] += c;
  }
  return celdas.map((x) => x.trim());
}

const columnaDe = (celda: string): Columna | undefined =>
  (Object.keys(COLUMNAS) as Columna[]).find((c) => COLUMNAS[c].test(plano(celda)));

/** Lee las filas de una planilla, un CSV o una lista escrita. Nada se inventa: lo que no calza se informa. */
export function leerCarga(filas: string[][]): Carga {
  const utiles = filas.filter((f) => f.some((c) => c.trim())).map((f) => f.map(repararTildes));
  // El encabezado puede venir después de un título.
  const encabezado = utiles.slice(0, 10).findIndex((f) => {
    const columnas = f.map(columnaDe);
    return columnas.includes('nombre') && columnas.includes('cantidad');
  });
  const columnas = encabezado >= 0 ? utiles[encabezado]!.map(columnaDe) : null;
  const carga: Carga = { materiales: [], omitidas: [] };
  for (const fila of utiles.slice(encabezado + 1)) {
    const celda = (c: Columna) => fila[columnas?.indexOf(c) ?? -1]?.trim() ?? '';
    const m = columnas
      ? { nombre: celda('nombre'), cantidad: leerNumero(celda('cantidad')), unidad: celda('unidad'), nota: celda('nota') }
      : sinEncabezado(fila);
    if (!m || m.nombre.length < 2 || !m.cantidad || m.cantidad > 1_000_000 || carga.materiales.length >= MAX_MATERIALES) {
      carga.omitidas.push(fila.filter(Boolean).join(' · ').slice(0, 120));
      continue;
    }
    carga.materiales.push({
      nombre: m.nombre.slice(0, 200),
      cantidad: m.cantidad,
      unidad: (m.unidad || 'un').slice(0, 20),
      nota: m.nota.slice(0, 1000),
    });
  }
  return carga;
}

/** "20 sacos de cemento", o columnas sin título: el primer número es la cantidad y el texto más largo, el nombre. */
function sinEncabezado(fila: string[]) {
  if (fila.length === 1) {
    const [, cantidad, unidad, nombre] = FRASE.exec(fila[0]!) ?? [];
    return nombre ? { nombre: nombre.trim(), cantidad: leerNumero(cantidad!), unidad: unidad ?? '', nota: '' } : null;
  }
  const i = fila.findIndex((c) => leerNumero(c) !== null);
  if (i < 0) return null;
  const textos = fila.filter((c, n) => n !== i && c && leerNumero(c) === null);
  const nombre = [...textos].sort((a, b) => b.length - a.length)[0] ?? '';
  const unidad = textos.find((t) => t !== nombre && t.length <= 20) ?? '';
  return { nombre, cantidad: leerNumero(fila[i]!), unidad, nota: '' };
}
