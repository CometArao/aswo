import { unzipSync, strFromU8 } from 'fflate';

/** Una hoja de cálculo como filas de celdas: texto, número o null si está vacía. */
export interface Hoja {
  nombre: string;
  filas: Array<Array<string | number | null>>;
}

const MAX_FILAS = 5000;
const MAX_COLUMNAS = 40;
/** Tope de lo descomprimido: un Excel chico puede esconder un XML enorme. */
const MAX_DESCOMPRIMIDO = 60 * 1024 * 1024;

const entidades = (t: string) =>
  t
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

/** Texto de un nodo <si> o <is>: junta todos sus <t>, que pueden venir en varios tramos con formato. */
const textoDe = (xml: string) => entidades([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

/** «AB12» → 27 (columna, desde 0). */
function columna(ref: string): number {
  let n = 0;
  for (const c of ref.replace(/\d+$/, '')) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Lee un .xlsx sin librerías de hojas de cálculo: es un ZIP con XML. Usa los valores
 * guardados de las fórmulas (los que Excel calculó la última vez), no las recalcula.
 */
export function leerXlsx(bytes: Uint8Array): Hoja[] {
  let zip: Record<string, Uint8Array>;
  let total = 0;
  try {
    zip = unzipSync(bytes, {
      filter: (f) => {
        const sirve = /^xl\/(workbook\.xml|sharedStrings\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)$/.test(f.name);
        if (sirve) total += f.originalSize;
        if (total > MAX_DESCOMPRIMIDO) throw new RangeError('grande');
        return sirve;
      },
    });
  } catch (e) {
    if (e instanceof RangeError) throw new Error('El Excel es demasiado grande. Deja solo la hoja del itemizado.');
    throw new Error('El archivo no es un Excel (.xlsx) válido. Si es .xls, guárdalo como .xlsx.');
  }
  const leer = (n: string) => (zip[n] ? strFromU8(zip[n]!) : null);
  const libro = leer('xl/workbook.xml');
  if (!libro) throw new Error('El archivo no es un Excel (.xlsx) válido.');

  const compartidos = [...(leer('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]!));
  const rutas = new Map(
    [...(leer('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[0])?.[1],
      /Target="([^"]+)"/.exec(m[0])?.[1]?.replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );

  return [...libro.matchAll(/<sheet\b[^>]*>/g)].flatMap(({ 0: etiqueta }) => {
    const nombre = entidades(/name="([^"]*)"/.exec(etiqueta)?.[1] ?? '');
    const xml = leer(rutas.get(/r:id="([^"]+)"/.exec(etiqueta)?.[1]) ?? '');
    if (!xml) return [];
    const filas: Hoja['filas'] = [];
    for (const fila of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      const n = Number(/\br="(\d+)"/.exec(fila[1]!)?.[1] ?? filas.length + 1) - 1;
      if (n >= MAX_FILAS) break;
      const celdas: Array<string | number | null> = [];
      for (const c of fila[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1]!;
        const col = columna(/\br="([A-Z]+\d+)"/.exec(attrs)?.[1] ?? 'A1');
        if (col >= MAX_COLUMNAS) continue;
        const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
        const cuerpo = c[2] ?? '';
        const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
        let valor: string | number | null = null;
        if (tipo === 's') valor = v === undefined ? null : (compartidos[Number(v)] ?? null);
        else if (tipo === 'inlineStr') valor = textoDe(cuerpo);
        else if (tipo === 'str' || tipo === 'e') valor = v === undefined ? null : entidades(v);
        else if (tipo === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
        else if (v !== undefined && v !== '') valor = Number(v);
        if (typeof valor === 'string') valor = valor.trim() || null;
        if (typeof valor === 'number' && !Number.isFinite(valor)) valor = null;
        while (celdas.length < col) celdas.push(null);
        celdas[col] = valor;
      }
      filas[n] = celdas;
    }
    return [{ nombre, filas: Array.from(filas, (f) => f ?? []) }];
  });
}
