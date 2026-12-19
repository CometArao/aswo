import { leerCarga, separarFilas, type Carga } from '@aswo/contracts';

const MAX_PLANILLA = 5 * 1024 * 1024;
export const TIPOS_PLANILLA = '.xlsx,.csv,.txt,.tsv';

/** Lee una lista de materiales desde Excel, CSV o texto, sin salir del navegador. */
export async function leerPlanilla(archivo: File): Promise<Carga> {
  if (archivo.size > MAX_PLANILLA) throw new Error('La planilla pesa más de 5 MB.');
  const datos = await archivo.arrayBuffer();
  if (/\.xls$/i.test(archivo.name)) throw new Error('Guarda la planilla como .xlsx o CSV y súbela de nuevo.');
  if (!/\.xlsx$/i.test(archivo.name)) return leerCarga(separarFilas(texto(datos)));
  try {
    return leerCarga(await filasDeExcel(datos));
  } catch {
    throw new Error('No se pudo leer la planilla. Guárdala como CSV y súbela de nuevo.');
  }
}

/** Excel en español suele guardar los CSV en el formato antiguo de Windows. */
function texto(datos: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(datos);
  } catch {
    return new TextDecoder('windows-1252').decode(datos);
  }
}

/** Un .xlsx es un zip con XML adentro: se leen los textos y la primera hoja. */
async function filasDeExcel(datos: ArrayBuffer): Promise<string[][]> {
  const abrir = zip(datos);
  const xml = async (ruta: string) => {
    const t = await abrir(ruta);
    return t === null ? null : new DOMParser().parseFromString(t, 'application/xml');
  };
  const todos = (nodo: Document | Element, nombre: string) => [...nodo.getElementsByTagNameNS('*', nombre)];
  const textoDe = (nodo: Element) =>
    todos(nodo, 't')
      .filter((t) => t.parentElement?.localName !== 'rPh')
      .map((t) => t.textContent)
      .join('');

  const libro = (await xml('xl/workbook.xml'))!;
  const relacion = [...todos(libro, 'sheet')[0]!.attributes].find((a) => a.localName === 'id' && a.prefix)!.value;
  const destino = todos((await xml('xl/_rels/workbook.xml.rels'))!, 'Relationship')
    .find((r) => r.getAttribute('Id') === relacion)!
    .getAttribute('Target')!;
  const hoja = (await xml(destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`))!;
  const compartidos = await xml('xl/sharedStrings.xml');
  const textos = compartidos ? todos(compartidos, 'si').map(textoDe) : [];

  return todos(hoja, 'row').map((fila) => {
    const celdas: string[] = [];
    for (const c of todos(fila, 'c')) {
      const letras = c.getAttribute('r')?.replace(/\d/g, '') ?? '';
      const columna = letras ? [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : celdas.length;
      if (columna > 100) continue;
      const tipo = c.getAttribute('t');
      const valor = todos(c, 'v')[0]?.textContent ?? '';
      celdas[columna] =
        tipo === 's'
          ? (textos[Number(valor)] ?? '')
          : tipo === 'inlineStr'
            ? textoDe(c)
            : // Adentro del archivo el decimal siempre va con punto.
              !tipo || tipo === 'n'
              ? valor && String(Number(valor)).replace('.', ',')
              : valor;
    }
    return Array.from(celdas, (x) => x ?? '');
  });
}

/** Índice del zip: entrega cada archivo como texto, o null si no está. */
function zip(datos: ArrayBuffer): (ruta: string) => Promise<string | null> {
  const v = new DataView(datos);
  let fin = datos.byteLength - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('No es un zip.');
  const archivos = new Map<string, { metodo: number; largo: number; inicio: number }>();
  let p = v.getUint32(fin + 16, true);
  for (let i = v.getUint16(fin + 10, true); i > 0; i--) {
    const nombre = v.getUint16(p + 28, true);
    archivos.set(new TextDecoder().decode(new Uint8Array(datos, p + 46, nombre)), {
      metodo: v.getUint16(p + 10, true),
      largo: v.getUint32(p + 20, true),
      inicio: v.getUint32(p + 42, true),
    });
    p += 46 + nombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (ruta) => {
    const a = archivos.get(ruta);
    if (!a) return null;
    const inicio = a.inicio + 30 + v.getUint16(a.inicio + 26, true) + v.getUint16(a.inicio + 28, true);
    const contenido = new Blob([new Uint8Array(datos, inicio, a.largo)]);
    return a.metodo === 0
      ? contenido.text()
      : new Response(contenido.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}
