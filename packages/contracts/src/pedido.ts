import { z } from 'zod';
import { COMUNAS } from './comunas.ts';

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

/** Punto del mapa guardado como dirección: cualquiera lo abre y el despacho llega al terreno. */
export const direccionDePunto = (lat: number, lon: number) =>
  `Ubicación en el mapa: https://maps.google.com/?q=${lat.toFixed(5)},${lon.toFixed(5)}`;

/** El punto que guardó `direccionDePunto`; null = es una dirección escrita. */
export function puntoDeDireccion(calle: string | null): { lat: number; lon: number } | null {
  const m = calle?.match(/maps\.google\.com\/\?q=(-?\d+\.\d+),(-?\d+\.\d+)/);
  return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
}
