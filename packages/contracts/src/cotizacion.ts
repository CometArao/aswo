import { z } from 'zod';
import { COMUNAS } from './comunas.ts';
import type { FerreteriaNueva } from './ferreteria.ts';
import { MAX_MATERIALES } from './lista.ts';
import type { Pedido, TipoPedido } from './pedido.ts';

/** Tope de ASWO por solicitud. */
export const MAX_PROVEEDORES_ENVIO = 15;

const ENVIO = {
  /** Lo genera la pantalla: un doble clic o un reintento no envía dos veces. */
  id: z.uuid(),
  /** Registrados en ASWO. */
  proveedores: z.array(z.uuid()),
  /** Ferreterías que todavía no están en ASWO. El correo puede haberlo escrito la persona. */
  nuevos: z.array(
    z.object({
      id: z.string().max(40),
      correo: z.string().trim().toLowerCase().pipe(z.email('Revisa el correo.').max(200)),
      /** Solo si la agregó la persona y no está en el directorio. */
      nombre: z.string().trim().min(2, 'Escribe el nombre de la ferretería.').max(120).optional(),
    }),
  ),
  /** null = se retira en tienda. */
  direccion: z.string().trim().min(5, 'Escribe la dirección de entrega.').max(300).nullable(),
  fecha: z.iso.date('Revisa la fecha.').nullable(),
  horas: z.literal([4, 24, 48]),
  notas: z.string().trim().max(1800).nullable(),
  pago: z.enum(['contado', 'credito'], 'Elige la forma de pago.'),
  tipo: z.enum(['rapido', 'calzada']),
};
const Envio = z.object(ENVIO);
export type Envio = z.infer<typeof Envio>;

const unicos = (lista: string[]) => new Set(lista).size === lista.length;
const revisarDestinos = ({ proveedores, nuevos }: Pick<Envio, 'proveedores' | 'nuevos'>, ctx: z.RefinementCtx) => {
  const total = proveedores.length + nuevos.length;
  const problema = !total
    ? 'Elige al menos un proveedor.'
    : total > MAX_PROVEEDORES_ENVIO
      ? `Máximo ${MAX_PROVEEDORES_ENVIO} proveedores.`
      : !unicos(proveedores) || !unicos(nuevos.map((n) => n.id)) || !unicos(nuevos.map((n) => n.correo))
        ? 'Hay un proveedor o un correo repetido.'
        : null;
  if (problema) ctx.addIssue({ code: 'custom', message: problema });
};

/** Desde una obra: materiales de su lista, partidas con la cubicación aprobada o las dos cosas. */
export const PedirCotizacion = z
  .object({
    ...ENVIO,
    partidas: z
      .array(z.object({ partida: z.string(), huella: z.string() }))
      .max(MAX_MATERIALES),
    /** La cantidad es la que la persona tenía a la vista: si cambió, no se envía. */
    materiales: z.array(z.object({ clave: z.string(), cantidad: z.number() })).max(MAX_MATERIALES),
  })
  .superRefine(revisarDestinos)
  .refine((p) => new Set(p.partidas.map((x) => x.partida)).size === p.partidas.length, 'Hay una partida repetida.')
  .refine((p) => new Set(p.materiales.map((x) => x.clave)).size === p.materiales.length, 'Hay un material repetido.')
  .refine((p) => p.partidas.length + p.materiales.length > 0, 'Elige al menos un material.');
export type PedirCotizacion = z.infer<typeof PedirCotizacion>;

export const MODALIDADES_FERRETERIA = {
  inmediata: 'Entrega inmediata',
  a_pedido: 'A pedido',
  ambas: 'Inmediata y a pedido',
} as const;
export type ModalidadFerreteria = keyof typeof MODALIDADES_FERRETERIA;

export const ArmarEnvio = z.object({
  comuna: z.string().refine((c) => COMUNAS.some(([n]) => n === c), 'Elige la comuna.'),
  despacho: z.stringbool(),
  lat: z.coerce.number().min(-60).max(-15).optional(),
  lon: z.coerce.number().min(-80).max(-65).optional(),
  tipo: z.enum(['rapido', 'calzada']).optional(),
  /** Obra cuyos materiales se valorizan con las listas de precios y se comparan con el pedido mínimo. */
  obra: z.uuid().optional(),
  pago: z.enum(['contado', 'credito']).optional(),
});
export type ArmarEnvio = z.infer<typeof ArmarEnvio>;

/** El agente decide solo cómo pedir: la modalidad no se pregunta. */
export const RecomendarEnvio = ArmarEnvio.omit({ tipo: true });
export type RecomendarEnvio = z.infer<typeof RecomendarEnvio>;

export type Ferreteria = FerreteriaNueva & {
  /** En línea recta desde tu obra o el centro de la comuna. */
  km: number;
  modalidad?: ModalidadFerreteria;
  tiempoEstimado?: string;
  practica?: boolean;
  rubros?: string[];
  despacha?: boolean;
  mejorOpcion?: boolean;
  motivo?: string;
};

/** Punto desde el cual se calculan las distancias. */
export interface OrigenEnvio {
  nombre: string;
  comuna: string;
  region: string;
  lat: number;
  lon: number;
  gps: boolean;
}

/** Lo que el agente propone. No se envía nada hasta que una persona lo aprueba. */
export interface PropuestaEnvio {
  origen: OrigenEnvio;
  registrados: Array<Proveedor & { elegido: boolean; motivo: string }>;
  nuevos: Array<Ferreteria & { elegido: boolean }>;
  /** La clave de ASWO solo permite ferreterías de práctica: no se le puede escribir a nadie nuevo. */
  soloPractica: boolean;
  /** Qué se encontró, en una frase armada por código: el agente lo muestra tal cual. */
  resumen: string;
}

/** Una de las dos formas de pedir que recomienda el agente, con quienes la reciben. */
export interface PlanEnvio {
  tipo: TipoPedido;
  /** Plazo para responder, en horas hábiles. */
  horas: 4 | 24 | 48;
  proveedores: Array<{
    id: string;
    nombre: string;
    /** Solo si todavía no está en ASWO: ahí se le escribe. */
    correo: string | null;
    practica: boolean;
    km: number | null;
    comuna: string | null;
    precioLista: PrecioLista | null;
    /** La agregó la persona: no está en el directorio. */
    propio?: boolean;
  }>;
}

/** Alguien de otra zona, o de la zona pero sin correo conocido. */
export interface CandidatoAfuera {
  id: string;
  nombre: string;
  comuna: string | null;
  direccion: string | null;
  km: number | null;
  /** Ya está en ASWO: recibe la solicitud sin escribir su correo. */
  registrado: boolean;
  practica: boolean;
  /** null = no lo publica: la persona lo puede escribir. */
  correo: string | null;
  telefono: string | null;
  web: string | null;
  /** Marcado de entrada. La persona lo puede quitar. */
  elegido: boolean;
}

/** Cuando nadie de los nuestros llega a la comuna. */
export interface Afuera {
  /** A quién pedirle: los de ASWO y las ferreterías con correo, por distancia. */
  candidatos: CandidatoAfuera[];
  /** Ferreterías de la zona que no publican su correo. */
  sinCorreo: CandidatoAfuera[];
  /** La clave de ASWO no deja escribirle a empresas reales. */
  soloPractica: boolean;
}

/** Lo que se les explica a los proveedores de otra zona. */
export const notaAfuera = (comuna: string) =>
  `La entrega es en ${comuna}, fuera de tu zona habitual. Si puedes llegar, incluye el flete y el plazo de entrega, o indica flete por pagar. ` +
  'Si no puedes, recházala y le avisamos al cliente.';

/** Nadie recibe las dos solicitudes. Un plan sin proveedores no viene. */
export interface RecomendacionEnvio {
  comuna: string;
  planes: PlanEnvio[];
  /** Solo si no hay planes: alternativas de otras zonas. null = alguien de los nuestros llega. */
  afuera: Afuera | null;
}

/** De dónde sale el proveedor. */
export type OrigenProveedor = 'aswo' | 'automatica';
/** Cuánto se sabe de él: validado por ASWO o solo un directorio público. */
export type ConfianzaProveedor = 'validado' | 'directorio';

/** Lo que costaría según su lista de precios publicada en ASWO. Referencia, no oferta firme. */
export interface PrecioLista {
  total: number;
  cubiertos: number;
  pedidos: number;
  faltan: string[];
}

export interface Proveedor {
  id: string;
  nombre: string;
  rubros: string[];
  /** Vacío = no informó dónde despacha. */
  zonas: string[];
  despacha: boolean;
  /** Ferretería de práctica: no es una empresa real. */
  practica: boolean;
  comuna?: string | null;
  direccion?: string | null;
  lat?: number | null;
  lon?: number | null;
  km?: number | null;
  modalidad?: ModalidadFerreteria;
  tiempoEstimado?: string | null;
  mejorOpcion?: boolean;
  /** Sin dato = a pedido de la vitrina de ASWO. */
  origen?: OrigenProveedor;
  confianza?: ConfianzaProveedor;
  /** undefined = no informó. */
  credito?: boolean;
  minimo?: number | null;
  precioLista?: PrecioLista | null;
  /** No dijo que llegue a la comuna y está demasiado lejos para suponerlo. */
  lejos?: boolean;
}

export interface ItemCotizado {
  /** null = material elegido por la persona, sin especificación. */
  partida: string | null;
  nombre: string;
  unidad: string;
  cantidad: number;
  nota: string;
  /** Precio de tienda con IVA, para notar una oferta mal escrita. */
  referencia?: number | null;
}

export interface PartidaCotizable {
  partida: string;
  nombre: string;
  huella: string;
  items: ItemCotizado[];
  /** Por qué todavía no se puede cotizar; null = se puede. */
  impedimento: string | null;
}

export interface Destinatario {
  id: string;
  nombre: string;
  practica: boolean;
  /** No estaba en ASWO: se registró para esta solicitud. */
  nuevo?: boolean;
  telefono?: string | null;
  /** Página donde el proveedor nuevo responde. */
  enlace?: string | null;
}

/** El pedido rápido y la compra calzada salen juntos: se reconocen porque parten casi a la vez. */
const MISMO_ENVIO_MS = 10 * 60_000;
export const mismoEnvio = (a: Pick<Cotizacion, 'creada'>, b: Pick<Cotizacion, 'creada'>) =>
  Math.abs(Date.parse(a.creada) - Date.parse(b.creada)) < MISMO_ENVIO_MS;

/** Las solicitudes vigentes del último envío. Reciben la lista de la más nueva a la más antigua. */
export function ultimoEnvio<T extends Pick<Cotizacion, 'estado' | 'creada'>>(cotizaciones: T[]): T[] {
  const vigentes = cotizaciones.filter((c) => c.estado === 'enviada');
  return vigentes.filter((c) => mismoEnvio(c, vigentes[0]!));
}

export interface Cotizacion {
  id: string;
  nombre: string;
  estado: 'enviando' | 'enviada' | 'error' | 'cancelada';
  error: string | null;
  creada: string;
  creadaPor: string;
  items: ItemCotizado[];
  proveedores: Destinatario[];
  /** null = retiro en tienda. */
  direccion: string | null;
  fecha: string | null;
  /** null = se pidió antes de que existieran estos datos. */
  pago: Pedido['pago'];
  tipo: TipoPedido | null;
  compra: Compra | null;
  /** Quién canceló la solicitud; null = no se ha cancelado. */
  cancelada: { por: string; fecha: string } | null;
}

export interface VistaCotizaciones {
  partidas: PartidaCotizable[];
  cotizaciones: Array<
    Cotizacion & {
      /** Por qué todavía no se puede comprar; null = se puede. */
      impedimento: string | null;
    }
  >;
}

export interface Oferta {
  id: string;
  proveedor: string;
  practica: boolean;
  neto: number;
  iva: number;
  total: number;
  /** Materiales que este proveedor no tiene. */
  faltan: string[];
  dias: number | null;
  anticipo: number | null;
  condiciones: string | null;
  validaHasta: string | null;
  vigente: boolean;
  /** Por qué el precio parece un error. Ausente = nada raro. */
  sospecha?: string;
}

export const ElegirOferta = z.object({
  oferta: z.string().min(1).max(100),
  /** Lo que la persona tenía a la vista: si cambió, no se aprueba. */
  total: z.number(),
  /** La persona confirmó con el proveedor un precio que parecía un error. */
  revisada: z.boolean().optional(),
});
export type ElegirOferta = z.infer<typeof ElegirOferta>;

/** Compra aprobada por una persona. */
export interface Compra {
  id: string;
  oferta: Oferta;
  /** Precio neto por unidad. Solo lo que el proveedor tiene. */
  items: Array<{ nombre: string; cantidad: number; unidad: string; precio: number; alternativa: string | null }>;
  aprobadaPor: string;
  fecha: string;
  /** Cuándo confirmó ASWO que recibió la orden. null = no se sabe si llegó. */
  enviada: string | null;
  pagos: Pago[];
  recibida: Recepcion | null;
  /** La segunda mejor oferta al comprar, por si este proveedor no cumple. */
  respaldo?: Respaldo | null;
  /** Retiro en tienda programado. null = no ha elegido el día, o es con despacho. */
  retiro?: Retiro | null;
}

/** La ferretería ingresa el código en su enlace para probar que la persona retiró. */
export interface Retiro {
  fecha: string;
  codigo: string;
  /** Códigos probados. Al llegar a MAX_INTENTOS_RETIRO hay que pedir otro. */
  intentos: number;
}
export const MAX_INTENTOS_RETIRO = 5;

export interface Respaldo {
  proveedor: string;
  total: number;
  dias: number | null;
  /** Era del mismo pedido: si se anula la compra, se puede elegir. Si no, hay que pedirle de nuevo. */
  disponible: boolean;
}

/** Pago que la persona hizo por su cuenta: la aplicación no mueve dinero. */
export interface Pago {
  tipo: 'anticipo' | 'saldo' | 'total';
  monto: number;
  por: string;
  fecha: string;
  /** El proveedor ya recibió el comprobante por ASWO. */
  avisado: boolean;
  /** Sin medio = transferencia o crédito. Con Fintoc solo se paga en modo de prueba. */
  medio?: 'fintoc_prueba';
}

export interface Recepcion {
  /** Quién lo confirmó: una persona de la empresa o, con el código, la ferretería. */
  por: string;
  fecha: string;
  nota: string | null;
}

export const RegistrarPago = z.object({
  /** Lo que la persona tenía a la vista: si cambió, no se registra. */
  monto: z.coerce.number().int().positive(),
});
export const ProgramarRetiro = z.object({ fecha: z.iso.date('Elige el día del retiro.') });
/** El token del enlace con que la ferretería responde en ASWO. */
export const VerRetiro = z.object({ token: z.uuid() });
export const ValidarRetiro = VerRetiro.extend({
  codigo: z.string().trim().regex(/^\d{6}$/, 'El código tiene 6 números.'),
});
/** Lo que ve la ferretería: nunca el código. */
export interface RetiroTienda {
  fecha: string;
  retirado: string | null;
  bloqueado: boolean;
}
export const RegistrarRecepcion = z.object({ nota: z.string().trim().max(500).nullable() });

/** Número con que el proveedor reconoce la orden. */
export const numeroOrden = (compra: string) => compra.slice(0, 8).toUpperCase();

/** Lo que respondió el proveedor en su enlace. */
export interface EstadoOrden {
  estado: 'sin_orden' | 'enviada' | 'aceptada' | 'rechazada';
  motivo: string | null;
  /** Con la factura, la compra ya no se puede anular. */
  factura: string | null;
  /** Lo que toca pagar ahora; null = nada. */
  porPagar: Pick<Pago, 'tipo' | 'monto'> | null;
  /** Lo que el proveedor confirmó haber recibido. */
  pagado: number;
  /** Cuenta del proveedor, desde que sube la factura. */
  banco: Array<{ nombre: string; valor: string }>;
  /** Algo no calza en la cuenta: hay que llamar antes de transferir. */
  alertaCuenta?: string | null;
  /** Avances que informa el proveedor. null = ASWO no los entrega. */
  entrega: Array<{ nombre: string; fecha: string; nota: string | null }> | null;
  /** Pago con Fintoc: se puede, o hay uno abierto sin terminar. Ausente = no está configurado. */
  enLinea?: 'disponible' | 'abierto';
  /** Los pagos ya registrados, con el que se acaba de confirmar en línea. */
  pagos?: Pago[];
}

/**
 * Qué falta para poder confirmar que llegó el pedido; null = ya se puede. Primero la factura y,
 * si no es a crédito, también el pago.
 */
export function faltaParaRecibir(
  pago: Cotizacion['pago'],
  orden: Pick<EstadoOrden, 'factura' | 'porPagar' | 'pagado'>,
  pagos: Pago[],
): string | null {
  if (!orden.factura) return 'Se confirma después de la factura y el pago.';
  if (pago === 'credito') return null;
  return orden.porPagar || !(pagos.length || orden.pagado) ? 'Se confirma después del pago.' : null;
}

/** Sale de reglas fijas sobre las ofertas, sin IA. */
export interface Recomendacion {
  oferta: string;
  motivos: string[];
  /** Lo que conviene mirar antes de aprobar. */
  avisos: string[];
}

export interface Comparacion {
  recomendacion: Recomendacion | null;
  ofertas: Oferta[];
  pendientes: Array<{ proveedor: string; vence: string; /** Ya abrió la solicitud. */ vista: boolean }>;
  items: Array<{
    nombre: string;
    cantidad: number;
    unidad: string;
    /** Precio neto por unidad; null = no lo tiene. */
    precios: Array<{ oferta: string; precio: number | null; alternativa: string | null }>;
  }>;
  /** Solo entre ofertas completas y vigentes. */
  masBarata: string | null;
  masRapida: string | null;
  ahorro: number | null;
}

/** Entre el pedido rápido y la compra calzada: primero las de precio creíble, después la más completa y la más barata. */
export function mejorOferta(comparaciones: Comparacion[]): { oferta: Oferta; motivos: string[] } | undefined {
  return comparaciones
    .flatMap(({ recomendacion: r, ofertas }) => {
      const oferta = ofertas.find((o) => o.id === r?.oferta);
      return r && oferta ? [{ oferta, motivos: r.motivos }] : [];
    })
    .sort(
      (a, b) =>
        Number(Boolean(a.oferta.sospecha)) - Number(Boolean(b.oferta.sospecha)) ||
        a.oferta.faltan.length - b.oferta.faltan.length ||
        a.oferta.total - b.oferta.total,
    )[0];
}
