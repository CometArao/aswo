import { createHash } from 'node:crypto';
import { NIVELES, type Avance, type Cubicacion, type Dato, type Material, type Partida } from '@aswo/contracts';
import { cubicarConsumo } from '@aswo/core';

/** Lo que se guarda. El resultado no: siempre se calcula de nuevo. */
export interface CubicacionGuardada {
  materiales: Material[];
  aprobacion: { por: string; fecha: string; huella: string } | null;
}

export const cubicacionVacia: CubicacionGuardada = { materiales: [], aprobacion: null };

/** Postgres reordena las claves del JSON: sin esto, guardar cambiaría la huella. */
const ordenado = (_: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v;

function baseDe(dato: Dato): { cantidad: number; unidad: string } | string {
  if (dato.estado === 'falta') return 'Falta la cantidad de la partida.';
  if (dato.estado === 'conflicto') return 'Elige la cantidad correcta de la partida.';
  if (typeof dato.valor !== 'number' || !(dato.valor > 0)) return 'La cantidad de la partida debe ser un número.';
  if (!dato.unidad) return 'Falta la unidad de la cantidad.';
  return { cantidad: dato.valor, unidad: dato.unidad };
}

export function verCubicacion(partida: Partida, avance: Avance, guardada = cubicacionVacia): Cubicacion {
  const { materiales, aprobacion } = guardada;
  const base = baseDe(partida.datos.cantidad);
  const faltan = avance.pendientes.filter(
    (p) => p.nivel === NIVELES[0] && (p.partida === null || p.partida === partida.codigo),
  ).length;
  // Todo lo que respalda la cubicación: si algo cambia, la aprobación deja de valer.
  const huella = createHash('sha256')
    .update(JSON.stringify([partida.tipo, partida.datos, materiales], ordenado))
    .digest('hex');
  const impedimento =
    typeof base === 'string'
      ? base
      : !materiales.length
        ? 'Agrega los materiales de la partida.'
        : faltan
          ? `Completa antes ${faltan === 1 ? 'el dato que falta' : `los ${faltan} datos que faltan`} para cubicar.`
          : null;
  return {
    partida: partida.codigo,
    materiales,
    resultado: typeof base === 'string' ? null : materiales.map((m) => ({ ...m, ...cubicarConsumo(base, m) })),
    impedimento,
    aprobada:
      aprobacion && !impedimento && aprobacion.huella === huella
        ? { por: aprobacion.por, fecha: aprobacion.fecha }
        : null,
    huella,
  };
}
