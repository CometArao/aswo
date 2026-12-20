import { createHash } from 'node:crypto';
import { baseDe, consumoDe, type ConsumoDeReferencia } from '@aswo/core';
import type { Dato, Ficha, LineaLista, MaterialEspecificado, VistaMaterialesEspecificacion } from '@aswo/contracts';

/** Trabajos que no compran materiales, aunque el documento los nombre. */
const SIN_COMPRA = /^(retiro|demolici[oó]n|despeje|aseo|limpieza|trazado|replanteo|instalaci[oó]n de faena)\b/i;

const num = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const simple = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\bo (similar|equivalente)( tecnico)?\b|\b(tipo|marca|de|color)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Cada producto viene separado por «;». */
const productos = (d: Dato): string[] =>
  'valor' in d
    ? String(d.valor)
        .split(/[;\n]/)
        .map((t) => t.trim().replace(/\.$/, ''))
        .filter((t) => t.length > 1)
    : [];

interface Suma {
  nombre: string;
  consumo: ConsumoDeReferencia;
  total: number;
  partidas: string[];
  pasos: string[];
}

/**
 * Junta los materiales de todas las partidas con su cantidad. Las cantidades y marcas salen de la
 * ficha; los rendimientos, de valores habituales que se muestran. Lo que no se puede calcular queda
 * dicho, nunca inventado. Las partidas que ya cubicó una persona no se repiten.
 */
export function materialesDeFicha(ficha: Ficha, yaCubicadas: Set<string>): Omit<VistaMaterialesEspecificacion, 'enLista'> {
  const sumas = new Map<string, Suma>();
  const pendientes: VistaMaterialesEspecificacion['pendientes'] = [];
  const porRevisar: VistaMaterialesEspecificacion['porRevisar'] = [];
  for (const p of ficha.partidas) {
    const { cantidad: c, materiales, accesorios, ejecucion } = p.datos;
    const principales = productos(materiales);
    if (!principales.length || SIN_COMPRA.test(p.nombre) || yaCubicadas.has(p.codigo)) continue;
    // Los ítems de la licitación pasan a la lista tal como los pide.
    if ('origen' in c && c.origen.tipo === 'licitacion') continue;
    const falta = (motivo: 'cantidad' | 'unidad' | 'diseno') => pendientes.push({ partida: p.codigo, nombre: p.nombre, motivo });
    if (p.tipo === 'por_disenar') {
      falta('diseno');
      continue;
    }
    if (!('valor' in c) || typeof c.valor !== 'number' || c.valor <= 0) {
      falta('cantidad');
      continue;
    }
    const base = baseDe(c.unidad);
    if (!base) {
      falta('unidad');
      continue;
    }
    const como = 'valor' in ejecucion ? String(ejecucion.valor) : '';
    const vistos = new Set<string>();
    for (const [i, nombre] of [...principales, ...productos(accesorios)].entries()) {
      const texto = simple(nombre);
      if (vistos.has(texto)) continue;
      vistos.add(texto);
      const consumo = consumoDe(nombre, base, i < principales.length, como);
      if (!consumo) {
        porRevisar.push({ partida: p.codigo, material: nombre });
        continue;
      }
      const { rendimiento, capas, perdidas, unidad, envase, contenidoEnvase } = consumo;
      const clave = `esp-${createHash('sha256').update(`${texto}|${envase}|${contenidoEnvase}`).digest('hex').slice(0, 16)}`;
      const s = sumas.get(clave) ?? { nombre, consumo, total: 0, partidas: [], pasos: [] };
      const total = c.valor * rendimiento * capas * (1 + perdidas);
      s.total += total;
      s.partidas.push(p.codigo);
      s.pasos.push(
        `${p.codigo}: ${num(c.valor)} ${c.unidad}` +
          (rendimiento === 1 ? '' : ` × ${num(rendimiento)} ${unidad}/${c.unidad}`) +
          (capas > 1 ? ` × ${capas} manos` : '') +
          (perdidas ? ` + ${num(perdidas * 100)} %` : '') +
          (rendimiento === 1 && !perdidas && capas === 1 ? '' : ` = ${num(total)} ${unidad}`),
      );
      sumas.set(clave, s);
    }
  }
  const lista = [...sumas].map(([clave, { nombre, consumo, total, partidas, pasos }]): MaterialEspecificado => {
    const { envase, contenidoEnvase, unidad, supuesto } = consumo;
    const detalle = contenidoEnvase === 1 ? '' : ` (${envase} de ${num(contenidoEnvase)} ${unidad})`;
    return {
      clave,
      nombre: `${nombre.slice(0, 200 - detalle.length)}${detalle}`,
      unidad: envase,
      cantidad: Math.ceil(total / contenidoEnvase - 1e-9),
      partidas,
      desarrollo: pasos.join('; '),
      supuesto,
    };
  });
  return { materiales: lista, pendientes, porRevisar };
}

export function lineasDeFicha({ materiales }: Pick<VistaMaterialesEspecificacion, 'materiales'>): LineaLista[] {
  return materiales.map((m) => ({
    clave: m.clave,
    nombre: m.nombre,
    unidad: m.unidad.slice(0, 20),
    cantidad: m.cantidad,
    nota: `Especificación, ${m.desarrollo}`.slice(0, 900) + (m.supuesto ? '. Rendimiento de referencia: confirmar con la ficha técnica.' : ''),
    referencia: null,
  }));
}

export function vistaMateriales(ficha: Ficha, yaCubicadas: Set<string>, lista: LineaLista[]): VistaMaterialesEspecificacion {
  const v = materialesDeFicha(ficha, yaCubicadas);
  const enLista = v.materiales.filter((m) => lista.some((l) => l.clave === m.clave && l.cantidad === m.cantidad)).length;
  return { ...v, enLista };
}
