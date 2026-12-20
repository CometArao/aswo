import { baseDe, type Recinto } from '@aswo/core';
import type { Ficha, Partida } from '@aswo/contracts';

/** Cantidad que sale de las superficies de toda la planta, con la cuenta escrita. */
export interface MedidaEdificio {
  partida: Partida;
  cantidad: number;
  unidad: string;
  cuenta: string;
}

export interface EdificioMedido {
  medidas: MedidaEdificio[];
  /** Partidas que solo esperan la altura de piso a cielo. */
  esperanAltura: string[];
}

const HUMEDO = /ba[ñn]o|cocina|camar[ií]n|ducha|lavander|kitchenette|\bwc\b|\bss\.?\s*hh/i;
/** Trabajos que no cubren la planta, aunque nombren un piso o un cielo. */
const NO = /demolici|retiro|reposici|exterior|vereda|acera|rampa|reparaci|excavaci|moldaje|relleno|artefacto|lavamano/i;
const PALABRAS_VACIAS = new Set(['sala', 'salon', 'recinto', 'recintos', 'zona', 'area', 'sector']);

const num = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const red = (n: number) => Math.round(n * 100) / 100;
const raices = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 2 && !PALABRAS_VACIAS.has(p))
    .map((p) => p.replace(/(es|s)$/, ''));

/** «excepto sala de exposición principal»: el recinto que la partida deja fuera. */
function excluidos(texto: string, recintos: Recinto[]): Recinto[] {
  const frase = /\b(?:excepto|salvo|a\s+excepci[oó]n\s+de(?:l)?)\s+([^.,;:()]{4,60})/i.exec(texto)?.[1];
  if (!frase) return [];
  const pide = new Set(raices(frase));
  const notas = recintos.map((r) => ({ r, n: raices(r.nombre).filter((x) => pide.has(x)).length }));
  const mejor = Math.max(0, ...notas.map((x) => x.n));
  // «salón principal» sin otro nombre que calce también es el más grande.
  if (!mejor && !pide.has('principal')) return [];
  const candidatos = notas.filter((x) => x.n === mejor).map((x) => x.r);
  // Entre varias salas con el mismo nombre, la principal es la más grande.
  return pide.has('principal') ? [candidatos.reduce((a, b) => (b.area > a.area ? b : a))] : candidatos;
}

/** «radier de hormigón de 10 cm de espesor» → 0,1. */
function espesor(texto: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*cm\.?\s+de\s+espesor|espesor\s*(?:de|:|=)?\s*(\d+(?:[.,]\d+)?)\s*cm/i.exec(texto);
  const cm = m ? Number((m[1] ?? m[2])!.replace(',', '.')) : 0;
  return cm >= 4 && cm <= 40 ? cm / 100 : null;
}

/**
 * Cantidades de una obra cuyos capítulos son trabajos (obra gruesa, terminaciones) y no recintos:
 * cada partida de piso, cielo o encuentro se mide sobre los recintos que le tocan. Solo se usa
 * cuando los recintos explican la superficie edificada; lo demás queda para la persona.
 */
export function medirEdificio(
  ficha: Ficha,
  recintos: Recinto[],
  unidades: Map<string, string | null>,
  textos: Map<string, string>,
  alto: number | null,
): EdificioMedido {
  const medidas: MedidaEdificio[] = [];
  const esperanAltura: string[] = [];
  const humedos = recintos.filter((r) => HUMEDO.test(r.nombre));
  const texto = (p: Partida) => (textos.get(p.codigo) ?? '').replace(/\s+/g, ' ');
  const entramado = ficha.partidas.find((p) => /(entramado|estructura).*cielo/i.test(p.nombre));
  const hayPara = (es: RegExp) => ficha.partidas.some((p) => es.test(p.nombre));
  const resistente = /\brh\b|humedad/i;
  const muroCeramico = /(cer[aá]mic|porcelanato).*\bmuros?\b/i;

  const superficie = (rs: Recinto[]) => red(rs.reduce((s, r) => s + r.area, 0));
  const cuantos = (rs: Recinto[]) => {
    if (rs.length === recintos.length) return `los ${rs.length} recintos`;
    const veces = new Map<string, number>();
    for (const r of rs) veces.set(r.nombre.toLowerCase(), (veces.get(r.nombre.toLowerCase()) ?? 0) + 1);
    return `${rs.length} recintos (${[...veces].map(([n, v]) => (v > 1 ? `${n} ×${v}` : n)).join(', ')})`;
  };
  /** Sin contorno dibujado se supone cuadrado, y se dice. */
  const contorno = (rs: Recinto[], vanos: string) => {
    const sin = rs.filter((r) => !r.perimetro).length;
    return {
      metros: red(rs.reduce((s, r) => s + (r.perimetro ?? 4 * Math.sqrt(r.area)), 0)),
      nota: `sin descontar ${vanos}${sin ? `; ${sin} ${sin === 1 ? 'recinto' : 'recintos'} sin contorno, ${sin === 1 ? 'supuesto' : 'supuestos'} cuadrado${sin === 1 ? '' : 's'}` : ''}`,
    };
  };

  for (const p of ficha.partidas) {
    const nombre = p.nombre.replace(/\s*\([^)]*\)\s*\.?$/, '');
    if (NO.test(nombre)) continue;
    const t = texto(p);
    const escrita = unidades.get(p.codigo) ?? /\(([^)]{1,6})\)\s*\.?$/.exec(p.nombre)?.[1] ?? null;
    const u = baseDe(escrita);
    const anotar = (cantidad: number, unidad: string, cuenta: string) => {
      if (cantidad > 0) medidas.push({ partida: p, cantidad: red(cantidad), unidad, cuenta });
    };
    if (u === 'm3') {
      const e = /radier/i.test(nombre) ? espesor(t) : null;
      if (e) anotar(superficie(recintos) * e, 'm³', `${num(superficie(recintos))} m² de ${cuantos(recintos)} × ${num(e)} m de espesor`);
    } else if (u === 'ml') {
      const guardapolvo = /guardapolvo/i.test(nombre);
      if (!guardapolvo && !/cornisa|moldura/i.test(nombre)) continue;
      const rs = guardapolvo && hayPara(muroCeramico) ? recintos.filter((r) => !humedos.includes(r)) : recintos;
      const { metros, nota } = contorno(rs, 'puertas');
      anotar(metros, 'ml', `Perímetro de ${cuantos(rs)}, ${nota}`);
    } else if (u === 'm2') {
      const deCielo =
        /\bcielos?\b/i.test(nombre) || (/yeso|volcanita|aislaci/i.test(nombre) && /\bcielos?\b/i.test(t));
      if (deCielo) {
        // La aislación va donde va el entramado, aunque su texto no repita la excepción.
        const propios = excluidos(t, recintos);
        const fuera = propios.length || !entramado ? propios : excluidos(texto(entramado), recintos);
        let rs = recintos.filter((r) => !fuera.includes(r));
        if (/yeso|volcanita/i.test(nombre)) {
          if (resistente.test(nombre)) rs = humedos;
          else if (ficha.partidas.some((o) => o !== p && /yeso|volcanita/i.test(o.nombre) && resistente.test(o.nombre))) {
            rs = rs.filter((r) => !humedos.includes(r));
          }
        }
        anotar(superficie(rs), 'm²', `Superficie de ${cuantos(rs)}${/front[oó]n/i.test(t) ? '; suma aparte los frontones' : ''}`);
      } else if (muroCeramico.test(nombre)) {
        if (!humedos.length) continue;
        if (!alto) {
          esperanAltura.push(p.codigo);
          continue;
        }
        const { metros, nota } = contorno(humedos, 'puertas ni ventanas');
        anotar(metros * alto, 'm²', `${num(metros)} ml de ${cuantos(humedos)} × ${num(alto)} m de alto, ${nota}`);
      } else if (/\bmuros?\b/i.test(nombre)) {
        continue;
      } else if (/\b(pisos?|pavimentos?|porcelanato|baldosas?|radier)\b/i.test(nombre) || (/\bmalla\b/i.test(nombre) && /radier/i.test(t))) {
        anotar(superficie(recintos), 'm²', `Superficie de ${cuantos(recintos)}`);
      }
    }
  }
  return { medidas, esperanAltura };
}
