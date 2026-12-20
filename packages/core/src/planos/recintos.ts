import type { Entidad } from './dxf.ts';

/** Recinto con su superficie escrita en el plano, como «BAÑO ALUMNAS 45,1 m2». */
export interface Recinto {
  nombre: string;
  area: number;
  plano: string;
}

const ROTULO = /^(.*\p{L}.*?)[\s:=]+(\d{1,5}(?:[.,]\d{1,2})?)\s*m(?:2|²)$/iu;
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** El mismo recinto se rotula en varias láminas: se cuenta una vez por nombre y superficie. */
export function recintosRotulados(laminas: Array<{ nombre: string; entidades: Entidad[] }>): Recinto[] {
  const hallados = new Map<string, Recinto>();
  for (const l of laminas) {
    for (const e of l.entidades) {
      const m = ROTULO.exec(e.texto.replace(/\s+/g, ' ').trim());
      if (!m) continue;
      const nombre = m[1]!.trim();
      const area = Number(m[2]!.replace(',', '.'));
      if (!(area > 0) || nombre.length > 60) continue;
      const clave = `${simple(nombre)}:${area}`;
      if (!hallados.has(clave)) hallados.set(clave, { nombre, area, plano: l.nombre });
    }
  }
  return [...hallados.values()];
}
