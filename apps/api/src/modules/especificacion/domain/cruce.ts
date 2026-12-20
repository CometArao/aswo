import { baseDe, type Recinto } from '@aswo/core';
import type { CrucePlano, Dato, Ficha, PartidaPlano } from '@aswo/contracts';
import { medirEdificio } from './edificio.ts';

/** Cómo se llama en una especificación lo que se mide en cada partida del plano. */
const NOMBRES: Record<string, { es: RegExp; no?: RegExp }> = {
  'P-01': { es: /hormig[oó]n.*\bmuros?\b|\bmuros?\b.*hormig[oó]n/i, no: /contenci[oó]n|fundaci|moldaje|enfierradura/i },
  'P-02': { es: /hormig[oó]n.*\blosas?\b|\blosas?\b.*hormig[oó]n/i, no: /moldaje|enfierradura/i },
  'P-03': { es: /enfierradura|\bacero\b.*\b(a630|refuerzo)/i, no: /contenci[oó]n|fundaci/i },
  'P-04': { es: /moldaje.*\bmuros?\b/i, no: /contenci[oó]n|fundaci/i },
  'P-05': { es: /tabique|tabiquer[ií]a/i, no: /madera/i },
  'P-06': { es: /porcelanato/i, no: /\bmuros?\b/i },
  'P-07': { es: /cer[aá]mic[ao]s?.*\bmuros?\b|\bmuros?\b.*cer[aá]mic/i },
  'P-08': { es: /(pintura|esmalte|l[aá]tex).*(interior|muros?\b)/i, no: /exterior|fachada/i },
};

const misma = (u: string | null) =>
  (u ?? '').toLowerCase().replace(/²/g, '2').replace(/³/g, '3').replace(/[.\s]/g, '').replace(/^mts?(?=\d)/, 'm');

/** Diferencia que se considera la misma medida. */
const TOLERANCIA = 0.05;

export function comparar(d: Dato, cantidad: number, unidad: string): Pick<CrucePlano, 'enFicha' | 'estado'> {
  if (d.estado === 'falta') return { enFicha: null, estado: 'falta' };
  if (d.estado === 'conflicto') return { enFicha: 'valores distintos', estado: 'revisar' };
  const valor = typeof d.valor === 'number' ? d.valor.toLocaleString('es-CL') : d.valor;
  const enFicha = d.unidad ? `${valor} ${d.unidad}` : valor;
  if (typeof d.valor !== 'number' || misma(d.unidad) !== misma(unidad)) return { enFicha, estado: 'revisar' };
  return { enFicha, estado: Math.abs(d.valor - cantidad) <= cantidad * TOLERANCIA ? 'calza' : 'difiere' };
}

/**
 * Une por el nombre las partidas de la especificación con las que mide el plano. Si hay más de una
 * candidata no adivina: la cantidad del plano es del total y no se sabe cómo repartirla.
 */
export function cruzar(ficha: Ficha, medidas: PartidaPlano[]): CrucePlano[] {
  return medidas.flatMap(({ codigo: plano, cantidad, unidad }) => {
    const regla = NOMBRES[plano];
    if (!regla || cantidad === null) return [];
    const candidatas = ficha.partidas.filter((p) => regla.es.test(p.nombre) && !regla.no?.test(p.nombre));
    if (candidatas.length !== 1) return [];
    const { codigo: partida, nombre, datos } = candidatas[0]!;
    return [{ partida, nombre, plano, cantidad, unidad, ...comparar(datos.cantidad, cantidad, unidad) }];
  });
}

const GENERICAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'para', 'con', 'area', 'zona', 'recinto']);
/** «CAMARINES», «Camarín»; «FUNCIONARIOS», «FUNCIONARIAS»: la misma raíz. SSHH es baño. */
const raices = (t: string) =>
  new Set(
    t
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/\bss\.?\s*hh\b\.?|\bservicios? higienicos?\b|\bwc\b/g, 'bano')
      .split(/[^a-z0-9]+/)
      .filter((p) => p && !GENERICAS.has(p))
      .map((p) => p.replace(/(as|os|es|s|a|o)$/, '')),
  );

/** A qué capítulo pertenece cada recinto. Si dos calzan igual de bien, no se adivina. */
function capituloDe(recinto: string, capitulos: Array<[string, Set<string>]>): string | null {
  const r = raices(recinto);
  const notas = capitulos
    .map(([codigo, c]) => {
      const comunes = [...c].filter((x) => r.has(x)).length;
      return { codigo, comunes, sobran: c.size - comunes };
    })
    .filter((n) => n.comunes)
    .sort((a, b) => b.comunes - a.comunes || a.sobran - b.sobran);
  const [uno, dos] = notas;
  return !uno || (dos && dos.comunes === uno.comunes && dos.sobran === uno.sobran) ? null : uno.codigo;
}

const titulosDe = (capitulos: Record<string, string>) =>
  Object.entries(capitulos).map(([c, t]): [string, Set<string>] => [c, raices(t)]);

/** El itemizado va por recinto (baños, camarines) si la mayoría tiene su capítulo. Si no, va por trabajo. */
export function calzaPorRecinto(recintos: Recinto[], capitulos: Record<string, string>): boolean {
  const titulos = titulosDe(capitulos);
  return recintos.filter((r) => capituloDe(r.nombre, titulos)).length * 2 >= recintos.length;
}

/** Une las superficies de toda la planta con las partidas de un itemizado por trabajos. */
export function cruzarEdificio(
  ficha: Ficha,
  recintos: Recinto[],
  unidades: Map<string, string | null>,
  textos: Map<string, string>,
  alto: number | null,
): { cruces: CrucePlano[]; esperanAltura: string[] } {
  const { medidas, esperanAltura } = medirEdificio(ficha, recintos, unidades, textos, alto);
  const cruces = medidas.map(
    ({ partida: p, cantidad, unidad, cuenta }): CrucePlano => ({
      partida: p.codigo,
      nombre: p.nombre,
      plano: cuenta,
      cantidad,
      unidad,
      ...comparar(p.datos.cantidad, cantidad, unidad),
    }),
  );
  return { cruces, esperanAltura };
}

/** Trabajos que cubren toda la planta del recinto. Una reparación puede ser de un sector. */
const DE_PLANTA = /\b(pisos?|pavimentos?|radier|baldosas?|cielos?)\b/i;
const NO_PLANTA = /\bmuros?\b|guardapolvo|\breparaci|lavamano|artefacto/i;

/** Une la superficie de los recintos con las partidas de piso y cielo de su capítulo. */
export function cruzarRecintos(
  ficha: Ficha,
  recintos: Recinto[],
  capitulos: Record<string, string>,
  unidades: Map<string, string | null>,
): CrucePlano[] {
  const titulos = titulosDe(capitulos);
  const porCapitulo = new Map<string, Recinto[]>();
  for (const r of recintos) {
    const c = capituloDe(r.nombre, titulos);
    if (c) porCapitulo.set(c, [...(porCapitulo.get(c) ?? []), r]);
  }
  return ficha.partidas.flatMap((p) => {
    const suyos = porCapitulo.get(p.codigo.split('.')[0]!);
    const nombre = p.nombre.replace(/\s*\([^)]*\)$/, '');
    if (!suyos || !DE_PLANTA.test(nombre) || NO_PLANTA.test(nombre)) return [];
    const unidad = unidades.get(p.codigo);
    if (unidad && baseDe(unidad) !== 'm2') return [];
    const cantidad = Math.round(suyos.reduce((s, r) => s + r.area, 0) * 100) / 100;
    const plano = suyos.map((r) => `${r.nombre} ${r.area.toLocaleString('es-CL')} m²`).join(' + ');
    return [{ partida: p.codigo, nombre: p.nombre, plano, cantidad, unidad: 'm²', ...comparar(p.datos.cantidad, cantidad, 'm²') }];
  });
}
