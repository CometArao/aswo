import type { Alternativa, Asignada, Dato, Ficha, ItemPresupuesto, Partida, VistaItemizado } from '@aswo/contracts';
import { sumarPartida } from './ficha.ts';

export type ItemizadoGuardado = VistaItemizado;

type Celda = string | number | null;
export interface HojaItemizado {
  nombre: string;
  filas: Celda[][];
}

const MAX_SIN_PARTIDA = 200;
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const COL_CODIGO = /^(item|ítem|cod|codigo|n[°º]?|nro|numero)\.?$/;
const COL_DESCRIPCION = /descripci|designaci|glosa|partida|detalle/;
const COL_UNIDAD = /^(unidad|unid|un|ud|u)\.?$/;
const COL_CANTIDAD = /^(cantidad|cant|cubicacion)\.?$/;
const CODIGO = /^\d+(?:\.\d+)*\.?$/;

/** «1.250,5» o «1250.5» → 1250.5. */
function numero(v: Celda): number | null {
  if (typeof v === 'number') return v;
  if (!v) return null;
  const t = v.replace(/\s/g, '');
  const n = Number(/,\d{1,3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function columnas(fila: Celda[]) {
  const t = fila.map((c) => (typeof c === 'string' ? simple(c) : ''));
  const busca = (re: RegExp, menos: number[] = []) => t.findIndex((c, i) => c && re.test(c) && !menos.includes(i));
  const codigo = busca(COL_CODIGO);
  const cantidad = busca(COL_CANTIDAD);
  if (codigo < 0 || cantidad < 0) return null;
  const descripcion = busca(COL_DESCRIPCION, [codigo]);
  return { codigo, descripcion: descripcion < 0 ? codigo + 1 : descripcion, unidad: busca(COL_UNIDAD), cantidad };
}

function itemsDeHoja(h: HojaItemizado): ItemPresupuesto[] {
  for (let i = 0; i < Math.min(h.filas.length, 40); i++) {
    const col = columnas(h.filas[i] ?? []);
    if (!col) continue;
    return h.filas.slice(i + 1).flatMap((f, j) => {
      const codigo = String(f[col.codigo] ?? '').trim().replace(/\.$/, '');
      const leida = numero(f[col.cantidad] ?? null);
      const cantidad = leida !== null && leida > 0 ? leida : null;
      const descripcion = String(f[col.descripcion] ?? '').trim();
      const unidad = col.unidad >= 0 ? String(f[col.unidad] ?? '').trim() || null : null;
      // Sin cantidad vale si trae unidad: es una partida por completar. Sin ninguna de las dos es un título.
      if (!CODIGO.test(codigo) || descripcion.length < 2 || (cantidad === null && !unidad)) return [];
      return [{ codigo, descripcion: descripcion.slice(0, 200), unidad, cantidad, hoja: h.nombre, fila: i + j + 2 }];
    });
  }
  return [];
}

/** Títulos de capítulo: «3.0 CAMARINES», sin unidad ni cantidad. */
export function capitulosDe(hojas: HojaItemizado[]): Record<string, string> {
  const r: Record<string, string> = {};
  for (const h of hojas) {
    const i = h.filas.slice(0, 40).findIndex((f) => columnas(f ?? []));
    const col = i < 0 ? null : columnas(h.filas[i]!);
    if (!col) continue;
    for (const f of h.filas.slice(i + 1)) {
      const n = /^(\d+)(?:\.0*)?$/.exec(String(f[col.codigo] ?? '').trim())?.[1];
      const titulo = String(f[col.descripcion] ?? '').trim();
      if (n && titulo.length > 1 && !(numero(f[col.cantidad] ?? null) ?? 0)) r[n] ??= titulo.slice(0, 120);
    }
  }
  return r;
}

const conCantidad = (items: ItemPresupuesto[]) => items.filter((i) => i.cantidad !== null).length;

/**
 * Busca la hoja del itemizado: la que tiene columnas de código y cantidad. Si hay varias
 * (presupuesto y cubicaciones), prefiere la que se llama presupuesto o itemizado.
 */
export function leerItemizado(hojas: HojaItemizado[]): ItemPresupuesto[] {
  const candidatas = hojas
    .map((h) => ({ h, items: itemsDeHoja(h) }))
    .filter((c) => c.items.length)
    .sort(
      (a, b) =>
        Number(/presupuesto|itemizado/i.test(b.h.nombre)) - Number(/presupuesto|itemizado/i.test(a.h.nombre)) ||
        conCantidad(b.items) - conCantidad(a.items) ||
        b.items.length - a.items.length,
    );
  return candidatas[0]?.items ?? [];
}

const VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'en', 'con', 'para', 'por', 'sin', 'sobre', 'tipo', 'segun', 'incl', 'y', 'o', 'un', 'una']);
const palabras = (t: string) =>
  new Set(
    simple(t)
      .replace(/\(\d+\)$/, '')
      .split(/[^a-z0-9ñ]+/)
      .filter((p) => p.length >= 3 && !VACIAS.has(p))
      .map((p) => p.replace(/(es|s)$/, '')),
  );

/** Cuánto se parecen dos nombres: palabras en común sobre las del más corto, de 0 a 1. */
export function parecido(a: string, b: string): number {
  const pa = palabras(a);
  const pb = palabras(b);
  if (!pa.size || !pb.size) return 0;
  let comunes = 0;
  for (const p of pa) if (pb.has(p)) comunes++;
  return comunes / Math.min(pa.size, pb.size);
}

/** El código de la ficha sin la marca de repetido: «10.12 (2)» → «10.12». */
const codigoBase = (c: string) => c.replace(/\s*\(\d+\)$/, '').replace(/\.$/, '').trim();

const MISMO_CODIGO = 0.34;
const SOLO_NOMBRE = 0.6;

/** Une cada partida de la ficha con su línea del itemizado. Cada línea se usa una sola vez. */
export function cruzarItemizado(partidas: Partida[], items: ItemPresupuesto[]) {
  const usados = new Set<ItemPresupuesto>();
  const pares: Array<{ partida: Partida; item: ItemPresupuesto; por: Asignada['por'] }> = [];
  const nombre = (p: Partida) => p.nombre.replace(/\s*\([^)]*\)$/, '');
  const sinPar: Partida[] = [];
  for (const p of partidas) {
    const item = items.find(
      (i) => !usados.has(i) && i.codigo === codigoBase(p.codigo) && Math.max(parecido(p.nombre, i.descripcion), parecido(nombre(p), i.descripcion)) >= MISMO_CODIGO,
    );
    if (item) {
      usados.add(item);
      pares.push({ partida: p, item, por: 'codigo' });
    } else sinPar.push(p);
  }
  for (const p of sinPar) {
    const opciones = items
      .filter((i) => !usados.has(i))
      .map((i) => ({ i, s: parecido(p.nombre, i.descripcion) }))
      .filter((o) => o.s >= SOLO_NOMBRE)
      .sort((a, b) => b.s - a.s);
    // Si dos líneas se parecen igual, no se adivina.
    if (!opciones[0] || opciones[1]?.s === opciones[0].s) continue;
    usados.add(opciones[0].i);
    pares.push({ partida: p, item: opciones[0].i, por: 'nombre' });
  }
  return { pares, sinPartida: items.filter((i) => !usados.has(i)) };
}

const UNIDADES: Record<string, string> = { m2: 'm²', mt2: 'm²', m3: 'm³', mt3: 'm³', ml: 'ml', un: 'un', u: 'un', und: 'un', gl: 'gl', gastosgenerales: 'gl' };
const unidadFicha = (u: string | null) => (u ? (UNIDADES[simple(u).replace(/[.\s]/g, '')] ?? u) : null);

function alternativa(item: ItemPresupuesto & { cantidad: number }, archivo: string): Alternativa {
  return {
    valor: item.cantidad,
    unidad: unidadFicha(item.unidad),
    origen: { tipo: 'itemizado', archivo, hoja: item.hoja, fila: item.fila, cita: `${item.codigo} ${item.descripcion}` },
  };
}

/** Lo que queda en la cantidad de la partida. Lo confirmado por la persona no se toca. */
function cantidadNueva(actual: Dato, nueva: Alternativa): { dato: Dato; resultado: Asignada['resultado'] } {
  if (actual.estado === 'falta') return { dato: { estado: 'leido', ...nueva }, resultado: 'nueva' };
  if (actual.estado === 'confirmado') return { dato: actual, resultado: 'se_mantiene' };
  const previas = actual.estado === 'conflicto' ? actual.alternativas : [actual];
  const sinItemizado = previas.filter((a) => a.origen.tipo !== 'itemizado');
  if (!sinItemizado.length) return { dato: { estado: 'leido', ...nueva }, resultado: 'nueva' };
  if (sinItemizado.some((a) => a.valor === nueva.valor)) return { dato: actual, resultado: 'igual' };
  return { dato: { estado: 'conflicto', alternativas: [...sinItemizado, nueva] }, resultado: 'conflicto' };
}

/**
 * Pasa las cantidades del itemizado a la ficha. Si la ficha no tiene partidas, las crea
 * desde el itemizado. Un número distinto al del documento queda como conflicto para que
 * la persona elija.
 */
export function aplicarItemizado(
  ficha: Ficha,
  items: ItemPresupuesto[],
  archivo: string,
  fecha: string,
  capitulos: Record<string, string> = {},
) {
  let base = ficha;
  let creadas = 0;
  if (!ficha.partidas.length) {
    for (const i of items) {
      if (base.partidas.some((p) => p.codigo === i.codigo)) continue;
      base = sumarPartida(base, i.codigo, i.descripcion);
      creadas++;
    }
  }
  const { pares, sinPartida } = cruzarItemizado(base.partidas, items);
  const asignadas: Asignada[] = [];
  const porCodigo = new Map(pares.map((x) => [x.partida.codigo, x]));
  const partidas = base.partidas.map((p) => {
    const par = porCodigo.get(p.codigo);
    if (!par) return p;
    const { cantidad } = par.item;
    const item = { ...par.item, unidad: unidadFicha(par.item.unidad) };
    if (cantidad === null) {
      asignadas.push({ partida: p.codigo, item, por: par.por, resultado: 'sin_cantidad' });
      return p;
    }
    const { dato, resultado } = cantidadNueva(p.datos.cantidad, alternativa({ ...par.item, cantidad }, archivo));
    asignadas.push({ partida: p.codigo, item, por: par.por, resultado });
    return { ...p, datos: { ...p.datos, cantidad: dato } };
  });
  const guardado: ItemizadoGuardado = {
    archivo,
    fecha,
    items: items.length,
    asignadas,
    sinPartida: sinPartida.slice(0, MAX_SIN_PARTIDA),
    creadas,
    capitulos,
  };
  return { ficha: { ...base, partidas }, itemizado: guardado };
}

/**
 * La especificación se terminó de leer después del itemizado: manda su lista de partidas. Las que
 * creó el itemizado y nadie completó salen, y sus cantidades se vuelven a poner.
 */
export function reaplicarItemizado(anterior: Ficha, g: ItemizadoGuardado) {
  const suyas = g.creadas ? new Set(g.asignadas.map((a) => a.partida)) : new Set<string>();
  const deLaPersona = (d: Dato) => d.estado === 'confirmado';
  const previa = { ...anterior, partidas: anterior.partidas.filter((p) => !suyas.has(p.codigo) || Object.values(p.datos).some(deLaPersona)) };
  const items = [...g.asignadas.map((a) => a.item), ...g.sinPartida];
  return {
    previa,
    en: (ficha: Ficha) => aplicarItemizado(ficha, items, g.archivo, g.fecha, g.capitulos),
  };
}
