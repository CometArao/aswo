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
import type { Ficha, LineaLista, MaterialPlano, ParametroPlano, VistaPlanos } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { cruzar } from './cruce.ts';

/** Lo que se guarda de los planos de una obra. Los archivos no se guardan: solo lo medido. */
export interface PlanosGuardados extends LecturaPlanos {
  /** Valores que la persona corrigió, por clave. */
  cambios: Record<string, number>;
  subidos: string;
}

const CLAVES = new Set<string>(PARAMETROS.map((p) => p.clave));

export function leerPlanos(archivos: Array<{ nombre: string; texto: string }>, ahora: string): PlanosGuardados {
  const lectura = medirPlanos(archivos);
  if (lectura.laminas.every((l) => l.tipo === 'otra')) {
    throw new ErrorNegocio(
      'invalido',
      'No encontré planta, estructura ni corte en los DXF. Revisa que las capas sigan la norma del proyecto (A-TABIQUE, E-MURO…).',
    );
  }
  return { ...lectura, cambios: {}, subidos: ahora };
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

export function vistaPlanos(p: PlanosGuardados | null | undefined, lista: LineaLista[], ficha: Ficha): VistaPlanos | null {
  if (!p) return null;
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
