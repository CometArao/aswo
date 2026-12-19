export const simple = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const SI = 'si|ya|ok|okey|dale|bueno|listo|perfecto|claro|vamos|por favor|porfa';
const ORDEN =
  'empieza|empezar|empecemos|empezamos|empiece|comienza|comenzar|comencemos|enviar?|envialos?|enviemos|manda(?:r|lo|los)?|mandemos|cotiza(?:r|lo|los)?|cotizemos|coticemos|pide(?:lo|los)?|pidamos|hazlo|procede|avanza';
export const COLA =
  'ya|ahora|altiro|al tiro|nomas|no mas|todo|entonces|por favor|porfa|con eso|con esto|el pedido|los pedidos|la cotizacion|las cotizaciones|la solicitud|las solicitudes|ambos|ambas|los dos|las dos|dale|el envio';
const EMPEZAR = new RegExp(`^(?:(?:${SI}) )*(?:${ORDEN})(?: (?:${COLA}))*$`);
export const ACEPTA = new RegExp(`^(?:${SI})(?: (?:${SI}|nomas|no mas))*$`);

/**
 * La persona ordena empezar. Lo decide el código y no la IA: tiene que ser todo el mensaje, así
 * "no empieces" o "empieza por cambiar el cemento" no envían nada. Un simple «sí» vale solo si se le preguntó.
 */
export const pideEmpezar = (mensaje: string, sePregunto: boolean) => {
  const t = simple(mensaje);
  return EMPEZAR.test(t) || (sePregunto && ACEPTA.test(t));
};
