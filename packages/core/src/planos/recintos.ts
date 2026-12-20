import { area, dentro, distancia, largo, type Entidad, type Punto } from './dxf.ts';

/** Recinto con su superficie escrita en el plano, como «BAÑO ALUMNAS 45,1 m2». */
export interface Recinto {
  nombre: string;
  area: number;
  plano: string;
  /** Del contorno dibujado que calza con la superficie escrita. Sin él no se puede medir guardapolvos ni muros. */
  perimetro?: number;
}

export interface LecturaRecintos {
  recintos: Recinto[];
  /** Superficie total que declara el plano, si los recintos la explican: entonces están todos. */
  edificada?: number;
}

const ROTULO = /^(.*\p{L}.*?)[\s:=]+(\d{1,5}(?:[.,]\d{1,2})?)\s*m(?:2|²)$/iu;
const TOTAL = /\b(superficie|sup\.?)\s+(total|edificada|construida)/i;
/** Superficies que no son un recinto. */
const NO_RECINTO = /\b(superficie|sup|lote|terreno|predio|total)\b/i;
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface Rotulo extends Recinto {
  en: Punto | null;
}

const clave = (r: Recinto) => `${simple(r.nombre)}:${r.area}`;

/** Rótulos del mismo dibujo: están a menos de dos recintos de distancia entre sí. */
function porDibujo(rotulos: Rotulo[]): Rotulo[][] {
  const libres = new Set(rotulos.filter((r) => r.en));
  const grupos: Rotulo[][] = [];
  for (const inicial of libres) {
    libres.delete(inicial);
    const grupo = [inicial];
    for (const r of grupo) {
      for (const o of libres) {
        if (r.plano !== o.plano || distancia(r.en!, o.en!) > 2 * Math.sqrt(Math.max(r.area, o.area))) continue;
        libres.delete(o);
        grupo.push(o);
      }
    }
    grupos.push(grupo);
  }
  return grupos;
}

/** El contorno cerrado que tiene dentro el rótulo y mide lo mismo que dice. */
function perimetroDe(r: Rotulo, contornos: Entidad[]): number | undefined {
  const calza = contornos
    .filter((c) => dentro(r.en!, c.puntos))
    .map((c) => ({ c, error: Math.abs(area(c) - r.area) / r.area }))
    .filter((x) => x.error <= 0.03)
    .sort((a, b) => a.error - b.error)[0];
  return calza && Math.round(largo(calza.c) * 100) / 100;
}

/**
 * Los recintos con su superficie. Si un dibujo explica la superficie total que declara el plano, se
 * usan todos los suyos, también dos baños iguales. Si no, como el mismo recinto se rotula en varias
 * láminas, se cuenta una vez por nombre y superficie.
 */
export function leerRecintos(laminas: Array<{ nombre: string; entidades: Entidad[] }>): LecturaRecintos {
  const rotulos: Rotulo[] = [];
  const totales: number[] = [];
  for (const l of laminas) {
    for (const e of l.entidades) {
      if (!e.texto) continue;
      const m = ROTULO.exec(e.texto.replace(/\s+/g, ' ').trim());
      if (!m) continue;
      const nombre = m[1]!.trim();
      const superficie = Number(m[2]!.replace(',', '.'));
      if (!(superficie > 0) || nombre.length > 60) continue;
      if (TOTAL.test(nombre)) totales.push(superficie);
      else rotulos.push({ nombre, area: superficie, plano: l.nombre, en: e.puntos[0] ?? null });
    }
  }
  const suma = (g: Rotulo[]) => g.reduce((s, r) => s + r.area, 0);
  for (const edificada of totales.sort((a, b) => b - a)) {
    // Los muros ocupan el resto: entre 2 % y 25 % de lo edificado.
    const [dibujo] = porDibujo(rotulos.filter((r) => !NO_RECINTO.test(r.nombre)))
      .filter((g) => g.length > 2 && suma(g) <= edificada && suma(g) >= edificada * 0.75)
      .sort((a, b) => suma(b) - suma(a));
    if (!dibujo) continue;
    const contornos = laminas
      .find((l) => l.nombre === dibujo[0]!.plano)!
      .entidades.filter((e) => e.tipo === 'LWPOLYLINE' && e.cerrada && e.puntos.length > 2);
    return {
      edificada,
      recintos: dibujo.map(({ en: _en, ...r }, i) => {
        const perimetro = perimetroDe(dibujo[i]!, contornos);
        return perimetro ? { ...r, perimetro } : r;
      }),
    };
  }
  const unicos = new Map<string, Recinto>();
  for (const { en: _en, ...r } of rotulos) if (!unicos.has(clave(r))) unicos.set(clave(r), r);
  return { recintos: [...unicos.values()] };
}
