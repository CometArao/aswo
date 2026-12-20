import { z } from 'zod';
import type { AccionPedido, CambioHecho, PasoAgente, Panel, Propuesta, Recomendado } from './agente.ts';
import type { AnalisisEett, ProgresoLectura } from './analisis-eett.ts';
import type { Cubicacion } from './cubicacion.ts';
import { CLAVES_OBRA, CLAVES_PARTIDA, type Avance, type Ficha, type Nivel } from './ficha.ts';
import type { LineaLista } from './lista.ts';
import type { CambioPedido, Pedido } from './pedido.ts';
import type { VistaItemizado } from './itemizado.ts';
import type { VistaMaterialesEspecificacion } from './materiales-especificacion.ts';
import type { VistaLicitacion } from './licitaciones.ts';
import type { VistaPlanos } from './planos.ts';

export const NuevaObra = z.object({
  nombre: z.string().trim().min(3, 'Escribe el nombre de la obra.').max(120, 'Máximo 120 letras.'),
});

/** Dato que escribe una persona. Queda confirmado. */
export const DatoPersona = z.object({
  partida: z.string().nullable(),
  campo: z.enum([...CLAVES_OBRA, ...CLAVES_PARTIDA]),
  valor: z.union([z.string().trim().min(1, 'Escribe un valor.').max(2000), z.number().nonnegative()]),
  unidad: z.string().trim().max(20).nullable(),
});
export type DatoPersona = z.infer<typeof DatoPersona>;

export const NuevaPartida = z.object({
  codigo: z.string().trim().min(1, 'Escribe un código.').max(30),
  nombre: z.string().trim().min(2, 'Escribe el nombre de la partida.').max(200),
});
export type NuevaPartida = z.infer<typeof NuevaPartida>;

export const DisenoAprobado = z.object({ partida: z.string() });

export type EstadoObra = 'leyendo' | 'lista' | 'error';

export interface ResumenObra {
  id: string;
  nombre: string;
  estado: EstadoObra;
  creada: string;
  partidas: number;
  /** Materiales en la lista de la obra. */
  materiales: number;
  listaPara: Nivel | null;
  pendientes: number;
  /** Hasta dónde llegó la compra; null = todavía no se cotiza. */
  compra: 'cotizada' | 'comprada' | 'recibida' | null;
  /** Lo último que avisó el agente por su cuenta, si nadie ha escrito después. */
  aviso: string | null;
}

/** Avance que hizo la persona fuera de la conversación y que queda en su historial. */
export type Hito = 'lista' | 'descarte' | 'pedido' | 'documento' | 'cubicacion' | 'envio' | 'compra';

export interface Mensaje {
  rol: 'persona' | 'agente' | 'aviso';
  texto: string;
  citas: Array<{ pagina: number; cita: string }>;
  propuestaId: string | null;
  recomendados: Recomendado[];
  /** Materiales que el agente sumó a la lista porque la persona lo pidió. */
  agregados: string[];
  /** Lo que cambió en la lista porque la persona lo pidió. */
  cambios: CambioHecho[];
  /** Lo que pidió cambiar y no se pudo, con el motivo. */
  sinCambiar: string[];
  /** Datos del pedido que el agente anotó en este turno. */
  anotado: CambioPedido | null;
  panel: Panel | null;
  /** Solo en los de rol «aviso». */
  hito: Hito | null;
  /** La persona pidió empezar. La pantalla lo ejecuta al recibir la respuesta, nunca al volver a abrirla. */
  accion: AccionPedido | null;
  /** Cuándo lo avisó el agente por su cuenta; null = es parte de la conversación. */
  avisado: string | null;
  /** Lo que consultó antes de responder. */
  pasos: PasoAgente[];
}

export interface VistaObra {
  id: string;
  nombre: string;
  estado: EstadoObra;
  /** Por qué falló la lectura, si falló. */
  error: string | null;
  creada: string;
  paginas: number;
  ficha: Ficha;
  avance: Avance;
  /** Una por partida, en el mismo orden. */
  cubicaciones: Cubicacion[];
  propuestas: Propuesta[];
  mensajes: Mensaje[];
  /** Datos que la IA informó y no se pudieron comprobar. */
  descartes: string[];
  /** Materiales elegidos. No dependen de la ficha. */
  lista: LineaLista[];
  /** Materiales que la persona no quiere que se le recomienden. */
  descartados: string[];
  pedido: Pedido;
  /** Avance detallado mientras `estado === 'leyendo'`. */
  lecturaProgreso?: ProgresoLectura | null;
  /** Resultado estructurado del análisis por capítulos y auditoría del PDF. */
  analisis?: AnalisisEett | null;
  /** Cubicación medida en los planos DXF. null si no se subieron. */
  planos?: VistaPlanos | null;
  /** Cantidades sacadas del itemizado (Excel). null si no se subió. */
  itemizado?: VistaItemizado | null;
  /** Materiales que pide la especificación, con su cantidad calculada. */
  especificados?: VistaMaterialesEspecificacion;
  /** Licitación de Mercado Público de la que salió la obra. */
  licitacion?: VistaLicitacion | null;
}
