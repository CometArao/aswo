import type { ItemCotizado, PartidaCotizable, VistaObra } from '@aswo/contracts';

/** Límites de la API de ASWO. */
const MAX_UNIDAD = 20;
const MAX_NOTA = 1000;
const MAX_CANTIDAD = 1_000_000;

/** Solo se cotiza lo que una persona aprobó, con las cantidades que aprobó. */
export function cotizables(obra: VistaObra): PartidaCotizable[] {
  return obra.ficha.partidas.map((p) => {
    const c = obra.cubicaciones.find((x) => x.partida === p.codigo)!;
    const spec = p.datos.materiales;
    const items = (c.aprobada ? (c.resultado ?? []) : []).map(
      (m): ItemCotizado => ({
        partida: p.codigo,
        nombre: m.nombre,
        unidad: m.envase,
        cantidad: m.envases,
        nota: [
          `Partida ${p.codigo}. Cada ${m.envase}: ${m.contenidoEnvase.toLocaleString('es-CL', { maximumFractionDigits: 4 })} ${m.unidad}.`,
          'valor' in spec ? `Especificación: ${spec.valor}` : '',
        ]
          .join(' ')
          .trim()
          .slice(0, MAX_NOTA),
      }),
    );
    const faltan = obra.avance.pendientes.filter(
      (x) => x.nivel !== 'comprar' && (x.partida === null || x.partida === p.codigo),
    );
    const larga = items.find((i) => i.unidad.length > MAX_UNIDAD);
    const excesiva = items.find((i) => i.cantidad > MAX_CANTIDAD);
    const impedimento = !c.aprobada
      ? (c.impedimento ?? 'Aprueba la cubicación.')
      : faltan.length
        ? faltan.map((f) => f.mensaje).join(' ')
        : larga
          ? `Acorta cómo se vende «${larga.nombre}» a ${MAX_UNIDAD} letras.`
          : excesiva
            ? `Revisa la cantidad de «${excesiva.nombre}».`
            : null;
    return { partida: p.codigo, nombre: p.nombre, huella: c.huella, items, impedimento };
  });
}
