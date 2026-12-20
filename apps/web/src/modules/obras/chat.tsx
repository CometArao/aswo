import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  LoaderCircle,
  MapPin,
  Paperclip,
  Plus,
  Search,
  SendHorizontal,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  faltaEnPedido,
  FORMAS_PAGO,
  type AgenteEnCurso,
  type CambioHecho,
  type Campo,
  type CambioPedido,
  type Carga,
  type Decision,
  type Mensaje,
  type Panel,
  type Producto,
  type Propuesta,
  type Recomendado,
  type VistaObra,
} from '@aswo/contracts';
import { api, CANCELADO } from '../../lib/api';
import { BotonEscuchar, BotonMicrofono, callarAgente, useRespuestasConVoz, useVozDisponible } from './voz';
import { cola, dejarPendiente, usePendientes, usePendientesDe } from '../../lib/pendientes';
import { hayInternet, useInternet } from '../../lib/red';
import { leerPlanilla, TIPOS_PLANILLA } from '../../lib/planilla';
import { dia, numero, pesos } from '../../ui/formato';
import { Mascota, TextoHablado, useHabla } from '../../ui/mascota';
import { Aviso, Boton, CAJA } from '../../ui/piezas';
import { DetalleProducto, FotoProducto, InsigniaTienda } from '../catalogo/buscador';
import { deProducto } from '../cotizaciones/lista';
import { cuando } from '../cotizaciones/solicitud';
import { listaPegada } from './carga';
import { claveCotizaciones, conEspecificacion, type Lugar, type Paso } from './flujo';
import { clavePedir } from './pedido';
import { pasosEjecutados, pasosEnCurso, type IconoPaso } from './pensamiento';
import { Parecido } from './parecidos';
import { Descartados, useSugeridos } from './sugeridos';
import { useCambiarObra, useLista, usePedido, useSubirPdf } from './usar-obra';

/** Mensajes escritos en el inicio, por obra: salen al abrir la conversación. */
export const porEnviar = new Map<string, string>();

export const claveConversar = (obra: string) => ['conversar', obra];

const DE_PERSONA: Mensaje = {
  rol: 'persona',
  texto: '',
  citas: [],
  propuestaId: null,
  recomendados: [],
  agregados: [],
  cambios: [],
  sinCambiar: [],
  anotado: null,
  panel: null,
  hito: null,
  accion: null,
  avisado: null,
  pasos: [],
};
const VER: Record<Panel, string> = {
  materiales: 'Ver materiales',
  especificacion: 'Ver especificación',
  pedido: 'Ver pedido',
  ofertas: 'Ver ofertas',
  compra: 'Ver compra',
};

const ICONOS_PASO: Record<IconoPaso, typeof Sparkles> = {
  alcance: ShieldAlert,
  catalogo: Search,
  ubicacion: MapPin,
  calculo: Calculator,
  documento: FileText,
  compra: ShoppingBag,
  validar: ShieldCheck,
};

/** Lo que dice la persona para cortar una respuesta en curso. */
const PIDE_CANCELAR = /\b(cancel\w*|det[eé]n\w*|para|parar|alto|olv[ií]dalo|me equivoqu[eé]|espera|stop)\b/i;

/** La línea de pensamiento: lo que el agente va haciendo de verdad mientras prepara la respuesta. */
function LineaPensamiento({ obra, mensaje, cancelar }: { obra: VistaObra; mensaje: string; cancelar?: () => void }) {
  const { data } = useQuery({
    queryKey: ['pasos', obra.id],
    queryFn: () => api.pasos(obra.id),
    refetchInterval: 1000,
    // Los de la respuesta anterior no sirven para esta.
    gcTime: 0,
  });
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  // Entre que el servidor termina y llega la respuesta ya no informa nada: se queda en lo último que se supo.
  const [ultimo, setUltimo] = useState<AgenteEnCurso | null>(null);
  const enCurso = data?.enCurso ?? null;
  if (enCurso && enCurso !== ultimo) setUltimo(enCurso);
  const pasos = pasosEnCurso(obra, mensaje, enCurso ?? ultimo);
  const ahora = pasos.at(-1);
  return (
    <li className="anim-burbuja mr-4 rounded-2xl rounded-bl-sm border border-borde bg-white p-3.5 text-sm shadow-xs sm:mr-6">
      <div className="mb-3 flex items-center gap-2.5">
        <Mascota animo="piensa" className="h-10 w-10" />
        <p className="flex-1 font-semibold">Línea de pensamiento</p>
        <span className="rounded-full bg-suave px-2 py-0.5 text-[11px] font-semibold text-tenue tabular-nums ring-1 ring-borde/80" aria-hidden>
          {segundos}s
        </span>
        {cancelar ? (
          <button
            type="button"
            onClick={cancelar}
            title="Cancelar: no hago nada con este mensaje"
            className="flex min-h-9 items-center gap-1.5 rounded-full border border-borde px-3 text-xs font-semibold text-tenue hover:border-red-300 hover:bg-red-50 hover:text-red-700"
          >
            <Square size={12} className="fill-current" aria-hidden /> Cancelar
          </button>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {ahora?.titulo}
      </p>
      <ol className="pl-2.5">
        {pasos.map((p, i) => (
          <li key={i} className="anim-entrar relative flex items-start gap-2.5 pb-3 last:pb-0">
            {i < pasos.length - 1 ? (
              <span
                aria-hidden
                className={`absolute top-6 bottom-0 left-[9px] w-px bg-emerald-300`}
              />
            ) : null}
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                p.hecho ? 'bg-emerald-600 text-white' : 'bg-marca text-white'
              }`}
            >
              {p.hecho ? (
                <Check size={12} className="anim-escala" aria-label="Listo" />
              ) : (
                <LoaderCircle size={12} className="animate-spin" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1 break-words">
              <p className={p.hecho ? 'text-texto' : 'font-semibold text-marca'}>{p.titulo}</p>
              <p className="text-xs text-tenue">{p.detalle}</p>
            </div>
          </li>
        ))}
      </ol>
    </li>
  );
}

/** Resumen colapsable de los pasos reales que ejecutó el agente en una respuesta. */
function ProcesoAgente({ m, tienePropuesta }: { m: Mensaje; tienePropuesta: boolean }) {
  const pasos = pasosEjecutados(m, tienePropuesta);
  if (!pasos.length) return null;

  return (
    <details className="group mb-1.5 rounded-xl border border-borde/80 bg-suave/70 text-xs">
      <summary className="flex list-none items-center gap-1.5 px-2.5 py-1.5 font-medium text-tenue hover:text-marca">
        <Sparkles size={12} className="shrink-0 text-acento-texto" aria-hidden />
        <span className="flex-1">
          Proceso del agente · {pasos.length} {pasos.length === 1 ? 'paso' : 'pasos'}
        </span>
        <ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <ol className="space-y-2 border-t border-borde/70 px-3 py-2.5 text-texto">
        {pasos.map((p, i) => {
          const Icono = ICONOS_PASO[p.icono];
          return (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <Check size={10} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-medium text-marca">
                  <span>{p.titulo}</span>
                  <span className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 text-[10px] font-semibold text-tenue ring-1 ring-borde/70">
                    <Icono size={9} aria-hidden />
                    {p.etiqueta}
                  </span>
                </p>
                <p className="text-[11px] break-words text-tenue">{p.detalle}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

const CAMPOS: Record<string, Campo> = { ...CAMPOS_OBRA, ...CAMPOS_PARTIDA };
const RESULTADO = { aceptada: 'Aceptada', rechazada: 'Rechazada', con_cambios: 'Pediste cambios' };

function TarjetaPropuesta({ obra, p }: { obra: string; p: Propuesta }) {
  const [comentando, setComentando] = useState(false);
  const responder = useCambiarObra(obra, (d: Decision) => api.responder(obra, p.id, d));
  const valor = typeof p.valor === 'number' ? p.valor.toLocaleString('es-CL') : p.valor;
  return (
    <div className="mt-2 rounded-xl border-2 border-acento bg-white p-3 text-sm">
      <p className="text-xs font-semibold text-tenue">
        {p.borrar ? 'Quitar partidas de la ficha' : `${p.partida ? `Partida ${p.partida} · ` : ''}${CAMPOS[p.campo]?.nombre ?? p.campo}`}
      </p>
      <p className="font-bold break-words">
        {valor} {p.unidad}
      </p>
      <p className="mt-2">
        <strong>Por qué:</strong> {p.motivo}
      </p>
      <p>
        <strong>Qué cambia:</strong> {p.efecto}
      </p>
      {p.estado !== 'pendiente' ? (
        <p className="mt-2 font-semibold text-tenue">
          {p.borrar ? (p.estado === 'aceptada' ? 'Partidas quitadas.' : 'No se quitaron.') : RESULTADO[p.estado]}
        </p>
      ) : p.borrar ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Boton estilo="marca" cargando={responder.isPending} onClick={() => responder.mutate({ decision: 'aceptar' })}>
            Quitar {p.borrar.length === 1 ? 'la partida' : `${p.borrar.length} partidas`}
          </Boton>
          <Boton estilo="borde" disabled={responder.isPending} onClick={() => responder.mutate({ decision: 'rechazar' })}>
            No quitar
          </Boton>
        </div>
      ) : comentando ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const comentario = String(new FormData(e.currentTarget).get('comentario'));
            responder.mutate({ decision: 'pedir_cambios', comentario });
          }}
        >
          <textarea
            name="comentario"
            aria-label="Qué cambiarías"
            placeholder="¿Qué cambiarías?"
            rows={2}
            maxLength={1000}
            required
            autoFocus
            className={`${CAJA} py-2`}
          />
          <div className="flex gap-2">
            <Boton type="submit" estilo="marca" cargando={responder.isPending}>
              Enviar
            </Boton>
            <Boton estilo="borde" onClick={() => setComentando(false)}>
              Volver
            </Boton>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Boton cargando={responder.isPending} onClick={() => responder.mutate({ decision: 'aceptar' })}>
            Aceptar
          </Boton>
          <Boton estilo="borde" disabled={responder.isPending} onClick={() => setComentando(true)}>
            Pedir cambios
          </Boton>
          <Boton
            estilo="borde"
            disabled={responder.isPending}
            onClick={() => responder.mutate({ decision: 'rechazar' })}
          >
            Rechazar
          </Boton>
        </div>
      )}
      <div className="mt-2 empty:hidden">
        <Aviso error={responder.error} />
      </div>
    </div>
  );
}

/** El agente sugiere en una lista compacta y colapsable; la persona despliega si quiere comparar opciones. */
function Recomendados({ obra, recomendados: todos }: { obra: VistaObra; recomendados: Recomendado[] }) {
  const { agregar, error, tiene, visibles, descartados, descartar, devolver, faltan, sugerida, enLista, agregarTodos } =
    useSugeridos(obra, todos);
  const recomendados = visibles;
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set(todos.length === 1 ? [todos[0]!.nombre] : []));
  const [viendo, setViendo] = useState<{ p: Producto; cantidadSugerida: number } | null>(null);

  const agregados = recomendados.length - faltan.length;
  const todosAbiertos = recomendados.length > 0 && recomendados.every((r) => abiertos.has(r.nombre));

  const alternar = (nombre: string) =>
    setAbiertos((prev) => {
      const next = new Set(prev);
      if (!next.delete(nombre)) next.add(nombre);
      return next;
    });
  const alternarTodos = () =>
    setAbiertos(todosAbiertos ? new Set() : new Set(recomendados.map((r) => r.nombre)));

  return (
    <div className="mt-2 space-y-2">
      <div className="overflow-hidden rounded-2xl border border-borde bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde/80 bg-suave/80 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-marca">
              {recomendados.length} {recomendados.length === 1 ? 'material sugerido' : 'materiales sugeridos'}
            </p>
            <p className="text-[11px] text-tenue">
              {faltan.length === 0
                ? 'Todos en tu lista'
                : agregados > 0
                  ? `${agregados} de ${recomendados.length} en tu lista`
                  : 'Toca uno para comparar opciones'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {recomendados.length > 1 ? (
              <button
                type="button"
                onClick={alternarTodos}
                className="min-h-8 rounded-lg px-2 text-xs font-semibold text-tenue transition-colors hover:bg-white hover:text-marca"
              >
                {todosAbiertos ? 'Contraer' : 'Expandir'}
              </button>
            ) : null}
            {faltan.length > 0 ? (
              <button
                type="button"
                onClick={agregarTodos}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-acento px-2.5 text-xs font-semibold text-marca shadow-2xs transition-colors hover:bg-acento-claro"
              >
                <Plus size={14} aria-hidden />
                {faltan.length === recomendados.length ? 'Agregar todo' : `Agregar ${faltan.length}`}
              </button>
            ) : null}
          </div>
        </div>

        <ul className="divide-y divide-borde/80">
          {recomendados.map((r, i) => {
            const abierto = abiertos.has(r.nombre);
            const elegida = r.opciones.find((p) => enLista(p.id) > 0);
            const enMiLista = tiene(r);
            const portada = elegida ?? r.opciones.find((p) => p.imagen) ?? r.opciones[0];
            const precios = r.opciones.map((p) => p.precio).filter((x): x is number => x !== null);
            const minPrecio = precios.length ? Math.min(...precios) : null;

            return (
              <li key={i} className="text-sm">
                <div className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-suave/50">
                  <button
                    type="button"
                    onClick={() => alternar(r.nombre)}
                    aria-expanded={abierto}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <FotoProducto
                      url={portada?.imagen}
                      alt={r.nombre}
                      tamano="chico"
                      className="!h-10 !w-10 !rounded-lg !p-1"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-marca">
                        {r.nombre}
                        {r.cantidad ? <span className="font-normal text-tenue"> · {numero(r.cantidad)}</span> : null}
                      </p>
                      <p className="truncate text-xs text-tenue">
                        {enMiLista ? (
                          <span className="font-medium text-emerald-700">
                            En tu lista{r.opciones.length > 1 ? ` · ${r.opciones.length} opciones` : ''}
                          </span>
                        ) : r.opciones.length ? (
                          <>
                            {minPrecio !== null ? `Desde ${pesos(minPrecio)} · ` : ''}
                            {r.opciones.length} {r.opciones.length === 1 ? 'opción' : 'opciones'}
                          </>
                        ) : r.parecido ? (
                          'No está tal cual · hay uno parecido'
                        ) : (
                          'No disponible por ahora'
                        )}
                      </p>
                    </div>
                  </button>

                  {enMiLista ? (
                    <span
                      title="Ya está en tu lista"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80"
                    >
                      <Check size={13} aria-hidden />
                      <span className="hidden @[22rem]:inline">Listo</span>
                    </span>
                  ) : !r.opciones.length ? null : (
                    <button
                      type="button"
                      onClick={() => agregar(sugerida(r))}
                      aria-label={`Agregar ${r.nombre} a mi lista`}
                      title="Agregar opción principal"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-borde bg-white px-2 text-xs font-semibold text-marca transition-colors hover:border-marca hover:bg-suave"
                    >
                      <Plus size={14} aria-hidden />
                      <span className="hidden @[22rem]:inline">Sumar</span>
                    </button>
                  )}
                  {enMiLista ? null : (
                    <button
                      type="button"
                      onClick={() => descartar(r.nombre)}
                      aria-label={`No necesito ${r.nombre}`}
                      title="No lo necesito"
                      className="-mr-1.5 flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                    >
                      <X size={15} aria-hidden />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => alternar(r.nombre)}
                    aria-label={abierto ? `Contraer ${r.nombre}` : `Ver opciones de ${r.nombre}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                  >
                    <ChevronDown
                      size={16}
                      className={`transition-transform duration-150 ${abierto ? 'rotate-180' : ''}`}
                      aria-hidden
                    />
                  </button>
                </div>

                {abierto ? (
                  <div className="space-y-2 border-t border-borde/60 bg-suave/40 px-3 py-2.5">
                    <p className="text-xs leading-relaxed text-tenue">{r.motivo}</p>
                    {r.opciones.length ? (
                      <ul className="space-y-1.5">
                        {r.opciones.map((p) => {
                          const cant = enLista(p.id);
                          return (
                            <li
                              key={p.id}
                              className={`flex items-center gap-2.5 rounded-xl border bg-white p-2 text-xs transition-colors ${
                                cant ? 'border-marca ring-1 ring-marca/10' : 'border-borde/80 hover:border-marca/35'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setViendo({ p, cantidadSugerida: r.cantidad ?? 1 })}
                                aria-label={`Revisar ${p.nombre}`}
                                className="shrink-0"
                              >
                                <FotoProducto
                                  url={p.imagen}
                                  alt={p.nombre}
                                  tamano="chico"
                                  className="!h-12 !w-12 !rounded-lg !p-1"
                                />
                              </button>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => setViendo({ p, cantidadSugerida: r.cantidad ?? 1 })}
                                  className="line-clamp-2 text-left font-semibold leading-snug text-marca hover:underline"
                                >
                                  {p.nombre}
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <InsigniaTienda tienda={p.tienda} />
                                  {p.precio ? (
                                    <strong className="text-xs font-bold text-marca">{pesos(p.precio)}</strong>
                                  ) : (
                                    <span className="text-[11px] text-tenue">Sin precio</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setViendo({ p, cantidadSugerida: r.cantidad ?? 1 })}
                                  aria-label={`Ver detalle de ${p.nombre}`}
                                  title="Ver detalle"
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => agregar(deProducto(p, cant ? 1 : (r.cantidad ?? 1)))}
                                  aria-label={cant ? `Sumar otro ${p.nombre}` : `Agregar ${p.nombre}`}
                                  className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                                    cant
                                      ? 'bg-marca text-white hover:bg-marca-claro'
                                      : 'border border-borde bg-white text-marca hover:border-marca hover:bg-suave'
                                  }`}
                                >
                                  {cant ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
                                  {cant ? numero(cant) : 'Sumar'}
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      r.parecido && !enMiLista && enLista(r.parecido.producto.id) === 0 ? (
                        <div className="space-y-2 rounded-xl border border-borde bg-white p-2.5 text-xs">
                          <p className="text-tenue">No está tal cual en el catálogo. Este es el más parecido:</p>
                          <Parecido producto={r.parecido.producto} coincide={r.parecido.coincide} falta={r.parecido.falta} />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                agregar({ ...deProducto(r.parecido!.producto, r.cantidad ?? 1), nota: `Pedido: ${r.nombre}`.slice(0, 1000) })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-marca px-2.5 font-semibold text-white hover:bg-marca-claro"
                            >
                              <Check size={13} aria-hidden />
                              Usar este
                            </button>
                            <button
                              type="button"
                              onClick={() => descartar(r.nombre)}
                              className="inline-flex h-8 items-center rounded-lg border border-borde px-2.5 font-semibold text-tenue hover:bg-suave"
                            >
                              No me sirve
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-borde bg-white px-3 py-2 text-xs">
                          <span className="text-tenue">
                            Por ahora no fue posible con este material: no encontré «{r.nombre}» ni algo parecido en el catálogo.
                          </span>
                          {!enMiLista ? (
                            <button
                              type="button"
                              onClick={() => agregar(sugerida(r))}
                              className="min-h-8 font-semibold text-marca underline underline-offset-2"
                            >
                              Pedirlo igual a los proveedores
                            </button>
                          ) : null}
                        </div>
                      )
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <Aviso error={error} />
      <Descartados lista={descartados} devolver={devolver} />
      {viendo ? (
        <DetalleProducto
          p={viendo.p}
          cantidad={enLista(viendo.p.id)}
          agregar={() =>
            agregar(deProducto(viendo.p, enLista(viendo.p.id) ? 1 : viendo.cantidadSugerida))
          }
          cerrar={() => setViendo(null)}
        />
      ) : null}
    </div>
  );
}

function Burbuja({
  m,
  obra,
  ultimo = false,
  nuevo = false,
  mostrar,
}: {
  m: Mensaje;
  obra: VistaObra;
  ultimo?: boolean;
  /** Llegó con la conversación abierta: la mascota lo dice. */
  nuevo?: boolean;
  mostrar: (panel: Panel) => void;
}) {
  const habla = useHabla(nuevo && m.rol === 'agente' ? m.texto : null);
  if (m.hito) {
    return (
      <li className="anim-burbuja flex items-start gap-2 text-xs text-tenue">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <Check size={12} aria-hidden />
        </span>
        <p className="min-w-0 flex-1 pt-0.5 leading-relaxed break-words">
          {m.texto}{' '}
          {m.panel ? (
            <button
              type="button"
              onClick={() => mostrar(m.panel!)}
              aria-label={VER[m.panel]}
              className="font-semibold text-marca underline underline-offset-2"
            >
              Ver
            </button>
          ) : null}
        </p>
      </li>
    );
  }
  if (m.rol === 'aviso') return <li className="text-center text-xs text-tenue">{m.texto}</li>;
  if (m.rol === 'persona') {
    return (
      <li className="anim-burbuja ml-6 w-fit self-end rounded-2xl rounded-br-sm bg-marca px-3.5 py-2.5 text-sm break-words whitespace-pre-line text-white shadow-2xs sm:ml-10">
        {m.texto}
      </li>
    );
  }
  const propuesta = obra.propuestas.find((p) => p.id === m.propuestaId);
  return (
    <li className={`anim-burbuja ${m.recomendados.length ? '' : 'mr-4 sm:mr-6'}`} data-ultimo={ultimo || undefined}>
      {m.avisado ? (
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-acento-texto">
          <BellRing size={13} aria-hidden />
          Te avisa el agente · {cuando(m.avisado)}
        </p>
      ) : (
        <ProcesoAgente m={m} tienePropuesta={Boolean(propuesta)} />
      )}
      <div className="flex items-end gap-2">
        <Mascota animo={habla ? 'habla' : ultimo ? 'quieta' : null} />
        <div
          className={`w-fit min-w-0 rounded-2xl rounded-bl-sm border px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-line text-marca ${
            m.avisado ? 'border-acento bg-acento-fondo' : 'border-borde/70 bg-fondo/80'
          }`}
        >
          {nuevo ? <TextoHablado texto={m.texto} /> : m.texto}
          {m.citas.map((c, i) => (
            <blockquote key={i} className="mt-2 border-l-2 border-acento pl-2 text-xs text-tenue">
              Página {c.pagina}: {c.cita}
            </blockquote>
          ))}
        </div>
      </div>
      {m.anotado ? <Anotado datos={m.anotado} /> : null}
      {m.cambios.length || m.sinCambiar.length ? (
        <Cambiado obra={obra} cambios={m.cambios} sinCambiar={m.sinCambiar} ultimo={ultimo} />
      ) : null}
      {m.agregados.length ? (
        <p className="mt-2 w-fit rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <strong>Agregado a tu lista:</strong> {m.agregados.join(', ')}. Puedes cambiar cantidades o quitarlos en
          Materiales.
        </p>
      ) : null}
      {propuesta ? <TarjetaPropuesta obra={obra.id} p={propuesta} /> : null}
      {m.recomendados.length ? <Recomendados obra={obra} recomendados={m.recomendados} /> : null}
      {m.panel ? (
        <button
          type="button"
          onClick={() => mostrar(m.panel!)}
          className="mt-1 min-h-11 text-sm font-semibold underline underline-offset-2 md:hidden"
        >
          {VER[m.panel]}
        </button>
      ) : null}
    </li>
  );
}

const VISIBLES = 6;

/** Lo que el agente cambió en la lista porque se lo pidieron. Se puede deshacer mientras siga tal cual. */
function Cambiado({
  obra,
  cambios,
  sinCambiar,
  ultimo,
}: {
  obra: VistaObra;
  cambios: CambioHecho[];
  sinCambiar: string[];
  ultimo: boolean;
}) {
  const { guardar, quitar, error } = useLista(obra.id);
  const enLista = new Map(obra.lista.map((l) => [l.clave, l]));
  const vigente = cambios.every(({ antes, despues }) =>
    despues ? enLista.get(despues.clave)?.cantidad === despues.cantidad : !enLista.has(antes.clave),
  );
  const deshacer = () => {
    for (const { antes, despues } of cambios) if (despues && despues.clave !== antes.clave) quitar(despues.clave);
    guardar(...cambios.map((c) => c.antes));
  };
  return (
    <div className="mt-2 w-fit max-w-full rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
      {cambios.length ? <p className="font-bold">Cambié tu lista</p> : null}
      <ul className="space-y-0.5">
        {cambios.slice(0, VISIBLES).map(({ antes, despues }) => (
          <li key={antes.clave} className="break-words">
            {!despues ? (
              <>
                Quité <strong>{antes.nombre}</strong>
              </>
            ) : despues.clave === antes.clave ? (
              <>
                <strong>{antes.nombre}</strong>: {numero(antes.cantidad)} → {numero(despues.cantidad)} {despues.unidad}
              </>
            ) : (
              <>
                {antes.nombre} → <strong>{despues.nombre}</strong> ({numero(despues.cantidad)} {despues.unidad})
              </>
            )}
          </li>
        ))}
        {cambios.length > VISIBLES ? <li>y {cambios.length - VISIBLES} más</li> : null}
        {sinCambiar.map((t) => (
          <li key={t} className="text-acento-texto">
            {t}
          </li>
        ))}
      </ul>
      <Aviso error={error} />
      {ultimo && cambios.length && vigente ? (
        <button
          type="button"
          onClick={deshacer}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-2 md:min-h-8"
        >
          <Undo2 size={13} aria-hidden />
          Deshacer
        </button>
      ) : null}
    </div>
  );
}

const NOMBRE_DATO = { comuna: 'Comuna', calle: 'Dirección', despacho: 'Entrega', fecha: 'Fecha', pago: 'Pago' } as const;

/** Lo que el agente entendió del pedido, para que la persona lo confirme de un vistazo. */
function Anotado({ datos }: { datos: CambioPedido }) {
  const texto = (clave: string, valor: unknown) =>
    clave === 'despacho'
      ? valor
        ? 'Con despacho'
        : 'Retiro en tienda'
      : clave === 'fecha'
        ? dia(String(valor))
        : clave === 'pago'
          ? FORMAS_PAGO[valor as keyof typeof FORMAS_PAGO]
          : String(valor);
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5 text-xs" aria-label="Anotado en tu pedido">
      {Object.entries(datos).map(([clave, valor]) => (
        <li key={clave} className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
          {NOMBRE_DATO[clave as keyof CambioPedido]}: <strong>{texto(clave, valor)}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Caja para escribir. La voz usa este mismo `enviar`: lo dictado pasa por las mismas reglas. */
function Compositor({
  enviar,
  adjuntar,
  ocupado,
  ayuda,
  voz,
}: {
  /** Micrófono y botón para escuchar las respuestas; null si el servidor no tiene voz. */
  voz: React.ReactNode;
  /** Si falla, la persona no pierde lo que escribió. */
  enviar: (texto: string) => Promise<unknown>;
  adjuntar: (archivo: File) => void;
  ocupado: boolean;
  ayuda: string;
}) {
  const [texto, setTexto] = useState('');
  const mandar = () => {
    const t = texto.trim();
    if (!t || ocupado) return;
    setTexto('');
    enviar(t).catch(() => setTexto((nuevo) => nuevo || t));
  };
  return (
    <form
      className="flex items-end gap-1 rounded-2xl border border-borde bg-white p-1.5 focus-within:border-marca"
      onSubmit={(e) => {
        e.preventDefault();
        mandar();
      }}
    >
      <label
        title="Adjuntar una lista o una especificación técnica"
        className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-tenue hover:bg-suave hover:text-marca has-focus-visible:outline-3 has-focus-visible:outline-acento"
      >
        <Paperclip size={20} aria-hidden />
        <span className="sr-only">Adjuntar Excel, CSV o PDF</span>
        <input
          type="file"
          accept={`application/pdf,${TIPOS_PLANILLA}`}
          className="sr-only"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = '';
            if (archivo) adjuntar(archivo);
          }}
        />
      </label>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            mandar();
          }
        }}
        rows={1}
        // Una lista pegada puede ser larga: se carga aparte, sin pasar por la IA.
        maxLength={20_000}
        aria-label="Mensaje para el agente"
        placeholder={ayuda}
        className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base outline-none placeholder:text-tenue sm:text-sm"
      />
      {texto.trim() ? null : voz}
      <Boton type="submit" disabled={!texto.trim() || ocupado} aria-label="Enviar" className="w-11 rounded-xl px-0">
        <SendHorizontal size={18} />
      </Boton>
    </form>
  );
}

/** Lo que toca ahora según la pantalla en que está la persona, con las opciones para avanzar. */
function LoQueSigue({
  obra,
  paso,
  lugar,
  accion,
  breve,
  preguntar,
  mostrar,
}: {
  obra: VistaObra;
  paso: Paso;
  lugar: Lugar;
  /** Lo que el agente acaba de preguntar. */
  accion: Mensaje['accion'];
  /** El agente acaba de contestar sobre esta pantalla: van solo los botones, sin un segundo texto. */
  breve: boolean;
  preguntar: (mensaje: string) => void;
  mostrar: (panel: Panel, recomendar?: boolean) => void;
}) {
  const { cambiar, error } = usePedido(obra.id);
  const pidiendo = useIsMutating({ mutationKey: clavePedir(obra.id) }) > 0;
  const recomendar = Boolean(paso.recomendar);
  // Al lado ya está lo que toca: un botón para ir allá no haría nada.
  const aqui = paso.panel === lugar.panel && recomendar === lugar.recomendar;
  const { pedido: p } = obra;
  const texto =
    aqui && recomendar
      ? `Aquí está mi recomendación para ${p.comuna}, ${p.fecha ? `para el ${dia(p.fecha)}` : 'lo antes posible'} y ${
          p.pago === 'credito' ? 'a crédito' : 'al contado'
        }. Revisa a quién se lo pido y, si te parece, dime «empieza».`
      : paso.texto;
  const habla = useHabla(breve ? null : texto);
  const otras = [
    aqui && recomendar ? { texto: 'Cambiar los datos', panel: 'pedido' as const } : null,
    paso.panel === 'pedido' && lugar.panel !== 'materiales' ? { texto: 'Agregar materiales', panel: 'materiales' as const } : null,
    paso.panel === 'ofertas' && lugar.panel !== 'pedido' ? { texto: 'Ver el pedido', panel: 'pedido' as const } : null,
  ].filter((x) => x !== null);
  if (pidiendo) {
    return (
      <li className="anim-burbuja flex items-center gap-2 text-xs text-tenue sm:pl-11">
        <LoaderCircle size={14} className="shrink-0 animate-spin" aria-hidden />
        Enviando a los proveedores. No cierres esta página.
      </li>
    );
  }
  if (accion === 'confirmar_cancelar') {
    return (
      <li className="anim-burbuja flex flex-wrap gap-2 sm:pl-11">
        <Boton onClick={() => preguntar('Sí, cancela')}>Sí, cancelar</Boton>
        <Boton estilo="borde" onClick={() => preguntar('No, déjalo')}>
          No, déjalo
        </Boton>
      </li>
    );
  }
  return (
    <li
      className={`anim-burbuja space-y-2.5 text-sm ${
        breve ? 'sm:pl-11' : 'mr-4 rounded-2xl border border-acento bg-acento-fondo p-3.5 shadow-xs sm:mr-6'
      }`}
    >
      {breve ? null : (
        <div className="flex items-start gap-2.5">
          <Mascota animo={habla ? 'habla' : 'quieta'} className="h-11 w-11" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold text-acento-texto">Lo que sigue</p>
            <p className="break-words">
              <TextoHablado key={texto} texto={texto} />
            </p>
          </div>
        </div>
      )}
      {paso.faltaPago ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Forma de pago">
          <span className="text-xs text-tenue">¿Cómo pagas?</span>
          {(['contado', 'credito'] as const).map((pago) => (
            <Boton key={pago} estilo="borde" onClick={() => cambiar({ pago })}>
              {FORMAS_PAGO[pago]}
            </Boton>
          ))}
        </div>
      ) : null}
      <Aviso error={error} />
      <div className="flex flex-wrap gap-2 empty:hidden">
        {aqui && recomendar ? <Boton onClick={() => preguntar('Sí, empieza')}>Sí, empezar</Boton> : null}
        {/* En celular el panel está en otra pestaña: ahí el botón siempre sirve. */}
        <Boton
          estilo={aqui && recomendar ? 'borde' : 'principal'}
          className={aqui ? 'md:hidden' : ''}
          onClick={() => mostrar(paso.panel, recomendar)}
        >
          {paso.boton}
        </Boton>
        {obra.lista.length && (lugar.panel === 'materiales' || paso.panel === 'materiales') ? (
          <Boton estilo="borde" onClick={() => preguntar('¿Qué me falta según lo que ya tengo en la lista?')}>
            ¿Qué me falta?
          </Boton>
        ) : null}
        {otras.map((o) => (
          <Boton key={o.panel} estilo="borde" onClick={() => mostrar(o.panel)}>
            {o.texto}
          </Boton>
        ))}
      </div>
    </li>
  );
}

const MAX_MENSAJE = 2000;

/** La conversación: desde aquí se maneja toda la compra. Los resultados se ven al lado. */
export function Chat({
  obra,
  paso,
  lugar,
  visible,
  mostrar,
  empezar,
  cargar,
}: {
  obra: VistaObra;
  paso: Paso | null;
  lugar: Lugar;
  /** En celular se ve la conversación o los resultados. */
  visible: boolean;
  mostrar: (panel: Panel, recomendar?: boolean) => void;
  /** Envía lo que muestra la recomendación: solo cuando la persona lo ordena. */
  empezar: () => void;
  cargar: (carga: Carga | null) => void;
}) {
  const cache = useQueryClient();
  const fin = useRef<HTMLLIElement>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const mutationKey = claveConversar(obra.id);
  const hayVoz = useVozDisponible();
  const escuchar = useRespuestasConVoz(setProblema);
  /** Para cortar la respuesta en curso si la persona se equivocó. */
  const control = useRef<AbortController | null>(null);
  const cancelada = useRef(false);
  const [cancelado, setCancelado] = useState(false);
  const conversar = useMutation({
    mutationKey,
    mutationFn: (mensaje: string) => {
      cancelada.current = false;
      control.current = new AbortController();
      return api.conversar(obra.id, mensaje, lugar.recomendar, { viendo: lugar.panel, sigue: paso?.panel ?? 'materiales' }, control.current.signal);
    },
    onSuccess: (nueva) => {
      cache.setQueryData(['obra', obra.id], nueva);
      // Cancelada: el servidor no guardó nada, así que no hay respuesta que decir ni pantalla a la que ir.
      if (cancelada.current) return;
      void cache.invalidateQueries({ queryKey: ['obras'] });
      // Pudo cancelar el pedido.
      void cache.invalidateQueries({ queryKey: claveCotizaciones(obra.id) });
      const respuesta = nueva.mensajes.at(-1)!;
      const { panel, accion } = respuesta;
      // Solo la respuesta del agente se dice en voz alta; los avisos y lo que escribió la persona, no.
      if (respuesta.rol === 'agente') void escuchar.leer(respuesta);
      if (accion === 'empezar') return empezar();
      // Con el pedido completo se ve la recomendación: volver al formulario sería retroceder.
      const completo = !faltaEnPedido(nueva.pedido).length && (nueva.lista.length > 0 || lugar.recomendar);
      if (panel) mostrar(panel, panel === 'pedido' && completo);
    },
  });
  const { subir } = useSubirPdf(obra.id);
  const internet = useInternet();
  const mensajesEnEspera = usePendientesDe('mensaje', obra.id);
  const { ahora } = usePendientes();
  const saliendo = mensajesEnEspera.find((x) => x.id === ahora)?.texto;
  // Sale de la caché y no de `conversar`: se ve igual si el mensaje partió antes de abrir esta pantalla.
  const [escrito] = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (m) => m.state.variables as string,
  });
  const enviando = escrito ?? saliendo;
  const errorConversar = conversar.error?.message === CANCELADO ? null : conversar.error;

  /** Corta lo que el agente está preparando. El servidor descarta la respuesta: la obra queda como estaba. */
  const cancelar = async () => {
    cancelada.current = true;
    control.current?.abort();
    callarAgente();
    setProblema(null);
    setCancelado(true);
    await api.cancelarRespuesta(obra.id).catch(() => undefined);
    void cache.invalidateQueries({ queryKey: ['obra', obra.id] });
  };
  /** Mientras responde, el micrófono sirve para cortar: «cancela», «detente», «me equivoqué». */
  const porVoz = (texto: string) => {
    if (!escrito) return enviar(texto);
    if (texto.length <= 60 && PIDE_CANCELAR.test(texto)) return cancelar();
    setProblema('Estoy respondiendo. Di «cancela» para cortar o espera a que termine.');
  };
  // Agregar lo recomendado no cuenta como avanzar: la recomendación sigue a la vista.
  const ultimo = obra.mensajes.findLast((m) => m.hito !== 'lista' && m.hito !== 'descarte');
  // Los que ya estaban al abrir no se dicen de nuevo.
  const [yaDichos] = useState(obra.mensajes.length);
  const reciente = obra.mensajes.slice(yaDichos).findLast((m) => m.rol === 'agente');
  const diciendo = useHabla(reciente ? `${obra.mensajes.indexOf(reciente)} ${reciente.texto}` : null);
  const saluda = useHabla('Hola, soy el agente de ASWO y te ayudo con tu compra.');
  const recomienda = Boolean(ultimo?.recomendados.length);
  // Una sola voz: si lo último es una respuesta del agente sobre lo que se ve, la tarjeta no agrega otro texto.
  // Vuelve a hablar cuando la persona hace algo o cambia de pantalla.
  const final = obra.mensajes.at(-1);
  const breve = final?.rol === 'agente' && (!final.panel || final.panel === lugar.panel);

  /** Sin internet el mensaje espera en este equipo. Si el agente preguntó algo, la respuesta no: sería confirmar a ciegas. */
  const decir = async (texto: string): Promise<unknown> => {
    if (hayInternet()) return conversar.mutateAsync(texto);
    if (final?.accion === 'confirmar_cancelar') {
      setProblema('Estás sin internet: no se canceló nada. Respóndeme cuando vuelva la señal.');
      throw new Error('sin internet');
    }
    return dejarPendiente({ tipo: 'mensaje', obra: obra.id, texto, antes: obra.mensajes.length }).catch((e: Error) => {
      setProblema(e.message);
      throw e;
    });
  };
  const enviar = async (texto: string) => {
    setProblema(null);
    setCancelado(false);
    callarAgente();
    const lista = listaPegada(texto);
    if (lista) return cargar(lista);
    if (texto.length > MAX_MENSAJE) {
      setProblema(`Escribe hasta ${MAX_MENSAJE.toLocaleString('es-CL')} letras por mensaje.`);
      throw new Error('largo');
    }
    return decir(texto);
  };
  const adjuntar = async (archivo: File) => {
    setProblema(null);
    if (/\.pdf$/i.test(archivo.name)) {
      mostrar('especificacion');
      return subir.mutate(archivo);
    }
    try {
      cargar(await leerPlanilla(archivo));
    } catch (e) {
      setProblema((e as Error).message);
    }
  };

  // Lo que la persona escribió en el inicio se envía aquí, cuando la obra está libre.
  const libre = obra.estado !== 'leyendo';
  useEffect(() => {
    const mensaje = libre ? porEnviar.get(obra.id) : undefined;
    if (!mensaje) return;
    porEnviar.delete(obra.id);
    void decir(mensaje).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obra.id, libre]);

  useEffect(() => {
    // Solo se mueve la conversación, no la página completa.
    const lista = fin.current?.parentElement;
    if (!lista) return;
    // Una recomendación es larga: se muestra desde el principio.
    const inicio = recomienda && !enviando ? lista.querySelector('[data-ultimo]') : null;
    const alto = inicio
      ? lista.scrollTop + inicio.getBoundingClientRect().top - lista.getBoundingClientRect().top - 16
      : lista.scrollHeight;
    lista.scrollTo({ top: alto });
  }, [obra.mensajes.length, mensajesEnEspera.length, enviando, visible, recomienda, diciendo, paso?.texto, lugar.panel, lugar.recomendar]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="hidden shrink-0 items-center gap-2.5 border-b border-borde px-4 py-3 md:flex">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-marca shadow-2xs">
          <Mascota clara animo={enviando ? 'piensa' : diciendo ? 'habla' : saluda ? 'saluda' : 'quieta'} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight text-marca">Agente de abastecimiento</p>
          <p className="truncate text-xs text-tenue">
            {enviando
              ? 'Pensando la respuesta…'
              : internet
                ? 'Propone materiales, cotiza y tú apruebas'
                : 'Sin internet: te respondo cuando vuelva'}
          </p>
        </div>
      </div>
      <ul
        className="@container relative flex flex-1 flex-col gap-3.5 overflow-y-auto p-3 sm:p-4"
        aria-live="polite"
        aria-label="Conversación"
      >
        <li className="mr-4 space-y-3 sm:mr-6">
          <div className="flex items-end gap-2">
            <Mascota animo={obra.mensajes.length || paso ? null : saluda ? 'saluda' : 'quieta'} />
            <p className="w-fit min-w-0 rounded-2xl rounded-bl-sm border border-borde/70 bg-fondo/80 px-3.5 py-2.5 text-sm leading-relaxed text-marca">
              {conEspecificacion(obra)
                ? 'Partimos desde tu especificación técnica. Saco las partidas y te pido lo que falte, como las cantidades. Después cotizo con los proveedores.'
                : 'Dime qué necesitas comprar o qué vas a construir. Busco los materiales, cotizo con los proveedores y te aviso cuando haya que decidir.'}
            </p>
          </div>
          {obra.mensajes.length || enviando || obra.lista.length || conEspecificacion(obra) ? null : (
            <div className="flex flex-wrap gap-2">
              <Boton estilo="borde" onClick={() => cargar(null)}>
                Cargar una lista
              </Boton>
              <Boton estilo="borde" onClick={() => mostrar('materiales')}>
                Buscar en el catálogo
              </Boton>
              <Boton estilo="borde" onClick={() => mostrar('especificacion')}>
                Subir especificación técnica
              </Boton>
            </div>
          )}
        </li>
        {obra.mensajes.map((m, i) => (
          <Burbuja key={i} m={m} obra={obra} ultimo={m === ultimo} nuevo={i >= yaDichos} mostrar={mostrar} />
        ))}
        {mensajesEnEspera
          .filter((x) => x.id !== ahora)
          .map((x) => (
            <li key={x.id} className="ml-8 flex flex-col items-end gap-1 text-sm">
              <p className="rounded-2xl rounded-br-sm border border-dashed border-marca/40 bg-white px-3.5 py-2.5 break-words whitespace-pre-wrap">
                {x.texto}
              </p>
              <span className="flex items-center gap-1.5 text-xs text-tenue">
                <Clock size={13} aria-hidden />
                {internet ? 'En espera de que el agente se desocupe' : 'Se envía cuando vuelva internet'}
                <button type="button" onClick={() => void cola.quitar(x.id)} className="min-h-8 font-semibold underline">
                  Quitar
                </button>
              </span>
            </li>
          ))}
        {enviando ? (
          <>
            <Burbuja m={{ ...DE_PERSONA, texto: enviando }} obra={obra} mostrar={mostrar} />
            <LineaPensamiento obra={obra} mensaje={enviando} cancelar={escrito ? () => void cancelar() : undefined} />
          </>
        ) : paso && (breve || !diciendo) ? (
          <LoQueSigue obra={obra} paso={paso} lugar={lugar} accion={final?.accion ?? null} breve={breve} preguntar={(m) => void enviar(m).catch(() => undefined)} mostrar={mostrar} />
        ) : null}
        <li ref={fin} aria-hidden />
      </ul>
      <div className="space-y-2 border-t border-borde px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Aviso error={problema ?? errorConversar ?? subir.error} />
        {cancelado && !enviando ? (
          <p role="status" className="text-sm text-tenue">
            Listo, lo cancelé. No hice nada con ese mensaje: escríbeme de nuevo cuando quieras.
          </p>
        ) : null}
        {/* Lo dictado no queda escrito en ninguna parte: sin esto habría que decirlo todo de nuevo. */}
        {errorConversar && conversar.variables && !problema && !enviando ? (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="min-w-0 truncate text-tenue">«{conversar.variables}»</p>
            <Boton estilo="borde" onClick={() => void enviar(conversar.variables).catch(() => undefined)}>
              Reintentar
            </Boton>
          </div>
        ) : null}
        <Compositor
          enviar={enviar}
          voz={
            hayVoz ? (
              <>
                <BotonEscuchar activa={escuchar.activa} cambiar={escuchar.cambiar} />
                <BotonMicrofono
                  enviar={porVoz}
                  ocupado={Boolean(saliendo && !escrito) || !libre || subir.isPending}
                  alFallar={setProblema}
                />
              </>
            ) : null
          }
          adjuntar={(a) => void adjuntar(a)}
          ocupado={Boolean(enviando) || !libre || subir.isPending}
          ayuda={
            !libre
              ? 'Leyendo la especificación…'
              : conEspecificacion(obra)
                ? 'Pregunta por una partida o completa una cantidad'
                : '20 sacos de cemento, despacho en Maipú'
          }
        />
      </div>
    </div>
  );
}
