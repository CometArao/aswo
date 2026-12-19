import type { Cotizacion, VistaObra } from '@aswo/contracts';
import { cotizables } from './cotizables.ts';

/** Se compra solo si la obra tiene todos sus datos y sigue pidiendo lo mismo que se cotizó. */
export function impedimentoCompra({ items }: Pick<Cotizacion, 'items'>, obra: VistaObra): string | null {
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
