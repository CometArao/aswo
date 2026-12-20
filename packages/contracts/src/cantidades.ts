import type { LineaLista } from './lista.ts';

/** Desde cuánto conviene mirar dos veces. No son límites: se puede pedir igual. */
const MUCHO: ReadonlyArray<readonly [unidad: RegExp, desde: number]> = [
  [/^(sacos?|bolsas?|planchas?|tableros?)$/, 500],
  [/^(tiras?|barras?)$/, 1_000],
  [/^(rollos?|cajas?|paquetes?)$/, 200],
  [/^(tinetas?|galon(es)?|baldes?)$/, 100],
  [/^pallets?$/, 40],
  [/^(m3|metros? cubicos?)$/, 200],
  [/^(m2|metros? cuadrados?)$/, 3_000],
  [/^(m|mts?|ml|metros?)$/, 5_000],
  [/^(kg|kilos?)$/, 10_000],
  [/^(ton|toneladas?)$/, 50],
  [/^(un|und|unid|unidad(es)?|c\/u)$/, 3_000],
];
/** Se venden enteras: media plancha suele ser un error de lectura. */
const ENTERAS = /^(sacos?|bolsas?|planchas?|tableros?|tiras?|barras?|rollos?|cajas?|tinetas?|un|und|unid|unidad(es)?|c\/u)$/;
/** Se compran por miles. */
const MENUDO = /tornill|clavo|tarugo|golilla|tuerca|perno|remache|grapa|autoperforante|ladrillo|separador|cruceta/;
const MUCHA_PLATA = 15_000_000;

const plano = (t: string) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\.$/, '');
const numero = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });

/** Por qué conviene revisar esta cantidad antes de enviarla; null = normal. Solo avisa, nunca la cambia. */
export function cantidadRara(
  l: Pick<LineaLista, 'nombre' | 'unidad' | 'cantidad'> & { referencia?: number | null | undefined },
): string | null {
  const unidad = plano(l.unidad);
  const tope = MUCHO.find(([u]) => u.test(unidad))?.[1];
  if (tope && l.cantidad > tope * (MENUDO.test(plano(l.nombre)) ? 10 : 1)) {
    return `${numero(l.cantidad)} ${l.unidad} es mucho. Revisa que no sobre un cero.`;
  }
  if (l.referencia && l.referencia * l.cantidad > MUCHA_PLATA) {
    return `Son cerca de $${numero(Math.round(l.referencia * l.cantidad))} en un solo material. Revisa la cantidad.`;
  }
  if (ENTERAS.test(unidad) && !Number.isInteger(l.cantidad)) {
    return `${numero(l.cantidad)} ${l.unidad} no es una cantidad entera. Revísala.`;
  }
  return null;
}
