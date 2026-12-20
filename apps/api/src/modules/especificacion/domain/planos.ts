import {
  completarValores,
  cubicarPlanos,
  MARGEN_PLANOS,
  medirPlanos,
  PARAMETROS,
  totalMateriales,
  type LecturaPlanos,
  type Valores,
} from '@aswo/core';
import type { AnalisisEett, Ficha, LineaLista, MaterialPlano, ParametroPlano, VistaItemizado, VistaPlanos } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { calcularCierre, CLAVES_CIERRE } from './cierre.ts';
import { calzaPorRecinto, cruzar, cruzarEdificio, cruzarRecintos } from './cruce.ts';

/** Lo que se guarda de los planos de una obra. Los archivos no se guardan: solo lo medido. */
export interface PlanosGuardados extends LecturaPlanos {
  /** Valores que la persona corrigió, por clave. */
  cambios: Record<string, number>;
  subidos: string;
  /** Texto de los planos en PDF: no traen geometría, solo lo escrito. */
  pdf?: string;
}

/** Altura de piso a cielo: las plantas no la traen. */
const ALTURA = 'h_cielo';
const CLAVES = new Set<string>([...PARAMETROS.map((p) => p.clave), ALTURA, ...CLAVES_CIERRE]);

export function leerPlanos(archivos: Array<{ nombre: string; texto: string }>, ahora: string): PlanosGuardados {
  const lectura = medirPlanos(archivos);
  if (!lectura.recintos && lectura.laminas.every((l) => l.tipo === 'otra')) {
    throw new ErrorNegocio(
      'invalido',
      'No encontré planta, estructura ni corte, ni recintos con su superficie escrita (como «BAÑO 12,5 m2»). Puedes escribir las cantidades en la ficha.',
    );
  }
  return { ...lectura, cambios: {}, subidos: ahora };
}

/** Planos en PDF: se guarda lo escrito en ellos para calcular con esas medidas. */
export function leerPlanosPdf(archivos: Array<{ nombre: string; texto: string }>, ahora: string): PlanosGuardados {
  return {
    laminas: archivos.map((a) => ({ nombre: a.nombre, tipo: 'otra' as const })),
    medidas: [],
    avisos: [],
    cambios: {},
    subidos: ahora,
    pdf: archivos.map((a) => a.texto).join('\n').slice(0, 20_000),
  };
}

export function cambiarParametro(p: PlanosGuardados, clave: string, valor: number | null): PlanosGuardados {
  if (!CLAVES.has(clave)) throw new ErrorNegocio('invalido', 'Ese dato no se usa para cubicar.');
  const { [clave]: _anterior, ...resto } = p.cambios;
  return { ...p, cambios: valor === null ? resto : { ...resto, [clave]: valor } };
}

function valores(p: PlanosGuardados): Valores {
  return { ...Object.fromEntries(p.medidas.map((m) => [m.clave, m.valor])), ...p.cambios } as Valores;
}

/** La misma clave en la lista: volver a pasar los materiales los reemplaza, no los duplica. */
const claveDe = (nombre: string) =>
  `plano-${nombre
    .normalize('NFD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()}`.slice(0, 40);

const nombreEnLista = (m: MaterialPlano) => (m.envase ? `${m.nombre} (${m.envase})` : m.nombre).slice(0, 200);

const num = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });

export function lineasDesdePlanos(p: PlanosGuardados): LineaLista[] {
  if (p.recintos || p.pdf !== undefined) return [];
  const materiales = totalMateriales(cubicarPlanos(valores(p)));
  return materiales.map((m) => ({
    clave: claveDe(m.nombre),
    nombre: nombreEnLista(m),
    unidad: m.unidadPedido.slice(0, 20),
    cantidad: m.pedir,
    nota: `Cubicado en planos: ${num(m.neto)} ${m.unidad} + ${MARGEN_PLANOS * 100} % = ${num(m.conMargen)} ${m.unidad}`,
    referencia: null,
  }));
}

/** Títulos de los capítulos, de la especificación o del itemizado. */
function capitulosDeObra(analisis?: AnalisisEett | null, itemizado?: VistaItemizado | null): Record<string, string> {
  const r: Record<string, string> = { ...itemizado?.capitulos };
  for (const x of analisis?.partidas ?? []) {
    const n = x.capituloCodigo?.split('.')[0];
    if (n && x.capituloTitulo) r[n] = x.capituloTitulo;
  }
  return r;
}

export function vistaPlanos(
  p: PlanosGuardados | null | undefined,
  lista: LineaLista[],
  ficha: Ficha,
  analisis?: AnalisisEett | null,
  itemizado?: VistaItemizado | null,
  /** Texto de cada partida en el documento. Se pide solo si hace falta. */
  textos: () => Map<string, string> = () => new Map(),
  /** Texto completo de la especificación. */
  documento: () => string = () => '',
): VistaPlanos | null {
  if (!p) return null;
  if (p.pdf !== undefined) {
    const unidades = new Map(itemizado?.asignadas.map((a) => [a.partida, a.item.unidad]));
    const texto = documento();
    // Con las medidas escritas solo se sabe calcular un cierre: en otra obra el plano queda de referencia.
    const esCierre = [p.pdf, texto, ...ficha.partidas.map((x) => x.nombre)].some((t) => /\bcierr[eo]|\bcerco|\bmalla|reja perimetral/i.test(t));
    if (!esCierre) {
      const avisos = ['El plano está en PDF y no trae líneas que se puedan medir. Queda de referencia: las cantidades salen de la especificación y el itemizado.'];
      return { laminas: p.laminas, parametros: [], avisos, partidas: [], materiales: [], margen: MARGEN_PLANOS, cruces: [], enLista: 0, pdf: true };
    }
    const { parametros, cruces, avisos } = calcularCierre(ficha, unidades, texto, p.pdf, p.cambios);
    return { laminas: p.laminas, parametros, avisos, partidas: [], materiales: [], margen: MARGEN_PLANOS, cruces, enLista: 0, pdf: true };
  }
  if (p.recintos) {
    const unidades = new Map(itemizado?.asignadas.map((a) => [a.partida, a.item.unidad]));
    const capitulos = capitulosDeObra(analisis, itemizado);
    if (p.edificada && ficha.partidas.length && !calzaPorRecinto(p.recintos, capitulos)) {
      const alto = p.cambios[ALTURA] ?? null;
      const { cruces, esperanAltura } = cruzarEdificio(ficha, p.recintos, unidades, textos(), alto);
      const suma = p.recintos.reduce((s, r) => s + r.area, 0);
      return {
        laminas: p.laminas,
        parametros:
          alto || esperanAltura.length
            ? [{ clave: ALTURA, nombre: 'Altura de piso a cielo', unidad: 'm', valor: alto, medido: null, fuente: null, origen: alto ? 'persona' : 'falta' }]
            : [],
        avisos: [
          ...p.avisos,
          `Los ${p.recintos.length} recintos suman ${num(suma)} m² y el plano declara ${num(p.edificada)} m² edificados: la diferencia son los muros.`,
          ...(esperanAltura.length ? [`Escribe la altura de piso a cielo para medir ${esperanAltura.join(', ')}.`] : []),
        ],
        partidas: [],
        materiales: [],
        margen: MARGEN_PLANOS,
        cruces,
        enLista: 0,
        recintos: p.recintos,
      };
    }
    return {
      laminas: p.laminas,
      parametros: [],
      avisos: p.avisos,
      partidas: [],
      materiales: [],
      margen: MARGEN_PLANOS,
      cruces: cruzarRecintos(ficha, p.recintos, capitulos, unidades),
      enLista: 0,
      recintos: p.recintos,
    };
  }
  const v = valores(p);
  const completos = completarValores(v);
  const medidas = new Map(p.medidas.map((m) => [m.clave as string, m]));
  const parametros: ParametroPlano[] = PARAMETROS.map((d) => {
    const medida = medidas.get(d.clave);
    const cambio = p.cambios[d.clave];
    const valor = completos[d.clave] ?? null;
    return {
      clave: d.clave,
      nombre: d.nombre,
      unidad: d.unidad,
      valor,
      medido: medida?.valor ?? null,
      fuente: medida?.fuente ?? null,
      origen: cambio !== undefined ? 'persona' : medida ? 'plano' : valor !== null ? 'supuesto' : 'falta',
    };
  });
  const partidas = cubicarPlanos(v);
  const lineas = lineasDesdePlanos(p);
  const enLista = lineas.filter((l) => lista.some((x) => x.clave === l.clave && x.cantidad === l.cantidad)).length;
  return {
    laminas: p.laminas,
    parametros,
    avisos: p.avisos,
    partidas,
    materiales: totalMateriales(partidas),
    margen: MARGEN_PLANOS,
    cruces: cruzar(ficha, partidas),
    enLista,
  };
}
