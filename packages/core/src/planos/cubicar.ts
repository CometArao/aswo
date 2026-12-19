import type { ClaveMedida } from './medir.ts';

/** Margen único sobre lo medido en planos. Reemplaza las pérdidas de cada receta. */
export const MARGEN_PLANOS = 0.05;

export type ClaveParametro = ClaveMedida | 'f_vanos' | 'pis_eq';

export interface DefinicionParametro {
  clave: ClaveParametro;
  nombre: string;
  unidad: string;
  /** Valor que se usa si los planos no lo traen. Solo para supuestos. */
  supuesto?: number;
}

/** En el orden en que se muestran. */
export const PARAMETROS: DefinicionParametro[] = [
  { clave: 'pisos', nombre: 'Pisos sobre terreno', unidad: 'un' },
  { clave: 'pis_eq', nombre: 'Pisos con departamentos (terminaciones)', unidad: 'un' },
  { clave: 'h_piso', nombre: 'Altura piso a piso', unidad: 'm' },
  { clave: 'largo', nombre: 'Largo de la planta tipo', unidad: 'm' },
  { clave: 'ancho', nombre: 'Ancho de la planta tipo (con pasillo)', unidad: 'm' },
  { clave: 'a_planta', nombre: 'Superficie bruta por piso', unidad: 'm²' },
  { clave: 'fach', nombre: 'Desarrollo de fachada por piso', unidad: 'ml' },
  { clave: 'a_muros', nombre: 'Muros de hormigón en planta (largo × espesor)', unidad: 'm²' },
  { clave: 'm_int', nombre: 'Muros de hormigón interiores por piso', unidad: 'ml' },
  { clave: 'e_losa', nombre: 'Espesor de losa', unidad: 'm' },
  { clave: 'tab', nombre: 'Tabiques por piso', unidad: 'ml' },
  { clave: 'a_hum', nombre: 'Superficie de baños y cocinas por piso', unidad: 'm²' },
  { clave: 'a_seca', nombre: 'Superficie de recintos secos por piso', unidad: 'm²' },
  { clave: 'per_bano', nombre: 'Perímetro de baños por piso', unidad: 'ml' },
  { clave: 'ventanas', nombre: 'Ancho de ventanas por piso', unidad: 'ml' },
  { clave: 'f_vanos', nombre: 'Muro lleno descontando vanos', unidad: 'factor', supuesto: 0.85 },
];

export type Valores = Partial<Record<ClaveParametro, number>>;

interface Receta {
  nombre: string;
  unidad: string;
  /** Cantidad del material por unidad de la partida, sin pérdidas. */
  porUnidad: number;
  /** Cómo se vende. Sin envase se compra la cantidad tal cual. */
  envase?: { nombre: string; contenido: number };
}

interface DefinicionPartida {
  codigo: string;
  nombre: string;
  unidad: string;
  usa: ClaveParametro[];
  /** Fórmula escrita para la persona. */
  criterio: string;
  calcular: (v: Required<Valores>) => number;
  materiales: Receta[];
}

/** Altura libre de muro: piso a piso menos la losa. Como el presupuesto (2,35 m con 2,50 m). */
const libre = (v: Required<Valores>) => v.h_piso - 0.15;
const volMuros = (v: Required<Valores>) => v.a_muros * v.h_piso * v.pisos * v.f_vanos;
const volLosas = (v: Required<Valores>) => v.a_planta * v.e_losa * v.pisos;

/** Criterios de la hoja Cubicaciones y consumos de los APU del presupuesto tipo CChC. */
export const PARTIDAS_PLANO: DefinicionPartida[] = [
  {
    codigo: 'P-01',
    nombre: 'Hormigón H30 muros',
    unidad: 'm³',
    usa: ['a_muros', 'h_piso', 'pisos', 'f_vanos'],
    criterio: 'muros en planta × altura piso a piso × pisos × factor vanos',
    calcular: volMuros,
    materiales: [{ nombre: 'Hormigón premezclado H30 (90) cono 10 cm', unidad: 'm³', porUnidad: 1 }],
  },
  {
    codigo: 'P-02',
    nombre: 'Hormigón H30 losas',
    unidad: 'm³',
    usa: ['a_planta', 'e_losa', 'pisos'],
    criterio: 'superficie por piso × espesor de losa × pisos',
    calcular: volLosas,
    materiales: [{ nombre: 'Hormigón premezclado H30 (90) cono 10 cm', unidad: 'm³', porUnidad: 1 }],
  },
  {
    codigo: 'P-03',
    nombre: 'Acero A630-420H muros y losas',
    unidad: 'kg',
    usa: ['a_muros', 'a_planta', 'e_losa', 'h_piso', 'pisos', 'f_vanos'],
    criterio: 'm³ de muros × 85 kg/m³ + m³ de losas × 75 kg/m³',
    calcular: (v) => volMuros(v) * 85 + volLosas(v) * 75,
    materiales: [
      { nombre: 'Barra acero A630-420H', unidad: 'kg', porUnidad: 1 },
      { nombre: 'Alambre negro N°18', unidad: 'kg', porUnidad: 0.015, envase: { nombre: 'rollo 25 kg', contenido: 25 } },
    ],
  },
  {
    codigo: 'P-04',
    nombre: 'Moldaje de muros (2 caras)',
    unidad: 'm²',
    usa: ['fach', 'm_int', 'h_piso', 'pisos', 'f_vanos'],
    criterio: '2 caras × (fachada + muros interiores) × altura × pisos × factor vanos',
    calcular: (v) => 2 * (v.fach + v.m_int) * v.h_piso * v.pisos * v.f_vanos,
    materiales: [{ nombre: 'Desmoldante para moldaje', unidad: 'lt', porUnidad: 0.05, envase: { nombre: 'bidón 20 lt', contenido: 20 } }],
  },
  {
    codigo: 'P-05',
    nombre: 'Tabiques volcometal 60 mm con yeso-cartón',
    unidad: 'm²',
    usa: ['tab', 'h_piso', 'pis_eq'],
    criterio: 'tabiques por piso × (altura − 0,15 m de losa) × pisos con departamentos',
    calcular: (v) => v.tab * libre(v) * v.pis_eq,
    materiales: [
      { nombre: 'Montantes y canales galvanizados 60 mm', unidad: 'm²', porUnidad: 1 },
      {
        nombre: 'Placa yeso-cartón 15 mm 1,20 × 2,40 m',
        unidad: 'm²',
        porUnidad: 2,
        envase: { nombre: 'placa 2,88 m²', contenido: 2.88 },
      },
      { nombre: 'Lana mineral 50 mm', unidad: 'm²', porUnidad: 1 },
    ],
  },
  {
    codigo: 'P-06',
    nombre: 'Porcelanato 60×60 en baños y cocinas',
    unidad: 'm²',
    usa: ['a_hum', 'pis_eq'],
    criterio: 'superficie de baños y cocinas × pisos con departamentos',
    calcular: (v) => v.a_hum * v.pis_eq,
    materiales: [
      { nombre: 'Porcelanato 60 × 60 cm', unidad: 'm²', porUnidad: 1, envase: { nombre: 'caja 1,44 m²', contenido: 1.44 } },
      { nombre: 'Adhesivo para porcelanato', unidad: 'kg', porUnidad: 5, envase: { nombre: 'saco 25 kg', contenido: 25 } },
      { nombre: 'Fragüe', unidad: 'kg', porUnidad: 0.3, envase: { nombre: 'bolsa 1 kg', contenido: 1 } },
    ],
  },
  {
    codigo: 'P-07',
    nombre: 'Cerámica en muros de baños h = 2,0 m',
    unidad: 'm²',
    usa: ['per_bano', 'pis_eq'],
    criterio: 'perímetro de baños × 2,0 m × pisos con departamentos',
    calcular: (v) => v.per_bano * 2 * v.pis_eq,
    materiales: [
      { nombre: 'Cerámica de muro', unidad: 'm²', porUnidad: 1, envase: { nombre: 'caja 1,5 m²', contenido: 1.5 } },
      { nombre: 'Adhesivo cerámico', unidad: 'kg', porUnidad: 4, envase: { nombre: 'saco 25 kg', contenido: 25 } },
      { nombre: 'Fragüe', unidad: 'kg', porUnidad: 0.3, envase: { nombre: 'bolsa 1 kg', contenido: 1 } },
    ],
  },
  {
    codigo: 'P-08',
    nombre: 'Pintura interior de muros (2 manos)',
    unidad: 'm²',
    usa: ['tab', 'm_int', 'fach', 'h_piso', 'pis_eq'],
    criterio: '(2 caras de tabiques + muros interiores + fachada) × (altura − 0,15 m) × pisos con departamentos',
    calcular: (v) => (2 * v.tab + v.m_int + v.fach) * libre(v) * v.pis_eq,
    materiales: [
      {
        nombre: 'Esmalte al agua interior',
        unidad: 'lt',
        porUnidad: 0.2,
        envase: { nombre: 'tineta 4 galones (15 lt)', contenido: 15 },
      },
    ],
  },
];

export interface MaterialPlano {
  nombre: string;
  unidad: string;
  /** Lo que sale del plano, sin margen. */
  neto: number;
  /** Con el 5 %. */
  conMargen: number;
  /** Envases a comprar, o null si se compra a granel. */
  envases: number | null;
  envase: string | null;
  /** Cantidad a pedir: envases o la cantidad con margen. */
  pedir: number;
  unidadPedido: string;
}

export interface PartidaPlano {
  codigo: string;
  nombre: string;
  unidad: string;
  criterio: string;
  /** Con los valores reemplazados: "21,90 × 2,50 × 3 × 0,85". */
  desarrollo: string;
  /** null si falta un dato del plano. */
  cantidad: number | null;
  faltan: ClaveParametro[];
  materiales: MaterialPlano[];
}

const r = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const cl = (n: number) => r(n).toLocaleString('es-CL');

/** Valores a usar: lo medido, y los supuestos donde no hay medida. */
export function completarValores(valores: Valores): Valores {
  const out: Valores = { ...valores };
  for (const p of PARAMETROS) if (out[p.clave] === undefined && p.supuesto !== undefined) out[p.clave] = p.supuesto;
  // Sin dato, todos los pisos llevan departamentos.
  if (out.pis_eq === undefined && out.pisos !== undefined) out.pis_eq = out.pisos;
  return out;
}

export function materialDesdePlano(receta: Receta, cantidadPartida: number, margen = MARGEN_PLANOS): MaterialPlano {
  const neto = cantidadPartida * receta.porUnidad;
  const conMargen = neto * (1 + margen);
  // Redondeo hacia arriba sin que el ruido de coma flotante sume un envase de más.
  const envases = receta.envase ? Math.ceil(r(conMargen / receta.envase.contenido, 6)) : null;
  return {
    nombre: receta.nombre,
    unidad: receta.unidad,
    neto: r(neto),
    conMargen: r(conMargen),
    envases,
    envase: receta.envase?.nombre ?? null,
    pedir: envases ?? Math.ceil(r(conMargen, 6)),
    unidadPedido: receta.envase ? receta.envase.nombre.split(' ')[0]! : receta.unidad,
  };
}

export function cubicarPlanos(valores: Valores, margen = MARGEN_PLANOS): PartidaPlano[] {
  const v = completarValores(valores);
  return PARTIDAS_PLANO.map((p) => {
    const faltan = p.usa.filter((c) => !(Number(v[c]) > 0));
    const cantidad = faltan.length ? null : r(p.calcular(v as Required<Valores>));
    return {
      codigo: p.codigo,
      nombre: p.nombre,
      unidad: p.unidad,
      criterio: p.criterio,
      desarrollo: p.usa.map((c) => (v[c] === undefined ? c : cl(v[c]!))).join(' · '),
      cantidad,
      faltan,
      materiales: cantidad === null ? [] : p.materiales.map((m) => materialDesdePlano(m, cantidad, margen)),
    };
  });
}

/** Junta los materiales repetidos entre partidas (el hormigón de muros y losas, el fragüe). */
export function totalMateriales(partidas: PartidaPlano[], margen = MARGEN_PLANOS): MaterialPlano[] {
  const recetas = new Map(PARTIDAS_PLANO.flatMap((p) => p.materiales.map((m) => [m.nombre, m] as const)));
  const netos = new Map<string, number>();
  for (const p of partidas) for (const m of p.materiales) netos.set(m.nombre, (netos.get(m.nombre) ?? 0) + m.neto);
  return [...netos].map(([nombre, neto]) => materialDesdePlano({ ...recetas.get(nombre)!, porUnidad: 1 }, neto, margen));
}
