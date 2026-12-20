/** Lector mínimo de DXF (texto ASCII): solo lo que hace falta para medir plantas. */

export interface Punto {
  x: number;
  y: number;
}

export interface Entidad {
  tipo: string;
  capa: string;
  /** LINE: inicio y fin. LWPOLYLINE: vértices. TEXT/CIRCLE: punto de inserción o centro. */
  puntos: Punto[];
  cerrada: boolean;
  texto: string;
  radio: number | null;
}

/** Entidades con geometría que se miden. HATCH y DIMENSION traen puntos que no son del dibujo. */
const CON_PUNTOS = new Set(['LINE', 'LWPOLYLINE', 'VERTEX', 'TEXT', 'MTEXT', 'CIRCLE', 'ARC']);

/** Quita los códigos de formato de MTEXT (\P, {\f…;}, \A1;). */
const textoPlano = (t: string) =>
  t
    .replace(/\\P/g, ' ')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/\\[A-Za-z][^;\\]*;/g, '')
    .replace(/[{}]/g, '')
    .trim();

export function leerDxf(texto: string): Entidad[] {
  // Línea por línea: un DWG de 10 MB convertido trae millones, y juntarlas todas agota la memoria.
  let pos = 0;
  const linea = () => {
    const fin = texto.indexOf('\n', pos);
    const l = texto.slice(pos, fin < 0 ? texto.length : fin).trim();
    pos = fin < 0 ? texto.length + 1 : fin + 1;
    return l;
  };
  const entidades: Entidad[] = [];
  let enEntidades = false;
  let actual: Entidad | null = null;
  let x: number | null = null;
  /** Polilínea «pesada» (POLYLINE + VERTEX…SEQEND), como la escriben los DWG convertidos. */
  let pesada: Entidad | null = null;
  const cerrar = () => {
    const e = actual as Entidad | null;
    actual = null;
    if (!e) return;
    if (e.tipo === 'VERTEX') {
      if (pesada) pesada.puntos.push(...e.puntos);
      return;
    }
    if (e.tipo === 'SEQEND') {
      pesada = null;
      return;
    }
    e.texto = textoPlano(e.texto);
    if (e.tipo === 'POLYLINE') {
      // Se mide como una LWPOLYLINE; sus vértices llegan en las entidades siguientes.
      e.tipo = 'LWPOLYLINE';
      pesada = e;
    }
    entidades.push(e);
  };
  while (pos < texto.length) {
    const codigo = linea();
    const valor = linea();
    if (!enEntidades) {
      if (codigo === '2' && valor === 'ENTITIES') enEntidades = true;
      continue;
    }
    if (codigo === '0') {
      cerrar();
      if (valor === 'ENDSEC') break;
      actual = { tipo: valor, capa: '', puntos: [], cerrada: false, texto: '', radio: null };
      x = null;
      continue;
    }
    const e = actual as Entidad | null;
    if (!e) continue;
    const mide = CON_PUNTOS.has(e.tipo);
    switch (codigo) {
      case '8':
        e.capa = valor;
        break;
      case '10':
      case '11':
        if (mide && (codigo === '10' || e.tipo === 'LINE')) x = Number(valor);
        break;
      case '20':
      case '21':
        if (mide && x !== null && (codigo === '20' || e.tipo === 'LINE')) {
          e.puntos.push({ x, y: Number(valor) });
          x = null;
        }
        break;
      case '1':
      case '3':
        if (e.tipo === 'TEXT' || e.tipo === 'MTEXT') e.texto += valor;
        break;
      case '70':
        if (e.tipo === 'LWPOLYLINE' || e.tipo === 'POLYLINE') e.cerrada = (Number(valor) & 1) === 1;
        break;
      case '40':
        if (e.tipo === 'CIRCLE') e.radio = Number(valor);
        break;
    }
  }
  cerrar();
  return entidades;
}

export const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

/** Vértices con el primero repetido al final si la polilínea está cerrada. */
const recorrido = (e: Entidad) => (e.cerrada && e.puntos.length ? [...e.puntos, e.puntos[0]!] : e.puntos);

export function largo(e: Entidad): number {
  const pts = recorrido(e);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += distancia(pts[i - 1]!, pts[i]!);
  return total;
}

/** Área de una polilínea cerrada (fórmula del cordón). */
export function area(e: Entidad): number {
  if (!e.cerrada) return 0;
  const pts = recorrido(e);
  let doble = 0;
  for (let i = 1; i < pts.length; i++) doble += pts[i - 1]!.x * pts[i]!.y - pts[i]!.x * pts[i - 1]!.y;
  return Math.abs(doble) / 2;
}

export function dentro(p: Punto, poligono: Punto[]): boolean {
  let c = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i]!;
    const b = poligono[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export interface Caja {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function caja(entidades: Entidad[]): Caja | null {
  const pts = entidades.flatMap((e) => e.puntos);
  if (!pts.length) return null;
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}
