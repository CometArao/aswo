import type { Recomendado } from '@aswo/contracts';
import { simple } from './empezar.ts';

const NUMEROS = ['uno', 'dos', 'tres', 'cuatro', 'cinco'];
const ORDINALES = ['primer', 'segund', 'tercer', 'cuart', 'quint'];
const CUAL =
  /\b(?:(?:opcion |alternativa |numero )?(primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|quint[ao]|ultim[ao])|(?:opcion|alternativa|numero|la|el) (?:numero )?(uno|dos|tres|cuatro|cinco|[1-5]))\b/g;
/** «De esas tres» cuenta las opciones: no es una cantidad. */
const CUANTAS = /\b(?:esas|estas|las|esos|estos|los) (?:dos|tres|cuatro|cinco|[2-5])\b/g;
const PIDE = /^(?:agreg|anad|sum|pon|anot|incluy|llev|elij|escoj|quier|prefier|dame|da)/;
const RELLENO = new Set(
  ('a al de del el la las le lo los mi me te se y que es con en esa ese esas esos esta este estas estos si ya ahora ok okey dale bueno ' +
    'listo entonces eh mira por favor porfa nomas no mas altiro tiro un una unidad opcion opciones alternativa alternativas lista carrito ' +
    'pedido compra mostraste muestras mostro mostrastes diste ofreciste salen aparecen mejor quedo').split(' '),
);

/**
 * La persona elige por su lugar una de las opciones que tiene a la vista: «agrégame la segunda».
 * Lo resuelve el código, al tiro y sin equivocarse de producto. Tiene que ser todo el mensaje: con una
 * cantidad, otro material o cualquier duda, null y lo ve la IA. Devuelve el lugar, desde 0.
 */
export function eligeOpcion(mensaje: string, mostrados: Recomendado[]): number | null {
  const [unico, ...otros] = mostrados.filter((r) => r.opciones.length);
  if (!unico || otros.length || mensaje.length > 200 || mensaje.includes('?')) return null;
  const t = simple(mensaje);
  const lugares = new Set(
    [...t.matchAll(CUAL)].map(([, ordinal, numero]) => {
      if (ordinal?.startsWith('ultim')) return unico.opciones.length - 1;
      if (ordinal) return ORDINALES.findIndex((o) => ordinal.startsWith(o));
      return /\d/.test(numero!) ? Number(numero) - 1 : NUMEROS.indexOf(numero!);
    }),
  );
  if (lugares.size !== 1) return null;
  const resto = t.replace(CUAL, ' ').replace(CUANTAS, ' ').split(' ').filter(Boolean);
  if (!resto.every((p) => RELLENO.has(p) || PIDE.test(p))) return null;
  // «No, la segunda» elige; «no quiero la segunda» no.
  if (/\bno (?!mas\b)(?:\w+ )*(?:quier|agreg|pon|sum|llev|me)/.test(t)) return null;
  const [lugar] = lugares;
  return unico.opciones[lugar!] ? lugar! : null;
}

/** Lo último que el agente mostró para elegir, en el orden de la pantalla. */
export const ultimosMostrados = (turnos: Array<{ recomendados?: Recomendado[] }>): Recomendado[] =>
  turnos.findLast((t) => t.recomendados?.length)?.recomendados ?? [];
