import type { Cotizacion, VistaObra } from '@aswo/contracts';
import { cotizables } from './cotizables.ts';

/**
 * Lo que sale de la especificación se compra solo si la obra tiene todos sus datos y sigue
 * pidiendo lo mismo. Lo que eligió una persona no depende de la ficha.
 */
export function impedimentoCompra(c: Pick<Cotizacion, 'items'>, obra: VistaObra): string | null {
  const items = c.items.filter((i) => i.partida !== null);
  if (!items.length) return null;
  const codigos = [...new Set(items.flatMap((i) => i.partida ?? []))];
  const faltan = obra.avance.pendientes.filter((p) => p.partida === null || codigos.includes(p.partida));
  if (faltan.length) return faltan.map((f) => f.mensaje).join(' ');
  const partidas = cotizables(obra).filter((p) => codigos.includes(p.partida));
  const bloqueada = partidas.find((p) => p.impedimento);
  if (bloqueada) return `${bloqueada.partida}: ${bloqueada.impedimento}`;
  const clave = (lista: Cotizacion['items']) =>
    JSON.stringify(lista.map((i) => [i.partida, i.nombre, i.unidad, i.cantidad, i.nota]).sort());
  return clave(partidas.flatMap((p) => p.items)) === clave(items)
    ? null
    : 'Los materiales cambiaron después de cotizar. Pide una cotización nueva.';
}
