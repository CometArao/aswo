import type { CrucePlano, Dato, Ficha, PartidaPlano } from '@aswo/contracts';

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

function comparar(d: Dato, cantidad: number, unidad: string): Pick<CrucePlano, 'enFicha' | 'estado'> {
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
