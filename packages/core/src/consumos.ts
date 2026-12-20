import type { Consumo } from './cubicacion.ts';

/** Consumo de un material según cómo se mide su partida. */
export interface ConsumoDeReferencia extends Consumo {
  /** El rendimiento es el habitual del producto, no lo dice el documento: hay que confirmarlo con su ficha técnica. */
  supuesto: boolean;
}

export type Base = 'm2' | 'ml' | 'm3' | 'un';

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** «m²», «mt2» y «m2» son lo mismo. null = global, mes u otra unidad que no dice cuánto material lleva. */
export function baseDe(unidad: string | null): Base | null {
  const u = simple(unidad ?? '').replace('²', '2').replace('³', '3').replace(/[.\s]/g, '');
  if (/^(m|mt|mts)2$/.test(u)) return 'm2';
  if (/^(m|mt|mts)3$/.test(u)) return 'm3';
  if (/^(ml|m|mt|mts|metros?)$/.test(u)) return 'ml';
  return /^(un|u|ud|und|uni|unid|unidad|unidades|c\/u)$/.test(u) ? 'un' : null;
}

const A_METROS: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1 };
/** «2.000» son dos mil; «0,3» y «2.44» llevan decimales. */
const numero = (t: string) => Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(',', '.'));

/** Medidas como «244 x 122 x 0,3 cm», en metros y de mayor a menor. */
function medidas(texto: string): number[] {
  const n = '(\\d+(?:[.,]\\d+)*)';
  const m = new RegExp(`${n}\\s*[x×]\\s*${n}(?:\\s*[x×]\\s*${n})?\\s*(mm|cm|m)\\b`, 'i').exec(texto);
  if (!m) return [];
  const f = A_METROS[m[4]!.toLowerCase()]!;
  return [m[1], m[2], m[3]].flatMap((v) => (v ? [numero(v) * f] : [])).sort((a, b) => b - a);
}

const EN_PALABRAS: Record<string, number> = { una: 1, dos: 2, tres: 3, cuatro: 4 };
/** «mínimo dos (2) capas» → 2. */
export function manosDe(texto: string): number | null {
  const m = /\b(\d|una|dos|tres|cuatro)\s*(?:\(\d\)\s*)?(?:capas?|manos?)\b/i.exec(texto);
  return m ? (EN_PALABRAS[m[1]!.toLowerCase()] ?? Number(m[1])) : null;
}

const por = (
  unidad: string,
  rendimiento: number,
  perdidas: number,
  envase = unidad,
  contenidoEnvase = 1,
  supuesto = true,
): ConsumoDeReferencia => ({ unidad, rendimiento, capas: 1, perdidas, envase, contenidoEnvase, supuesto });

const LITROS_GALON = 3.785;
const MANOS = 2;

type Regla = [RegExp, (texto: string, base: Base, ejecucion: string) => ConsumoDeReferencia | null];

/** En orden: «adhesivo cerámico» es un adhesivo, no una cerámica. */
const REGLAS: Regla[] = [
  [/\bfrag[uü]e/, (_, b) => (b === 'm2' ? por('kg', 0.3, 0.1, 'bolsa', 1) : null)],
  [/silicona/, (_, b) => (b === 'm2' ? por('tubo', 0.15, 0) : null)],
  [/guardapolvo|cornisa|junquillo|moldura/, (t, b) => {
    const largo = medidas(t)[0] ?? 0;
    if (b !== 'ml' || /adhesivo/.test(t)) return b === 'ml' ? por('tubo', 0.125, 0) : null;
    return largo >= 1 ? por('m', 1, 0.1, 'tira', largo) : por('m', 1, 0.1);
  }],
  [/ladrillo/, (t, b) => {
    const [largo = 0, , alto = 0] = medidas(t);
    // Con juntas de 1,5 cm. Sin las medidas no se sabe cuántos entran por metro.
    return b === 'm2' && alto >= 0.04 ? por('un', Math.round(100 / ((largo + 0.015) * (alto + 0.015))) / 100, 0.05) : null;
  }],
  [/polietileno|\blana\b|aislante|aislapol|poliestireno expandido|fibrocemento|policarbonato|yeso.?carton|volcanita/, (t, b) => {
    const [alto = 0, ancho = 0] = medidas(t);
    if (b !== 'm2') return null;
    return alto * ancho >= 0.5 ? por('m²', 1, 0.1, 'plancha', Math.round(alto * ancho * 100) / 100) : por('m²', 1, 0.1);
  }],
  [/papel|vinilic/, (_, b) => (b === 'm2' ? por('m²', 1, 0.1) : null)],
  [/adhesivo.*(montaje|panel)|montaje.*adhesivo/, (_, b) => (b === 'm2' ? por('tubo', 0.35, 0) : b === 'ml' ? por('tubo', 0.125, 0) : null)],
  [/adhesivo|bekron/, (_, b) => (b === 'm2' ? por('kg', 5, 0.1, 'saco', 25) : null)],
  [/pintura|esmalte|latex|anticorrosiv|oleo\b|barniz/, (t, b, ejecucion) =>
    b === 'm2' ? { ...por('L', 0.1, 0.1, 'galón', LITROS_GALON), capas: manosDe(t) ?? manosDe(ejecucion) ?? MANOS } : null],
  [/panel|plancha|placa|espejo/, (t, b) => {
    const [alto = 0, ancho = 0] = medidas(t);
    if (b !== 'm2') return null;
    return alto * ancho >= 0.5 ? por('m²', 1, 0.1, 'plancha', Math.round(alto * ancho * 100) / 100) : por('m²', 1, 0.1);
  }],
  [/ceramic|porcelanato|gres|baldosa|revestimiento|pavimento|piso|malla|membrana|lamina|vidrio/, (_, b) =>
    b === 'm2' ? por('m²', 1, 0.1) : null],
  [/tubo|tuberia|caneria|perfil|cable|conductor|conduit|costanera|canal|cenefa|baranda|pasamanos?/, (_, b) => (b === 'ml' ? por('m', 1, 0.05) : null)],
  [/hormigon|arena|ripio|grava|gravilla|estabilizado|relleno/, (_, b) => (b === 'm3' ? por('m³', 1, 0.05) : null)],
];

/**
 * Cuánto se compra de un material por cada unidad de su partida. null = no se puede saber con
 * lo que dice el documento, y no se inventa: lo completa la persona.
 */
export function consumoDe(material: string, base: Base, principal: boolean, ejecucion = ''): ConsumoDeReferencia | null {
  const texto = simple(material);
  // En una partida por unidad, el material principal va uno por cada una.
  if (base === 'un') return principal ? por('un', 1, 0, 'un', 1, false) : null;
  for (const [patron, consumo] of REGLAS) if (patron.test(texto)) return consumo(texto, base, simple(ejecucion));
  return null;
}
