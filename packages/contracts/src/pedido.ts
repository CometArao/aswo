import { z } from 'zod';
import { COMUNAS } from './comunas.ts';
import type { LineaLista } from './lista.ts';

export const FORMAS_PAGO = { contado: 'Contado', credito: 'Crédito' } as const;
export const TIPOS_PEDIDO = { rapido: 'Pedido rápido', calzada: 'Compra calzada' } as const;
export type TipoPedido = keyof typeof TIPOS_PEDIDO;

/** Datos del pedido que se van completando en la conversación o a mano. */
export const Pedido = z.object({
  comuna: z.string().refine((c) => COMUNAS.some(([n]) => n === c), 'Elige la comuna.').nullable(),
  /** Calle y número. */
  calle: z.string().trim().min(3, 'Escribe la calle y el número.').max(250).nullable(),
  despacho: z.boolean(),
  fecha: z.iso.date('Revisa la fecha.').nullable(),
  pago: z.enum(['contado', 'credito']).nullable(),
});
export type Pedido = z.infer<typeof Pedido>;

export const PEDIDO_VACIO: Pedido = { comuna: null, calle: null, despacho: true, fecha: null, pago: null };

/** Solo lo que cambia. */
export const CambioPedido = Pedido.partial();
export type CambioPedido = z.infer<typeof CambioPedido>;

/** Qué falta para poder enviarlo. La fecha es opcional. */
export const faltaEnPedido = (p: Pedido): string[] =>
  [
    p.comuna ? '' : 'la comuna',
    p.despacho && !p.calle ? 'la dirección de entrega' : '',
    p.pago ? '' : 'la forma de pago',
  ].filter(Boolean);

/** Un producto del catálogo, o uno escrito a mano con su detalle, se puede despachar sin preguntar más. */
const esExacto = (l: Pick<LineaLista, 'clave' | 'nota'>) => /^p\d+$/.test(l.clave) || l.nota.trim() !== '';

export interface DecisionPedido {
  tipo: TipoPedido;
  motivo: string;
  /** Plazo para responder, en horas hábiles. */
  horas: 4 | 24;
}

/**
 * Se prioriza el pedido rápido. Si falta alguna variable queda, por descarte, como compra
 * calzada: el proveedor calza el producto y el plazo con lo que se necesita.
 */
export function decidirTipo(
  pedido: Pedido,
  materiales: Array<Pick<LineaLista, 'clave' | 'nombre' | 'nota'>>,
  partidas: number,
): DecisionPedido {
  const inexactos = materiales.filter((m) => !esExacto(m));
  const faltan = [
    ...faltaEnPedido(pedido),
    inexactos.length === 1
      ? `el producto exacto de «${inexactos[0]!.nombre}»`
      : inexactos.length
        ? `el producto exacto de ${inexactos.length} materiales`
        : '',
    partidas ? 'calzar la especificación técnica con un producto' : '',
  ].filter(Boolean);
  return faltan.length
    ? { tipo: 'calzada', motivo: `Falta ${new Intl.ListFormat('es').format(faltan)}.`, horas: 24 }
    : { tipo: 'rapido', motivo: 'Está todo definido: productos, entrega y pago.', horas: 4 };
}
