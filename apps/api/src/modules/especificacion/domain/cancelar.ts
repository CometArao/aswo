import type { TipoPedido } from '@aswo/contracts';
import { ACEPTA, COLA, SI, simple } from './empezar.ts';

const VERBO = 'cancel(?:a|ar|alo|alos|ala|alas|arlo|arlos|arla|arlas|ame|amelo|amelos|amela|emos|emoslo|e|en|es)|anul(?:a|ar|alo|alos|ala|alas|arlo|arlos|arla|arlas|ame|amelo|amelos|amela|emos|emoslo|e|en|es)';
const CUAL =
  '(?:(?:todo|todos|todas) )?(?:(?:el|los|la|las|mi|mis|este|esta|ese|esa|estos|estas|esos|esas) )?' +
  '(?:pedidos?(?: rapido)?|compra calzada|calzada|rapido|solicitud(?:es)?|cotizacion(?:es)?|envio)|todo|todos|todas|ambos|ambas|los dos|las dos';
const CANCELAR = new RegExp(`^(?:(?:${SI}|no mejor|mejor|quiero|quisiera|necesito|puedes|que|me|lo|los|la|las) )*(?:${VERBO})(?: (?:${VERBO}))*(?: (?:${CUAL}))?(?: (?:${COLA}))*$`);
/** Hablando se dicen muletillas y se repiten palabras. */
const limpio = (t: string) => simple(t).replace(/\b(?:eh+|ehm+|em+|m+|ah+|oh+|hola|oye|mira)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** Nombra el pedido y la orden en una frase más larga. Igual se pregunta antes de cancelar. */
const DENTRO = new RegExp(`\\b(?:${VERBO})\\b.*\\b(?:pedidos?|compra calzada|solicitud(?:es)?|cotizacion(?:es)?|envio)\\b`);
const PREGUNTA = /\b(?:no|nunca|sin|como|cuando|despues|puedo|podria|si (?:lo )?cancelo|que pasa)\b/;
/** La IA no cancela: si lo da por hecho, se corrige. */
const DADO_POR_HECHO =
  /(?:qued[oó]|queda|est[aá]|fue|ya|he|hemos|ha sido)\s+(?:\S+\s+){0,2}(?:cancelad|anulad)[oa]s?|(?:^|[^\p{L}])(?:cancel[ée]|anul[ée]|cancelamos)(?![\p{L}])|^(?:listo|hecho|entendido|perfecto)[^.]*(?:cancel|anul)/iu;

export const dijoQueCancelo = (respuesta: string) => DADO_POR_HECHO.test(respuesta);

const NIEGA = /^(?:no|mejor no|no gracias|dejalos?)(?: (?:no|gracias|dejalos?|asi|canceles|cancele|todavia|aun|sigue|sigamos|mejor))*$/;

/**
 * La persona ordena cancelar lo que ya se envió. "¿Puedo cancelar después?" o "cancela el cemento" no
 * cancelan nada. null = no pidió eso. Reconocerlo solo lleva a preguntar: se cancela recién con el «sí».
 */
export function pideCancelar(mensaje: string): { tipo: TipoPedido | null } | null {
  const t = limpio(mensaje);
  if (!CANCELAR.test(t) && !(DENTRO.test(t) && !PREGUNTA.test(t))) return null;
  return { tipo: /calzada/.test(t) ? 'calzada' : /rapido/.test(t) ? 'rapido' : null };
}

/** Respuesta a «¿lo cancelo?»: true = sí, false = no, null = habló de otra cosa. */
export function confirmaCancelar(mensaje: string): boolean | null {
  const t = limpio(mensaje);
  // Para confirmar no basta nombrarlo dentro de otra frase.
  if (ACEPTA.test(t) || /^(?:si )?(?:confirmo|confirmado|correcto|de acuerdo)$/.test(t) || CANCELAR.test(t)) return true;
  return NIEGA.test(t) ? false : null;
}
