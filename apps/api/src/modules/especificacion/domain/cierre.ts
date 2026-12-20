import { baseDe } from '@aswo/core';
import type { CrucePlano, Ficha, ParametroPlano } from '@aswo/contracts';
import { comparar } from './cruce.ts';

/**
 * Cierre perimetral con un plano en PDF: el PDF no trae geometría que se pueda medir, pero el
 * largo del cierre, el alto de la malla y el dado de cada poste vienen escritos en la
 * especificación o en el plano. Con eso el código calcula postes, malla y hormigón; la IA no
 * interviene en las cantidades y la persona decide si las usa.
 */

/** «442,9» → 442.9; «2.08» → 2.08; «1.234,5» → 1234.5. */
const num = (t: string) => Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.'));
const fmt = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const redondear = (n: number) => Math.round(n * 100) / 100;

export const CLAVES_CIERRE = ['largo_cierre', 'alto_malla', 'ancho_pano', 'lado_dado', 'alto_dado', 'emplantillado'] as const;
type Clave = (typeof CLAVES_CIERRE)[number];

const NOMBRES: Record<Clave, string> = {
  largo_cierre: 'Largo del cierre',
  alto_malla: 'Alto de la malla',
  ancho_pano: 'Ancho de cada paño (distancia entre postes)',
  lado_dado: 'Lado del dado de cada poste',
  alto_dado: 'Alto del dado',
  emplantillado: 'Espesor del emplantillado',
};

/** Supuestos de un cierre de malla tipo: se muestran como tales y la persona los corrige. */
const SUPUESTOS: Partial<Record<Clave, number>> = { ancho_pano: 2.5, emplantillado: 0.05 };

type Hallazgo = { valor: number; fuente: string } | null;

function buscar(texto: string, re: RegExp, fuente: string, escala = 1): Hallazgo {
  const m = re.exec(texto);
  if (!m?.[1]) return null;
  const valor = num(m[1]) * escala;
  return Number.isFinite(valor) && valor > 0 ? { valor: redondear(valor * 1000) / 1000, fuente } : null;
}

/** Partidas que son del portón: van aparte porque su medida está en el detalle, no en el largo. */
function delPorton(ficha: Ficha) {
  const grupos = new Set(
    ficha.partidas.filter((p) => /port[oó]n/i.test(p.nombre)).map((p) => p.codigo.split('.').slice(0, -1).join('.')),
  );
  return (codigo: string, nombre: string) =>
    /port[oó]n|100\s*x\s*100/i.test(nombre) || grupos.has(codigo.split('.').slice(0, -1).join('.'));
}

/** Medida escrita en el nombre de la malla: «Malla electrosoldada 2,5x2,08m». */
const MEDIDA_MALLA = /(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*m\b/i;

export interface CalculoCierre {
  parametros: ParametroPlano[];
  cruces: CrucePlano[];
  avisos: string[];
}

export function calcularCierre(
  ficha: Ficha,
  unidades: Map<string, string | null>,
  documento: string,
  plano: string,
  cambios: Record<string, number>,
): CalculoCierre {
  const porton = delPorton(ficha);
  const malla = ficha.partidas.find((p) => /malla/i.test(p.nombre) && !porton(p.codigo, p.nombre));
  const medidaMalla = malla ? MEDIDA_MALLA.exec(malla.nombre) : null;
  const dado = /dados?\s+de\s+hormig[oó]n\s+de\s+(\d+(?:[.,]\d+)?)\s*x\s*\d+(?:[.,]\d+)?\s*cm\s+y\s+altura\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*cm/i.exec(
    documento,
  );

  const hallados: Record<Clave, Hallazgo> = {
    largo_cierre:
      buscar(plano, /(\d[\d.]*(?:,\d+)?)\s*(?:ml|m\.l\.|metros lineales)\b/i, 'Escrito en el plano') ??
      buscar(
        documento,
        /(\d[\d.]*(?:,\d+)?)\s*(?:metros lineales|ml|m\.l\.)\s*(?:de\s+)?(?:cierre|cierro|cerco|malla)/i,
        'Escrito en la especificación',
      ),
    alto_malla:
      buscar(plano, /\bH\s*=\s*(\d+(?:[.,]\d+)?)/i, 'Escrito en el plano (H=)') ??
      (medidaMalla ? { valor: num(medidaMalla[2]!), fuente: `Nombre de la partida ${malla!.codigo}` } : null) ??
      buscar(documento, /(\d+(?:[.,]\d+)?)\s*metros de altura/i, 'Escrito en la especificación'),
    ancho_pano: medidaMalla ? { valor: num(medidaMalla[1]!), fuente: `Ancho de la malla, partida ${malla!.codigo}` } : null,
    lado_dado: dado ? { valor: num(dado[1]!) / 100, fuente: 'Escrito en la especificación' } : null,
    alto_dado: dado ? { valor: num(dado[2]!) / 100, fuente: 'Escrito en la especificación' } : null,
    emplantillado: buscar(
      documento,
      /emplantillado[\s\S]{0,400}?espesor\s+m[ií]nimo\s+de\s+(\d+(?:[.,]\d+)?)\s*cm/i,
      'Escrito en la especificación',
      0.01,
    ),
  };

  const parametros: ParametroPlano[] = CLAVES_CIERRE.map((clave) => {
    const h = hallados[clave];
    const cambio = cambios[clave];
    const supuesto = SUPUESTOS[clave];
    const valor = cambio ?? h?.valor ?? supuesto ?? null;
    return {
      clave,
      nombre: NOMBRES[clave],
      unidad: 'm',
      valor,
      medido: h?.valor ?? null,
      fuente: h?.fuente ?? null,
      origen: cambio !== undefined ? 'persona' : h ? 'plano' : supuesto !== undefined ? 'supuesto' : 'falta',
    };
  });
  const v = Object.fromEntries(parametros.map((p) => [p.clave, p.valor])) as Record<Clave, number | null>;

  const avisos = ['El plano está en PDF: no trae líneas que se puedan medir, así que calculo con las medidas escritas.'];
  const L = v.largo_cierre;
  if (!L) return { parametros, cruces: [], avisos: [...avisos, 'Escribe el largo del cierre para calcular postes, malla y hormigón.'] };

  const postes = Math.ceil(L / (v.ancho_pano ?? 2.5)) + 1;
  const base = v.lado_dado ? v.lado_dado ** 2 : null;
  const cuentaDado = (alto: number) => `${postes} postes × ${fmt(v.lado_dado!)} × ${fmt(v.lado_dado!)} × ${fmt(alto)} m`;
  const reglas: Array<{ es: RegExp; no?: RegExp; base: 'ml' | 'm2' | 'm3' | 'un'; unidad: string; calc: () => [number, string] | null }> = [
    { es: /replanteo|trazado/i, base: 'ml', unidad: 'm', calc: () => [L, `Largo del cierre ${fmt(L)} m`] },
    {
      es: /excavaci/i,
      base: 'm3',
      unidad: 'm³',
      calc: () => (base && v.alto_dado ? [postes * base * (v.alto_dado + (v.emplantillado ?? 0)), cuentaDado(v.alto_dado + (v.emplantillado ?? 0))] : null),
    },
    {
      es: /sello\s+de\s+fundaci|mejoramiento.*sello/i,
      base: 'm2',
      unidad: 'm²',
      calc: () => (base ? [postes * base, `${postes} postes × ${fmt(v.lado_dado!)} × ${fmt(v.lado_dado!)} m`] : null),
    },
    {
      es: /emplantillado/i,
      base: 'm3',
      unidad: 'm³',
      calc: () => (base && v.emplantillado ? [postes * base * v.emplantillado, cuentaDado(v.emplantillado)] : null),
    },
    {
      es: /cimiento|\bdados?\b|hormig[oó]n\s+g-?2\d/i,
      base: 'm3',
      unidad: 'm³',
      calc: () => (base && v.alto_dado ? [postes * base * v.alto_dado, cuentaDado(v.alto_dado)] : null),
    },
    { es: /\bpostes?\b/i, no: /tapa|esp[aá]rrago|fijaci|perfil/i, base: 'un', unidad: 'un', calc: () => [postes, `${fmt(L)} m ÷ ${fmt(v.ancho_pano ?? 2.5)} m por paño + 1`] },
    { es: /esp[aá]rrago/i, base: 'un', unidad: 'un', calc: () => [postes, `Uno por poste: ${postes}`] },
    { es: /\btapas?\b/i, base: 'un', unidad: 'un', calc: () => [postes, `Una por poste: ${postes}`] },
    {
      es: /\bmalla/i,
      base: 'm2',
      unidad: 'm²',
      calc: () => (v.alto_malla ? [L * v.alto_malla, `${fmt(L)} m × ${fmt(v.alto_malla)} m de alto`] : null),
    },
  ];

  const usadas = new Set<string>();
  const cruces = reglas.flatMap((r): CrucePlano[] => {
    const candidatas = ficha.partidas.filter((p) => {
      if (usadas.has(p.codigo) || !r.es.test(p.nombre) || r.no?.test(p.nombre) || porton(p.codigo, p.nombre)) return false;
      const d = p.datos.cantidad;
      const unidad = unidades.get(p.codigo) ?? ('unidad' in d ? d.unidad : null);
      return !unidad || baseDe(unidad) === r.base;
    });
    // Si hay más de una no adivina cómo repartir.
    if (candidatas.length !== 1) return [];
    const calculo = r.calc();
    if (!calculo) return [];
    const p = candidatas[0]!;
    usadas.add(p.codigo);
    const cantidad = redondear(calculo[0]);
    return [{ partida: p.codigo, nombre: p.nombre, plano: calculo[1], cantidad, unidad: r.unidad, ...comparar(p.datos.cantidad, cantidad, r.unidad) }];
  });

  return {
    parametros,
    cruces,
    avisos: [
      ...avisos,
      `Con ${fmt(L)} m y paños de ${fmt(v.ancho_pano ?? 2.5)} m salen ${postes} postes. El portón, las fijaciones y la instalación de faenas los completas tú.`,
    ],
  };
}
