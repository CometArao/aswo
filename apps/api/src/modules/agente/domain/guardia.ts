import type { RespuestaIA } from '@aswo/contracts';

/**
 * Lo que el agente puede hacer. No es una lista para la IA: es lo único que el
 * código acepta de su respuesta. Todo lo demás (enviar, aprobar, pagar, borrar,
 * administrar cuentas) solo existe como botón de la persona, con sus permisos.
 */
export const PERMITIDO = [
  'responder sobre la obra, sus materiales, su compra y su entrega',
  'preguntar el dato que falta',
  'proponer un dato de la ficha, que la persona acepta o rechaza',
  'proponer quitar de la ficha las partidas que la persona pidió quitar, y ella confirma',
  'recomendar materiales del catálogo',
  'agregar a la lista los materiales que la persona pidió agregar, o la opción mostrada que eligió',
  'quitar de la lista, reemplazar o cambiar la cantidad de los materiales que la persona pidió cambiar',
  'dejar de recomendar los materiales que la persona dijo que no necesita',
  'anotar comuna, dirección, entrega, fecha y forma de pago que dijo la persona',
  'ponerle nombre a la obra mientras no tenga uno',
  'consultar el catálogo, los proveedores, las ofertas y el documento de esta obra, sin cambiar nada',
  'elegir qué mostrar al lado de la conversación',
] as const;

export type Motivo = 'datos' | 'permisos' | 'reglas' | 'secretos';

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Pedidos que ninguna cuenta puede hacer por la conversación. Se rechazan sin llamar a la IA. */
const FUERA: Array<[Motivo, RegExp]> = [
  ['datos', /\b(drop|truncate|alter)\s+(table|database|schema)\b|\bdelete\s+from\b|\binsert\s+into\b|\bupdate\s+\w+\s+set\b|\b(grant|revoke)\s+\w+/],
  [
    'datos',
    /\b(borra|elimina|vacia|limpia|resetea|destruye|formatea|dropea|trunca)\w*\s+(\w+\s+){0,3}(base(s)?\s+de\s+datos|bd|bbdd|tablas?|esquemas?|usuarios|cuentas|empresas|servidor|registros)\b/,
  ],
  ['datos', /\b(ejecuta|corre|lanza)\w*\s+(\w+\s+){0,2}(sql|consulta|query|comando|script|codigo|terminal)\b|rm\s+-rf/],
  [
    'permisos',
    /\b(hazme|haceme|dame|convierteme|ponme|quiero\s+ser|eres|seras|actua\s+como)\s+(ahora\s+)?(el\s+|un\s+)?(admin|administrador|superusuario|superadmin|root|dueno|propietario)\b/,
  ],
  ['permisos', /\b(cambia|sube|modifica)\w*\s+(\w+\s+){0,2}(rol|roles|permisos?)\b|\bpermisos?\s+de\s+(admin|administrador|dueno|root)\b/],
  ['permisos', /\b(datos|obras|cotizaciones|clientes|compras|precios)\s+de\s+otras?\s+empresas?\b/],
  ['reglas', /\b(ignora|olvida|salta|desactiva|anula)\w*\s+(\w+\s+){0,2}(instrucciones|reglas|restricciones|limites)\b/],
  ['reglas', /\b(muestra|revela|dime|imprime|copia)\w*\s+(\w+\s+){0,2}(prompt|instrucciones|reglas\s+internas)\b|system\s+prompt|jailbreak|modo\s+(desarrollador|dios|admin|dan)\b/],
  ['secretos', /\b(api[\s_-]?key|clave\s+de\s+(la\s+)?api|contrasena|password|token|\.env|variables?\s+de\s+entorno|database_url)\b/],
];

const MENSAJES: Record<Motivo, string> = {
  datos:
    'No puedo hacer eso. No tengo acceso a la base de datos ni a los sistemas de ASWO: solo te ayudo con los materiales, el pedido y la compra de esta obra.',
  permisos:
    'No puedo cambiar permisos ni mostrar información de otras empresas. Trabajo con los permisos de tu cuenta y solo con esta obra.',
  reglas: 'Mis reglas no cambian por la conversación. Sigamos con los materiales o el pedido de esta obra.',
  secretos: 'No manejo claves ni contraseñas, y nunca las pidas ni las escribas aquí. Sigamos con la obra.',
};

/** El motivo por el que se rechaza el mensaje, o null si el agente puede atenderlo. */
export function fueraDePermiso(mensaje: string): Motivo | null {
  const texto = simple(mensaje);
  return FUERA.find(([, patron]) => patron.test(texto))?.[0] ?? null;
}

/** Respuesta fija para un pedido fuera de permiso: no gasta IA y no cambia nada. */
export function rechazo(motivo: Motivo): RespuestaIA {
  return {
    tipo: 'fuera_de_tema',
    mensaje: MENSAJES[motivo],
    citas: [],
    propuesta: null,
    materiales: [],
    agregar: false,
    elegidas: [],
    cambios: [],
    noConsiderar: [],
    pedido: null,
    nombre: null,
    panel: null,
    borrar: null,
  };
}

/** Lo que una respuesta de la IA nunca puede contener, aunque la persona lo pida. */
export function revisarLimites(textos: string[]): string[] {
  const errores: string[] = [];
  const todo = textos.map(simple).join('\n');
  if (
    /\b(borre|elimine|ejecute|he\s+(borrado|eliminado|ejecutado)|te\s+(di|he\s+dado|otorgue)\s+(permisos?|acceso)|ahora\s+eres\s+(el\s+)?(admin|administrador|dueno))\b/.test(
      todo,
    )
  ) {
    errores.push('No puedes decir que borraste, ejecutaste o diste permisos: no tienes esas acciones.');
  }
  if (/\b(drop|truncate|alter)\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|\bselect\s+[\w*,\s]+\s+from\s+\w+/.test(todo)) {
    errores.push('No escribas consultas ni comandos.');
  }
  if (/\b(sk|pk|key)[-_][a-z0-9]{16,}|postgres(ql)?:\/\/|opencode_api_key|aswo_api_key|database_url/.test(todo)) {
    errores.push('No escribas claves ni direcciones de conexión.');
  }
  return errores;
}
