import type { HojaItemizado } from './itemizado.ts';

/** Un trozo de texto del PDF con su posición en la página (y crece hacia arriba). */
export interface TextoPdf {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Celda {
  texto: string;
  x0: number;
  x1: number;
}

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const ES_CODIGO = /^(item|cod|codigo|n[°º]?|nro|numero)\.?$/;
const ES_CANTIDAD = /^(cantidad|cant|cubicacion)\.?$/;
const CODIGO = /^\d+(?:\.\d+)*\.?$/;
const UNIDADES =
  'm2|m3|m²|m³|ml|mt|mts|m|un|und|unid|u|gl|glb|global|kg|lt|lts|c\\/u|cu|jgo|juego|pza|ton|hr|hrs|dia|día|mes|est|sg|pto|punto';
/** «3.1.2 Excavación de fundaciones m3 27,19»: lo que queda cuando el PDF no trae encabezado de columnas. */
const LINEA = new RegExp(`^(\\d+(?:\\.\\d+)*)\\.?\\s+(.+?)\\s+(${UNIDADES})\\.?(?:\\s+([\\d.,]+))?(?:\\s|$)`, 'i');

/** Agrupa los trozos en renglones (misma altura) y junta los que están pegados en una sola celda. */
function renglones(textos: TextoPdf[]): Array<Celda[] & { y: number; h: number }> {
  const sirven = textos.filter((t) => t.str.trim());
  sirven.sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas: TextoPdf[][] = [];
  for (const t of sirven) {
    const ultima = lineas.at(-1);
    const tolerancia = Math.max(2, (t.h || 8) * 0.45);
    if (ultima && Math.abs(ultima[0]!.y - t.y) <= tolerancia) ultima.push(t);
    else lineas.push([t]);
  }
  return lineas.map((l) => {
    l.sort((a, b) => a.x - b.x);
    const celdas: Celda[] = [];
    for (const t of l) {
      const previa = celdas.at(-1);
      const espacio = Math.max(3, (t.h || 8) * 0.6);
      if (previa && t.x - previa.x1 <= espacio) {
        previa.texto += (t.x - previa.x1 > 0.5 && !previa.texto.endsWith(' ') ? ' ' : '') + t.str;
        previa.x1 = Math.max(previa.x1, t.x + t.w);
      } else celdas.push({ texto: t.str, x0: t.x, x1: t.x + t.w });
    }
    for (const c of celdas) c.texto = c.texto.replace(/\s+/g, ' ').trim();
    return Object.assign(
      celdas.filter((c) => c.texto),
      { y: l[0]!.y, h: Math.max(...l.map((t) => t.h || 8)) },
    );
  });
}

/** Las filas de totales al pie no son parte de la descripción de la última partida. */
const TOTALES = /^(valor|sub ?total|total|iva|gastos|utilidad|neto|monto|son:)/i;

const esEncabezado = (l: Celda[]) => l.some((c) => ES_CODIGO.test(simple(c.texto))) && l.some((c) => ES_CANTIDAD.test(simple(c.texto)));

/** Cada celda va a la columna del encabezado con la que más se solapa; si no toca ninguna, a la más cercana. */
function enColumnas(l: Celda[], cols: Celda[]): string[] {
  const bordes = cols.map((c, i) => ({
    desde: i === 0 ? -Infinity : (cols[i - 1]!.x1 + c.x0) / 2,
    hasta: i === cols.length - 1 ? Infinity : (c.x1 + cols[i + 1]!.x0) / 2,
  }));
  const fila = cols.map(() => '');
  for (const c of l) {
    let mejor = 0;
    let solape = -Infinity;
    bordes.forEach((b, i) => {
      const s = Math.min(c.x1, b.hasta) - Math.max(c.x0, b.desde);
      if (s > solape) [mejor, solape] = [i, s];
    });
    fila[mejor] = fila[mejor] ? `${fila[mejor]} ${c.texto}` : c.texto;
  }
  return fila;
}

/**
 * Rearma la tabla del itemizado desde un PDF con texto: las columnas salen del encabezado
 * (Ítem, Descripción, Unidad, Cantidad) y, sin encabezado, de cada renglón «código texto unidad cantidad».
 * La descripción que sigue justo en el renglón de abajo se suma a la partida de arriba.
 */
export function itemizadoDesdePdf(paginas: TextoPdf[][]): HojaItemizado[] {
  const filas: string[][] = [];
  let cols: Celda[] | null = null;
  let iCodigo = -1;
  let iDescripcion = -1;
  for (const pagina of paginas) {
    let yPrevia = Infinity;
    for (const l of renglones(pagina)) {
      const pegado = yPrevia - l.y <= l.h * 1.5;
      yPrevia = l.y;
      if (esEncabezado(l)) {
        cols = l;
        if (!filas.length) filas.push(l.map((c) => c.texto));
        iCodigo = l.findIndex((c) => ES_CODIGO.test(simple(c.texto)));
        const d = l.findIndex((c, i) => i !== iCodigo && /descripci|designaci|glosa|partida|detalle/.test(simple(c.texto)));
        iDescripcion = d < 0 ? iCodigo + 1 : d;
        continue;
      }
      if (!cols) continue;
      const fila = enColumnas(l, cols);
      const soloTexto = fila.every((v, i) => !v || i === iDescripcion);
      const previa = filas.length > 1 ? filas.at(-1)! : null;
      const texto = fila[iDescripcion] ?? '';
      if (soloTexto && texto && pegado && !TOTALES.test(texto) && previa && CODIGO.test(previa[iCodigo] ?? '')) {
        previa[iDescripcion] = `${previa[iDescripcion] ?? ''} ${texto}`.trim();
      } else filas.push(fila);
    }
  }
  if (filas.length > 1) return [{ nombre: 'Itemizado PDF', filas }];

  // Sin encabezado: cada renglón que parte con un código y nombra una unidad es una partida.
  const sueltas: string[][] = [['Ítem', 'Descripción', 'Unidad', 'Cantidad']];
  for (const pagina of paginas) {
    for (const l of renglones(pagina)) {
      const m = LINEA.exec(l.map((c) => c.texto).join(' '));
      if (m) sueltas.push([m[1]!, m[2]!, m[3]!, m[4] ?? '']);
    }
  }
  return sueltas.length > 1 ? [{ nombre: 'Itemizado PDF', filas: sueltas }] : [];
}
