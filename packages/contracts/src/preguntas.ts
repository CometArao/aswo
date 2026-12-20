/** Qué quiere la persona con su mensaje: saber algo o que se haga algo. Reglas fijas, sin IA. */

const limpio = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[¿¡!.,;:«»"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^((oye|hola|disculpa|perdon|por favor|porfa|una (duda|consulta|pregunta)|tengo una (duda|consulta|pregunta)|y|pero|entonces|ya|ok|dime|buenas)\s+)+/, '');

const EXPLICA =
  /^(por ?que|para que|(a|en) que se refiere|que (es|son|significa|quiere decir|hago|viene|sigue|paso)|como (funciona|sigo|se hace|lo hago)|explica\w*|no entiend\w*|cual es el (siguiente )?paso)\b/;
const EXPLICA_DESPUES =
  /\b(a que se refiere\w*|que significa|que quiere decir|explica(me|melo)?|explicar(me)?|como funciona|no entiendo|que hago ahora|que sigue)\b/;
const ORDENA =
  /\b(quita|saca|elimina|borra|cambia|reemplaza|agrega|anade|suma|resta|deja|pon|anota|empieza|envia|cancela|aprueba)(r|s|me|le|lo|la|los|las|melo|mela|rlo|rla|rme)?\b/;
const PIDE = /\b(recomiend\w*|recomendar|necesito|necesitamos|quiero|falta|faltan|construir|hacer|busco|busca|tienes|tienen|hay)\b/;
const INTERROGA = /^(que|cual|cuales|cuanto|cuanta|cuantos|cuantas|cuando|donde|quien|quienes|como|se puede|puedo|tengo que)\b/;

/** Pregunta para entender algo: se contesta y nada más. Pedir materiales preguntando no cuenta. */
export function esPregunta(mensaje: string): boolean {
  const t = limpio(mensaje);
  if (EXPLICA.test(t)) return true;
  if (ORDENA.test(t)) return false;
  if (EXPLICA_DESPUES.test(t)) return true;
  return (INTERROGA.test(t) || mensaje.includes('?')) && !PIDE.test(t);
}

/** Pide ir a otra pantalla, aunque lo diga preguntando. */
export const pideVer = (mensaje: string): boolean =>
  /\b(ver|veamos|muestra\w*|mostrar\w*|abre\w*|abrir\w*|lleva(me|nos)|ir a|vamos a|donde esta|donde estan|donde veo)\b/.test(limpio(mensaje));

const TEMAS: Array<[RegExp, string]> = [
  [/\b(fecha|plazo|cuando)\b/, 'la fecha de entrega'],
  [/\b(despacho|retiro|retirar|flete|direccion|comuna|codigo)\b/, 'la entrega'],
  [/\b(pago|pagar|contado|credito|fintoc|transfer\w*|factura)\b/, 'el pago'],
  [/\b(licitacion|bases|mercado publico)\b/, 'la licitación'],
  [/\b(especificacion|partidas?|ficha|planos?|itemizado)\b/, 'la especificación'],
  [/\b(ofertas?|proveedor\w*|ferreterias?|cotiza\w*)\b/, 'las ofertas y los proveedores'],
  [/\b(orden|compra|aprobar)\b/, 'la compra'],
  [/\b(material\w*|cantidad\w*|precios?|lista|cuanto|cuesta|sale)\b/, 'tus materiales'],
  [/\b(paso|sigue|sigo|ahora|empez\w*)\b/, 'los pasos de tu compra'],
];
/** De qué es la pregunta, para decirlo mientras se responde. */
export const temaDe = (mensaje: string): string | null => TEMAS.find(([r]) => r.test(limpio(mensaje)))?.[1] ?? null;
