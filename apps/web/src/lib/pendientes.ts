import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { Carga, Usuario, VistaObra } from '@aswo/contracts';
import { api, edicion, ErrorApi, type Edicion } from './api';
import { Cola, type EnEspera } from './cola';
import { borrar, guardar, leerTodo } from './guardado';
import { alCambiarRed, hayInternet } from './red';

interface Base extends EnEspera {
  /** Cuenta que lo hizo: con otra sesión no se envía. */
  quien: string;
  creado: string;
}

/**
 * Lo único que espera internet y sale solo. Pedir a proveedores, aprobar, pagar y cancelar no están
 * aquí a propósito: esas las hace la persona cuando vuelve la señal, viendo los datos de ese momento.
 */
type Contenido =
  | { tipo: 'edicion'; obra: string; op: Edicion; detalle: string }
  | { tipo: 'mensaje'; obra: string; texto: string; antes: number }
  | { tipo: 'pdf'; obra: string; archivo: File }
  | {
      tipo: 'compra';
      obra: null;
      nombre: string;
      pdf: File | null;
      planos: File[];
      mensaje: string | null;
      lista: Carga | null;
      comuna: string | null;
      /** Ya se creó, pero faltó enviar el resto. */
      creada?: string;
    }
  /** Una lista por cruzar con el catálogo. No sale sola: la persona la revisa al abrir la compra. */
  | { tipo: 'revisar'; obra: string; lista: Carga };
export type Pendiente = Base & Contenido;
export type PendienteDe<T extends Pendiente['tipo']> = Extract<Pendiente, { tipo: T }>;

const MAX_ARCHIVO = 20 * 1024 * 1024;
let cache: QueryClient | undefined;
const usuario = () => cache?.getQueryData<Usuario | null>(['sesion'])?.id ?? null;
const otrasPestanas = 'BroadcastChannel' in window ? new BroadcastChannel('aswo-pendientes') : null;
const avisando = async (p: Promise<unknown>) => {
  await p;
  otrasPestanas?.postMessage(null);
};

export const cola: Cola<Pendiente> = new Cola<Pendiente>({
  almacen: {
    todos: () => leerTodo<Pendiente>('pendientes'),
    guardar: (x) => avisando(guardar('pendientes', x.id, x)),
    borrar: (id) => avisando(borrar('pendientes', id)),
  },
  puede: () => hayInternet() && usuario() !== null,
  sale: (x) => x.tipo !== 'revisar' && x.quien === usuario(),
  ejecutar,
  clasificar: (e) => {
    if (!(e instanceof ErrorApi)) return 'falla';
    if (e.estado === 0 || e.estado === 401) return 'corte';
    return e.estado === 409 || e.estado === 429 || e.estado >= 500 ? 'espera' : 'falla';
  },
  explicar: (x, e) => `${nombrar(x)} no se pudo enviar: ${e instanceof Error ? e.message : 'algo falló.'}`,
  turno: async (tarea) => {
    if (!('locks' in navigator)) return tarea();
    await navigator.locks.request('aswo-pendientes', { ifAvailable: true }, async (turno) => {
      if (turno) await tarea();
    });
  },
});

export function nombrar(x: Pendiente): string {
  if (x.tipo === 'edicion') return x.detalle;
  if (x.tipo === 'mensaje') return `El mensaje «${x.texto.slice(0, 60)}»`;
  if (x.tipo === 'pdf') return `La especificación ${x.archivo.name}`;
  return x.tipo === 'compra' ? `La compra nueva «${x.nombre}»` : 'Tu lista';
}

/** `intentos` en 1 = pudo haber llegado antes del corte: se revisa antes de repetirlo. */
export async function dejarPendiente(
  c: Contenido,
  o: { intentos?: number; creado?: string; id?: string } = {},
): Promise<void> {
  const quien = usuario();
  if (!quien) throw new Error('Ingresa a tu cuenta para guardar esto.');
  const archivos = c.tipo === 'pdf' ? [c.archivo] : c.tipo === 'compra' ? [c.pdf, ...c.planos] : [];
  if (archivos.some((a) => a && a.size > MAX_ARCHIVO)) throw new Error('El archivo pesa más de 20 MB.');
  const base: Base = {
    id: o.id ?? crypto.randomUUID(),
    quien,
    creado: o.creado ?? new Date().toISOString(),
    intentos: o.intentos ?? 0,
    tipo: c.tipo,
    obra: c.obra,
    // Dos cosas del mismo milisegundo conservan su orden.
    orden: Math.max(Date.now(), (cola.ver().items.at(-1)?.orden ?? 0) + 1),
  };
  try {
    await cola.guardar({ ...base, ...c });
  } catch {
    throw new Error('Este equipo no pudo guardarlo. Inténtalo de nuevo cuando vuelva internet.');
  }
  // Para que el navegador no lo borre si le falta espacio.
  void navigator.storage?.persist?.();
  if (hayInternet()) void cola.enviar();
}

function mostrar(obra: VistaObra) {
  cache?.setQueryData(['obra', obra.id], obra);
  void cache?.invalidateQueries({ queryKey: ['obras'] });
}

async function ejecutar(x: Pendiente): Promise<void> {
  const repetido = x.intentos > 1;
  if (x.tipo === 'edicion') {
    const obra = await api.editar(x.op);
    // Con otro cambio de la misma compra en camino, esta respuesta ya quedó atrás.
    if (cola.ver().items.filter((i) => i.tipo === 'edicion' && i.obra === x.obra).length === 1) mostrar(obra);
  } else if (x.tipo === 'mensaje') {
    if (repetido) {
      const obra = await api.obra(x.obra);
      if (obra.mensajes.slice(x.antes).some((m) => m.rol === 'persona' && m.texto === x.texto)) return mostrar(obra);
    }
    mostrar(await api.conversar(x.obra, x.texto));
    void cache?.invalidateQueries({ queryKey: ['cotizaciones', x.obra] });
  } else if (x.tipo === 'pdf') {
    try {
      mostrar(await api.subirDocumento(x.obra, x.archivo));
    } catch (e) {
      if (!(repetido && e instanceof ErrorApi && /ya tiene documento/.test(e.message))) throw e;
      void cache?.invalidateQueries({ queryKey: ['obra', x.obra] });
    }
  } else if (x.tipo === 'compra') {
    await crear(x, repetido);
  }
}

async function crear(x: PendienteDe<'compra'>, repetido: boolean) {
  let id = x.creada;
  if (!id && repetido) {
    // El reloj de este equipo puede estar corrido.
    const desde = Date.parse(x.creado) - 5 * 60_000;
    id = (await api.obras()).find((o) => o.nombre === x.nombre && Date.parse(o.creada) >= desde)?.id;
  }
  id ??= (await api.crearObra(x.nombre, x.pdf)).id;
  if (!x.creada) {
    await cola.guardar({ ...x, creada: id });
    if (x.planos.length) {
      await api.subirPlanos(id, x.planos).catch((e: unknown) => {
        const motivo = e instanceof Error ? e.message : 'algo falló.';
        cola.fallar(`Los planos de «${x.nombre}» no se pudieron subir: ${motivo} Súbelos de nuevo en la compra.`);
      });
    }
  }
  if (x.comuna) await api.editar(edicion.pedido(id, { comuna: x.comuna }));
  // Con el id de esta compra: si se corta aquí, la próxima vuelta no los duplica.
  if (x.mensaje) {
    await dejarPendiente({ tipo: 'mensaje', obra: id, texto: x.mensaje, antes: 0 }, { id: `${x.id}-mensaje` });
  }
  if (x.lista) await dejarPendiente({ tipo: 'revisar', obra: id, lista: x.lista }, { id: `${x.id}-lista` });
  mostrar(await api.obra(id));
}

const esEdicionDe = (obra: string) => (x: Pendiente) =>
  x.tipo === 'edicion' && x.obra === obra && x.quien === usuario();

/** Antes de pedir la compra al servidor salen sus cambios: si no, la respuesta los borraría de la pantalla. */
export const edicionesAlDia = (obra: string) => cola.alDia(esEdicionDe(obra));
export const hayEdiciones = (obra: string) => cola.ver().items.some(esEdicionDe(obra));

export async function iniciarPendientes(c: QueryClient) {
  cache = c;
  try {
    await cola.cargar();
  } catch (e) {
    console.warn('No se pudo leer lo pendiente de este equipo', e);
  }
  alCambiarRed(() => {
    if (hayInternet()) void cola.enviar();
  });
  if (otrasPestanas) {
    otrasPestanas.onmessage = () => {
      const antes = cola.ver().items.length;
      void cola
        .cargar()
        .then(() => {
          if (cola.ver().items.length < antes) void c.invalidateQueries({ queryKey: ['obra'] });
        })
        .catch(() => undefined);
    };
  }
  void cola.enviar();
}

/** Al entrar con otra cuenta, o al salir, lo de la anterior no se queda en el equipo. */
export async function soloDe(quien: string | null) {
  for (const x of cola.ver().items) if (x.quien !== quien) await cola.quitar(x.id).catch(() => undefined);
}

export const usePendientes = () => useSyncExternalStore(cola.suscribir, cola.ver);

/** Los de una compra, de un tipo. Las compras nuevas todavía no tienen una: obra null. */
export function usePendientesDe<T extends Pendiente['tipo']>(tipo: T, obra: string | null): Array<PendienteDe<T>> {
  return usePendientes().items.filter((x): x is PendienteDe<T> => x.tipo === tipo && x.obra === obra);
}
