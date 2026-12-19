import type { TipoPedido } from '@aswo/contracts';
import { ACEPTA, COLA, SI, simple } from './empezar.ts';

const VERBO = 'cancel(?:a|ar|alo|alos|ala|alas|emos|e|en)|anul(?:a|ar|alo|alos|ala|alas|emos|e|en)';
const CUAL =
  '(?:(?:todo|todos|todas) )?(?:(?:el|los|la|las|mi|mis|este|esta|ese|esa|estos|estas|esos|esas) )?' +
  '(?:pedidos?(?: rapido)?|compra calzada|calzada|rapido|solicitud(?:es)?|cotizacion(?:es)?|envio)|todo|todos|todas|ambos|ambas|los dos|las dos';
const CANCELAR = new RegExp(`^(?:(?:${SI}|no mejor|mejor|quiero|necesito|puedes) )*(?:${VERBO})(?: (?:${CUAL}))?(?: (?:${COLA}))*$`);
const NIEGA = /^(?:no|mejor no|no gracias|dejalos?)(?: (?:no|gracias|dejalos?|asi|canceles|cancele|todavia|aun|sigue|sigamos|mejor))*$/;

/**
 * La persona ordena cancelar lo que ya se envió. Igual que «empieza», tiene que ser todo el mensaje:
 * "¿puedo cancelar después?" o "cancela el cemento" no cancelan nada. null = no pidió eso.
 */
export function pideCancelar(mensaje: string): { tipo: TipoPedido | null } | null {
  const t = simple(mensaje);
  if (!CANCELAR.test(t)) return null;
  return { tipo: /calzada/.test(t) ? 'calzada' : /rapido/.test(t) ? 'rapido' : null };
}

/** Respuesta a «¿lo cancelo?»: true = sí, false = no, null = habló de otra cosa. */
export function confirmaCancelar(mensaje: string): boolean | null {
  const t = simple(mensaje);
  if (ACEPTA.test(t) || pideCancelar(mensaje)) return true;
  return NIEGA.test(t) ? false : null;
}
