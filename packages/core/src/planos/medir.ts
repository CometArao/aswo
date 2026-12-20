import { area, caja, dentro, distancia, largo, leerDxf, type Caja, type Entidad, type Punto } from './dxf.ts';
import { leerRecintos, type Recinto } from './recintos.ts';

/** Lo que se mide en los planos. Todo por piso tipo, en metros. */
export type ClaveMedida =
  | 'largo'
  | 'ancho'
  | 'a_planta'
  | 'fach'
  | 'm_int'
  | 'a_muros'
  | 'e_losa'
  | 'pisos'
  | 'h_piso'
  | 'tab'
  | 'a_hum'
  | 'a_seca'
  | 'per_bano'
  | 'ventanas';

export type TipoLamina = 'planta' | 'estructura' | 'corte' | 'sanitaria' | 'electrica' | 'otra';

export interface Medida {
  clave: ClaveMedida;
  valor: number;
  /** Plano y capa de donde sale, para que la persona lo pueda revisar. */
  fuente: string;
}

export interface LecturaPlanos {
  laminas: Array<{ nombre: string; tipo: TipoLamina }>;
  medidas: Medida[];
  avisos: string[];
  /** Solo si ningún plano sigue las capas conocidas: las superficies que trae escritas. */
  recintos?: Recinto[];
  /** Superficie edificada que declara el plano, si los recintos la explican. */
  edificada?: number;
}

interface Lamina {
  nombre: string;
  entidades: Entidad[];
}

const TOL = 0.02;
const redondear = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const deCapa = (l: Lamina, capa: string) => l.entidades.filter((e) => e.capa === capa);
const tiene = (l: Lamina, capa: string) => l.entidades.some((e) => e.capa === capa);
const textos = (l: Lamina) => l.entidades.filter((e) => e.texto);
const HUMEDO = /ba[ñn]o|cocina/i;
const BANO = /ba[ñn]o/i;

function clasificar(l: Lamina): TipoLamina {
  if (tiene(l, 'E-MURO') || tiene(l, 'E-LOSA')) return 'estructura';
  if (l.entidades.some((e) => /^S-/.test(e.capa))) return 'sanitaria';
  if (l.entidades.some((e) => /^EL-/.test(e.capa))) return 'electrica';
  // Una planta también anota niveles NPT: el corte además nombra los pisos.
  if (textos(l).some((e) => /\bNPT\b/i.test(e.texto)) && textos(l).some((e) => /\bpiso\s+(\d|a\s+piso)/i.test(e.texto))) return 'corte';
  if (deCapa(l, 'A-TABIQUE').some((e) => e.tipo === 'LWPOLYLINE' && e.cerrada)) return 'planta';
  return 'otra';
}

/** Rectángulo de un muro: su largo, espesor y si corre en x. */
function muro(e: Entidad) {
  const c = caja([e])!;
  const dx = c.maxX - c.minX;
  const dy = c.maxY - c.minY;
  return { caja: c, horizontal: dx >= dy, largo: Math.max(dx, dy), espesor: Math.min(dx, dy) };
}

type Intervalo = [number, number];

function unir(intervalos: Intervalo[]): Intervalo[] {
  const orden = [...intervalos].sort((a, b) => a[0] - b[0]);
  const out: Intervalo[] = [];
  for (const [a, b] of orden) {
    const ultimo = out.at(-1);
    if (ultimo && a <= ultimo[1] + TOL) ultimo[1] = Math.max(ultimo[1], b);
    else out.push([a, b]);
  }
  return out;
}

function restar(base: Intervalo[], quitar: Intervalo[]): number {
  let total = 0;
  for (const [a, b] of base) {
    let libre = b - a;
    for (const [c, d] of unir(quitar)) libre -= Math.max(0, Math.min(b, d) - Math.max(a, c));
    total += Math.max(0, libre);
  }
  return total;
}

/**
 * Tabiques: aristas de los recintos que no caen sobre un muro de hormigón.
 * Una arista compartida por dos recintos se cuenta una vez.
 */
function medirTabiques(recintos: Entidad[], muros: ReturnType<typeof muro>[]): number {
  const lineas = new Map<string, { horizontal: boolean; fija: number; tramos: Intervalo[] }>();
  for (const r of recintos) {
    const pts = r.puntos;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const horizontal = Math.abs(a.y - b.y) < TOL;
      if (!horizontal && Math.abs(a.x - b.x) >= TOL) continue; // solo aristas ortogonales
      const fija = redondear(horizontal ? a.y : a.x);
      const tramo: Intervalo = horizontal ? [Math.min(a.x, b.x), Math.max(a.x, b.x)] : [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      const k = `${horizontal ? 'h' : 'v'}:${fija}`;
      const linea = lineas.get(k) ?? { horizontal, fija, tramos: [] };
      linea.tramos.push(tramo);
      lineas.set(k, linea);
    }
  }
  let total = 0;
  for (const { horizontal, fija, tramos } of lineas.values()) {
    const tapados = muros
      .filter((m) => m.horizontal === horizontal)
      .filter((m) =>
        horizontal
          ? fija >= m.caja.minY - TOL && fija <= m.caja.maxY + TOL
          : fija >= m.caja.minX - TOL && fija <= m.caja.maxX + TOL,
      )
      .map((m): Intervalo => (horizontal ? [m.caja.minX, m.caja.maxX] : [m.caja.minY, m.caja.maxY]));
    total += restar(unir(tramos), tapados);
  }
  return total;
}

/** Ventanas: cada vano se dibuja con varias líneas paralelas; se cuenta su ancho una vez. */
function medirVentanas(lineas: Entidad[], largoPlanta: number): number {
  const vistos = new Set<string>();
  let total = 0;
  for (const e of lineas) {
    if (e.tipo !== 'LINE' || e.puntos.length < 2) continue;
    const [a, b] = [e.puntos[0]!, e.puntos[1]!];
    const l = distancia(a, b);
    if (l > largoPlanta * 0.5) continue; // baranda o línea de fachada, no un vano
    const horizontal = Math.abs(a.y - b.y) < Math.abs(a.x - b.x);
    const k = horizontal
      ? `h:${redondear(Math.min(a.x, b.x), 1)}:${redondear(Math.max(a.x, b.x), 1)}:${Math.round(a.y * 2)}`
      : `v:${redondear(Math.min(a.y, b.y), 1)}:${redondear(Math.max(a.y, b.y), 1)}:${Math.round(a.x * 2)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    total += l;
  }
  return total;
}

const numeroCl = (t: string) => Number(t.replace(',', '.'));

export function medirPlanos(archivos: Array<{ nombre: string; texto: string }>): LecturaPlanos {
  const laminas = archivos.map((a): Lamina => ({ nombre: a.nombre, entidades: leerDxf(a.texto) }));
  const tipos = laminas.map((l) => ({ nombre: l.nombre, tipo: clasificar(l) }));
  // Un corte o una planta de fundaciones al lado no cambia que las medidas estén en los rótulos.
  if (!tipos.some((t) => t.tipo === 'planta' || t.tipo === 'estructura')) {
    const { recintos, edificada } = leerRecintos(laminas);
    if (recintos.length) return { laminas: tipos, medidas: [], avisos: [], recintos, ...(edificada ? { edificada } : {}) };
  }
  const de = (t: TipoLamina) => laminas.filter((_, i) => tipos[i]!.tipo === t);
  const medidas: Medida[] = [];
  const avisos: string[] = [];
  const anotar = (clave: ClaveMedida, valor: number, fuente: string) => {
    if (Number.isFinite(valor) && valor > 0) medidas.push({ clave, valor: redondear(valor), fuente });
  };

  // Planta de arquitectura: la que tiene más recintos (la tipo, no la de subterráneo).
  const planta = de('planta').sort((a, b) => deCapa(b, 'A-TABIQUE').length - deCapa(a, 'A-TABIQUE').length)[0];
  const estructura = de('estructura')[0];
  const corte = de('corte')[0];
  const murosDe = estructura ? deCapa(estructura, 'E-MURO') : planta ? deCapa(planta, 'A-MURO-HA') : [];
  const muros = murosDe.filter((e) => e.tipo === 'LWPOLYLINE' && e.cerrada).map(muro);
  const fuenteMuros = estructura ? `${estructura.nombre} · capa E-MURO` : planta ? `${planta.nombre} · capa A-MURO-HA` : '';

  let edificio: Caja | null = null;
  if (planta) {
    const recintos = deCapa(planta, 'A-TABIQUE').filter((e) => e.tipo === 'LWPOLYLINE' && e.cerrada && e.puntos.length >= 3);
    edificio = caja(recintos);
    if (edificio) {
      const largoEd = edificio.maxX - edificio.minX;
      const anchoEd = edificio.maxY - edificio.minY;
      // El ancho bruto incluye el pasillo exterior, que se dibuja con la baranda en la capa de ventanas.
      const bruto = caja([...recintos, ...deCapa(planta, 'A-VENTANA')]) ?? edificio;
      const ancho = Math.max(anchoEd, bruto.maxY - bruto.minY);
      const f = `${planta.nombre} · capa A-TABIQUE`;
      anotar('largo', largoEd, f);
      anotar('ancho', ancho, `${planta.nombre} · capas A-TABIQUE y A-VENTANA (incluye pasillo)`);
      anotar('a_planta', largoEd * ancho, `${planta.nombre} · largo × ancho bruto`);
      anotar('fach', 2 * (largoEd + anchoEd), `${planta.nombre} · perímetro a ejes`);

      const rotulos = textos(planta).filter((t) => t.capa === 'A-TEXTO' && !/m²|m2|depto/i.test(t.texto));
      let hum = 0;
      let seca = 0;
      let perBano = 0;
      for (const r of recintos) {
        const nombre = rotulos.find((t) => t.puntos[0] && dentro(t.puntos[0], r.puntos))?.texto ?? '';
        const a = area(r);
        if (HUMEDO.test(nombre)) hum += a;
        else seca += a;
        if (BANO.test(nombre)) perBano += largo(r);
      }
      anotar('a_hum', hum, `${planta.nombre} · recintos baño y cocina`);
      anotar('a_seca', seca, `${planta.nombre} · resto de los recintos`);
      anotar('per_bano', perBano, `${planta.nombre} · perímetro de los baños`);
      if (muros.length) anotar('tab', medirTabiques(recintos, muros), `${planta.nombre} · aristas de recintos sin muro`);
      anotar('ventanas', medirVentanas(deCapa(planta, 'A-VENTANA'), largoEd), `${planta.nombre} · capa A-VENTANA`);
    }
  } else {
    avisos.push('Falta la planta de arquitectura tipo (recintos en la capa A-TABIQUE).');
  }

  if (muros.length) {
    anotar('a_muros', muros.reduce((s, m) => s + m.espesor * m.largo, 0), `${fuenteMuros} (${muros.length} muros)`);
    if (edificio) {
      const e = edificio;
      const enBorde = (m: ReturnType<typeof muro>) =>
        m.horizontal
          ? Math.abs(m.caja.minY - e.minY) < 0.3 || Math.abs(m.caja.maxY - e.maxY) < 0.3
          : Math.abs(m.caja.minX - e.minX) < 0.3 || Math.abs(m.caja.maxX - e.maxX) < 0.3;
      anotar('m_int', muros.filter((m) => !enBorde(m)).reduce((s, m) => s + m.largo, 0), `${fuenteMuros} · muros interiores`);
    }
  } else {
    avisos.push('Falta la planta de estructura (muros en la capa E-MURO).');
  }

  if (estructura) {
    const espesores = textos(estructura)
      .map((t) => /\be\s*=\s*(\d+(?:[.,]\d+)?)\s*cm/i.exec(t.texto)?.[1])
      .filter((v): v is string => Boolean(v))
      .map(numeroCl);
    if (espesores.length) anotar('e_losa', Math.max(...espesores) / 100, `${estructura.nombre} · capa E-LOSA`);
  }

  if (corte) {
    const t = textos(corte).map((e) => e.texto);
    const pisos = t.filter((x) => /^\s*PISO\s+\d+/i.test(x)).length;
    anotar('pisos', pisos, `${corte.nombre} · niveles PISO`);
    const altura = t.map((x) => /piso a piso\s*([\d.,]+)\s*m/i.exec(x)?.[1]).find(Boolean);
    const npt = t
      .map((x) => /^\s*PISO\s+\d+\s+NPT\s*([+-]?[\d.,]+)/i.exec(x)?.[1])
      .filter((v): v is string => Boolean(v))
      .map(numeroCl)
      .sort((a, b) => a - b);
    const h = altura ? numeroCl(altura) : npt.length > 1 ? (npt.at(-1)! - npt[0]!) / (npt.length - 1) : NaN;
    anotar('h_piso', h, `${corte.nombre} · altura piso a piso`);
    const subt = t.filter((x) => /subterr|^\s*S-?\d\b/i.test(x)).length;
    if (subt) avisos.push(`El corte muestra subterráneos: todavía no se cubican desde los planos.`);
  } else {
    avisos.push('Falta el corte: escribe los pisos y la altura piso a piso.');
  }

  return { laminas: tipos, medidas, avisos };
}

export type { Punto };
