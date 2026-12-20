import { comunaEn, estaDescartado, type Ficha, type LineaLista, type Pedido, type Recomendado, type RespuestaIA } from '@aswo/contracts';
import { citaExiste, lecturasDe, numerosDe, numerosEscritos } from '../../especificacion/domain/citas.ts';
import { datoDe } from '../../especificacion/domain/ficha.ts';
import { revisarLimites } from './guardia.ts';

export interface Contexto {
  paginas: string[];
  ficha: Ficha;
  /** Materiales que la persona ya eligió. */
  lista: LineaLista[];
  /** Lo que la persona no quiere que le recomienden. */
  descartados?: string[];
  /** Las opciones que la persona tiene a la vista. */
  mostrados?: Recomendado[];
  pedido: Pedido;
  /** Cotizaciones y compra de la obra, si ya hay. */
  compra: object | null;
  /** AAAA-MM-DD */
  hoy: string;
  /** Lo que la persona ha escrito en la conversación. */
  mensajesPersona: string[];
  /** Lo que entregaron las herramientas en este turno. */
  resultados?: string[];
}

/** Acciones que el agente no puede hacer y por lo tanto no puede decir que hizo. */
const ACCION_FALSA =
  /(?<!\p{L})(?:(?:he|hemos)\s+(?:aprobado|comprado|pagado|enviado|cotizado|confirmado)|aprobé|compré|pagué|envié|coticé|confirmé|aprobamos|compramos|pagamos|enviamos)(?!\p{L})/iu;

/** Referencias a páginas: son citas, no datos de la obra. */
const PAGINAS = /(?<!\p{L})p[áa]g(?:ina)?s?\.?\s*\d+(?:\s*(?:,|y|a|-)\s*\d+)*/giu;

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const mismaComuna = (texto: string, comuna: string) => simple(texto).includes(simple(comuna));

/** La persona pide que se sumen a su lista, no solo una recomendación. */
const PIDE_AGREGAR =
  /\b(?:agreg(?:a|o|ue|ues|uen|uemos|ar)|anad(?:e|i|a|as|ir|amos)|sum(?:a|e|es|ar|emos)|pon(?:e|er|ga|gas|gan|gamos)?|anot(?:a|e|es|ar|emos)|incluy(?:e|a|as)|incluir|compr(?:a|e|es|ar))(?:me|le|nos)?(?:lo|la|los|las)?\b|\b(?:necesito|necesitamos|quiero comprar)\b/;
/** Sin tildes: lo que se dicta llega como «agrégame» y «súmalo». */
export const pidioAgregar = (mensaje: string) => PIDE_AGREGAR.test(simple(mensaje));

const PIDE_ELEGIR = /\b(?:elij|escoj|eleg|prefier|llev|quier|dame|quedo|es[ao]s?|est[ae]s?|opcion|primer|segund|tercer|cuart|ultim|si|dale|ok)\w*/;
const pidioElegir = (mensaje: string) => pidioAgregar(mensaje) || pidioCambiar(mensaje) || PIDE_ELEGIR.test(simple(mensaje));

/** Orden corta sobre la lista: no necesita que la IA razone, solo que la cumpla. */
export const ordenCorta = (mensaje: string) => {
  const t = simple(mensaje);
  return (
    t.length <= 160 &&
    !/[?¿]|partida|especificac|documento|plano|barat|precio|compar|cuant|recom|suger|falta/.test(t) &&
    (/\b(?:agreg|anad|anot|sum[ae]|pon|quit|sac[ao](?!s)|elimin|cambi|incluy)\w*/.test(t) || /\b(?:necesito|quiero|compra\w*)\s+(?:\w+\s+)?\d/.test(t))
  );
};

/** Un trabajo por hacer: «arreglar el piso del baño», «quiero ampliar una pieza». */
const DESCRIBE_OBRA =
  /\b(?:arregl|mejor(?:ar|o|amos|amiento)|repar|constru|hacer|ampli|instal|pint(?:ar|o|emos)|remodel|renov|levant|cerrar|techar|embaldos|enchap|revest|impermeabiliz|aisl|radier|obra)\w*/;

/**
 * Dice con claridad qué quiere hacer o comprar, sin documento ni compra de por medio. Basta una
 * respuesta directa: no hay nada que consultar, porque el catálogo lo busca el sistema después.
 */
export const pedidoSimple = (mensaje: string) => {
  const t = simple(mensaje).trim();
  return (
    t.length >= 8 &&
    t.length <= 240 &&
    !/[?¿]|partida|especificac|documento|plano|licitac|barat|precio|presupuest|compar|cuant|cuest|marca|stock|proveedor|ferreter|oferta|cotiz|cancel|\b(?:que|cual) (?:me |nos )?falta/.test(t) &&
    (DESCRIBE_OBRA.test(t) || /\b(?:necesit|quier|quisier|busc|compr|recom|suger)\w*\s+\w{3,}/.test(t))
  );
};

/** Cuenta su proyecto sin pedir que se anote nada: se le recomienda y ella elige. */
export const soloCuentaObra = (mensaje: string) => {
  const t = simple(mensaje);
  return DESCRIBE_OBRA.test(t) && !/\d|\b(?:agreg|anad|anot|sum[ae]|pon|incluy|compr)\w*/.test(t);
};

/** La persona pide cambiar lo que ya está en su lista, o acepta hacerlo. Un documento no puede pedirlo. */
const PIDE_CAMBIAR =
  /\b(quit|sac[ao]|sacar|elimin|borr|vaci|limpi|cambi|reemplaz|sustitu|modific|corrig|correg|ajust|dej[ao]|baj[ae]|sub[ae]|sum[ae]|rest[ae]|agreg|anad|anot|pon|aument|disminu|reduc|duplic|descart|retir)\w*|\b(el doble|la mitad|en vez|en lugar|que sean|ya no|no (lo |la |los |las )?(quiero|necesito)|\d+ (mas|menos))\b|\b(mejor|son|eran|solo)\s+\d|\bmejor\s+(dame|deme|pon|ponme|quiero|necesito|cambia\w*|un|una|unos|unas|el|la|los|las)\b|\ben cambio\b|^\s*(si|dale|ok|okey|ya|bueno|claro|hazlo|confirmo|de acuerdo|perfecto)\b/;
export const pidioCambiar = (mensaje: string) => PIDE_CAMBIAR.test(simple(mensaje));

/**
 * Respuesta corta a una pregunta sobre un cambio que la persona pidió justo antes:
 * «mejor dame una sierra» → «¿de mano o circular?» → «una circular».
 */
export const precisaCambio = (mensajes: string[]) => {
  const [antes, ultimo] = [mensajes.at(-2) ?? '', mensajes.at(-1) ?? ''];
  const t = simple(ultimo).trim();
  return pidioCambiar(antes) && t.length > 0 && t.length <= 60 && !/[?¿]/.test(t) && !/^(no|nada|olvida|deja)\b/.test(t);
};

/** Dice que cambió la lista. Solo vale si el cambio viene en la respuesta. */
const DICE_QUE_CAMBIO = /(?<!\p{L})(?:quité|saqué|reemplacé|(?:he|hemos)\s+(?:quitado|sacado|reemplazado))(?!\p{L})/iu;

/** Revisa los cambios a la lista: que existan, estén completos y los haya pedido la persona. */
function revisarCambios(r: RespuestaIA, ctx: Contexto, conocidos: Set<number>): string[] {
  if (!r.cambios.length) {
    return DICE_QUE_CAMBIO.test(r.mensaje) ? ['Dices que cambiaste la lista, pero "cambios" viene vacío.'] : [];
  }
  const errores: string[] = [];
  const ultimo = ctx.mensajesPersona.at(-1) ?? '';
  if (!pidioCambiar(ultimo) && !precisaCambio(ctx.mensajesPersona)) {
    errores.push('"cambios" va solo si la persona pidió cambiar su lista en su último mensaje.');
  }
  const dichos = new Set([...conocidos, ...numerosEscritos(ultimo)]);
  for (const { n, accion, cantidad, busqueda } of r.cambios) {
    if (n === null) {
      if (accion !== 'quitar') errores.push('"n" null sirve solo para quitar toda la lista.');
      else if (r.cambios.length > 1) errores.push('Para vaciar la lista va un solo cambio.');
      continue;
    }
    const linea = ctx.lista[n - 1];
    if (!linea) errores.push(`No hay un material ${n} en <lista>.`);
    if (['fijar', 'sumar', 'restar'].includes(accion) && cantidad === null) errores.push(`Falta la cantidad para ${accion}.`);
    if (accion === 'reemplazar' && !busqueda) errores.push('Falta "busqueda" para reemplazar.');
    if (cantidad !== null && !dichos.has(cantidad) && cantidad * 2 !== linea?.cantidad) {
      errores.push(`La persona no dijo la cantidad ${cantidad}. Pregúntala.`);
    }
  }
  return errores;
}

/** La persona pide quitar partidas de la ficha. */
const PIDE_BORRAR = /(?<!\p{L})(?:borra|borrar|borre|borres|borrame|elimina|eliminar|elimine|elimines|quita|quitar|quite|quites|saca|sacar|saque)(?!\p{L})/iu;
export const pidioBorrar = (mensaje: string) => PIDE_BORRAR.test(mensaje);

/** Revisa con código lo que las instrucciones piden. Lista vacía = se puede mostrar. */
export function revisarRespuesta(r: RespuestaIA, ctx: Contexto): string[] {
  const errores: string[] = [];

  for (const { pagina, cita } of r.citas) {
    if (!citaExiste(ctx.paginas, pagina, cita)) {
      errores.push(`La cita de la página ${pagina} no está en el documento.`);
    }
  }

  const textos = [
    r.mensaje,
    r.nombre ?? '',
    r.propuesta?.motivo ?? '',
    r.propuesta?.efecto ?? '',
    ...r.materiales.flatMap((m) => [m.nombre, m.busqueda, m.motivo]),
  ];
  if (textos.some((t) => ACCION_FALSA.test(t))) {
    errores.push('No puedes decir que aprobaste, compraste, pagaste, enviaste o confirmaste algo.');
  }

  errores.push(...revisarLimites(textos));
  if (r.agregar && (r.tipo !== 'materiales' || !pidioAgregar(ctx.mensajesPersona.at(-1) ?? ''))) {
    errores.push('"agregar" va en true solo si la persona pidió agregar o comprar materiales en su último mensaje.');
  }

  if (r.elegidas.length && !pidioElegir(ctx.mensajesPersona.at(-1) ?? '')) {
    errores.push('"elegidas" va solo si en su último mensaje la persona eligió una opción de <mostrado>.');
  }
  for (const { material, opcion } of r.elegidas) {
    if (!ctx.mostrados?.[material - 1]?.opciones[opcion - 1]) {
      errores.push(`No existe la opción ${opcion} del material ${material} en <mostrado>.`);
    }
  }

  // Si lo pide de nuevo, vuelve a servir.
  const vetados = pidioAgregar(ctx.mensajesPersona.at(-1) ?? '')
    ? []
    : r.materiales.filter((m) => estaDescartado(m.nombre, ctx.descartados ?? [])).map((m) => m.nombre);
  if (vetados.length) errores.push(`La persona no quiere que consideres: ${vetados.join(', ')}. Sácalos de "materiales".`);

  if (r.borrar) {
    if (!pidioBorrar(ctx.mensajesPersona.at(-1) ?? '')) {
      errores.push('"borrar" va solo si la persona pidió borrar o quitar partidas en su último mensaje.');
    } else if (!r.borrar.todas) {
      const existen = new Set(ctx.ficha.partidas.map((p) => p.codigo));
      const ajenas = r.borrar.partidas.filter((c) => !existen.has(c.trim()));
      if (!r.borrar.partidas.length) errores.push('Di qué partidas borrar, o "todas": true.');
      if (ajenas.length) errores.push(`Estas partidas no están en la ficha: ${ajenas.join(', ')}.`);
    }
  }

  const grupos = [ctx.ficha.obra, ...ctx.ficha.partidas.map((p) => p.datos)];
  const valores = grupos.flatMap((g) => Object.values(g)).flatMap((d) => ('valor' in d ? [d.valor] : []));
  const conocidos = new Set([
    ...valores.filter((v) => typeof v === 'number'),
    ...ctx.lista.map((l) => l.cantidad),
    ...[
      ...valores.filter((v) => typeof v === 'string'),
      ...ctx.ficha.partidas.map((p) => `${p.codigo} ${p.nombre}`),
      ...ctx.lista.map((l) => l.nombre),
      ...ctx.mensajesPersona,
      ...ctx.paginas,
      ...(ctx.resultados ?? []),
      ctx.hoy.replaceAll('-', ' '),
      JSON.stringify([ctx.pedido, ctx.compra]),
      // La fecha que se anota se puede repetir en el mensaje.
      (r.pedido?.fecha ?? '').replaceAll('-', ' '),
    ].flatMap(numerosDe),
    ...ctx.mensajesPersona.flatMap(numerosEscritos),
  ]);
  errores.push(...revisarCambios(r, ctx, conocidos));
  const valor = r.propuesta?.valor;
  const usados = [
    ...textos.map((t) => t.replace(PAGINAS, '')).flatMap(lecturasDe),
    ...[...r.materiales, ...r.elegidas].flatMap((m) => (m.cantidad ? [[m.cantidad]] : [])),
    ...lecturasDe(r.pedido?.calle ?? ''),
    ...(typeof valor === 'number' ? [[valor]] : lecturasDe(valor ?? '')),
  ];
  const inventados = [...new Set(usados.flatMap((n) => (n.some((x) => conocidos.has(x)) ? [] : n[0]!)))];
  if (inventados.length) errores.push(`Estos números no tienen respaldo: ${inventados.join(', ')}.`);

  const { comuna, fecha } = r.pedido ?? {};
  if (comuna) {
    const nombre = comunaEn(comuna);
    const dicha = [...ctx.mensajesPersona, ...ctx.paginas].some((t) => nombre && mismaComuna(t, nombre));
    if (!dicha) errores.push('La comuna debe ser de Chile y haberla dicho la persona o el documento.');
  }
  if (fecha && (Number.isNaN(Date.parse(fecha)) || !/^\d{4}-\d\d-\d\d$/.test(fecha) || fecha < ctx.hoy)) {
    errores.push('La fecha debe venir como AAAA-MM-DD y no puede haber pasado.');
  }

  if ((r.tipo === 'propuesta') !== (r.propuesta !== null)) {
    errores.push('"propuesta" debe venir solo cuando el tipo es "propuesta".');
  }
  if ((r.tipo === 'materiales') !== r.materiales.length > 0) {
    errores.push('"materiales" debe traer elementos solo cuando el tipo es "materiales".');
  }
  if (r.propuesta) {
    const actual = datoDe(ctx.ficha, r.propuesta.partida, r.propuesta.campo);
    if (!actual) errores.push(`El campo ${r.propuesta.campo} no existe en esa partida u obra.`);
    else if (r.propuesta.campo === 'materiales' && actual.estado === 'leido') {
      errores.push('El material especificado solo lo cambia arquitectura o ingeniería.');
    }
  }
  return errores;
}
