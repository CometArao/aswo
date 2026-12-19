import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  FileText,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  SendHorizontal,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  FORMAS_PAGO,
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
import { api } from '../../lib/api';
import { leerPlanilla, TIPOS_PLANILLA } from '../../lib/planilla';
import { dia, numero, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA } from '../../ui/piezas';
import { DetalleProducto, FotoProducto, InsigniaTienda } from '../catalogo/buscador';
import { deProducto } from '../cotizaciones/lista';
import { listaPegada } from './carga';
import type { Paso } from './flujo';
import { pasosEjecutados, planearPensamiento, type IconoPaso } from './pensamiento';
import { useCambiarObra, useLista } from './usar-obra';

/** Mensajes escritos en el inicio, por obra: salen al abrir la conversación. */
export const porEnviar = new Map<string, string>();

const DE_PERSONA: Mensaje = {
  rol: 'persona',
  texto: '',
  citas: [],
  propuestaId: null,
  recomendados: [],
  agregados: [],
  anotado: null,
  panel: null,
};
const VER: Record<Panel, string> = {
  materiales: 'Ver materiales',
  especificacion: 'Ver especificación',
  pedido: 'Ver pedido',
  ofertas: 'Ver ofertas',
  compra: 'Ver compra',
};

const ICONOS_PASO: Record<IconoPaso, typeof Sparkles> = {
  leer: MessageSquare,
  alcance: ShieldAlert,
  catalogo: Search,
  ubicacion: MapPin,
  calculo: Calculator,
  documento: FileText,
  compra: ShoppingBag,
  validar: ShieldCheck,
};

type ModoPensamiento = 'detallado' | 'compacto';
const CLAVE_MODO_PENSAMIENTO = 'aswo.pensamiento';

function leerModoPensamiento(): ModoPensamiento {
  try {
    return localStorage.getItem(CLAVE_MODO_PENSAMIENTO) === 'compacto' ? 'compacto' : 'detallado';
  } catch {
    return 'detallado';
  }
}

/** Línea de pensamiento adaptada al mensaje real, con modo Detallado o Compacto personalizable. */
function LineaPensamiento({ mensaje, obra }: { mensaje: string; obra: VistaObra }) {
  const plan = planearPensamiento(mensaje, obra);
  const { pasos, enfoque } = plan;
  const [modo, setModo] = useState<ModoPensamiento>(leerModoPensamiento);
  const [segundos, setSegundos] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const cambiarModo = () => {
    const siguiente: ModoPensamiento = modo === 'detallado' ? 'compacto' : 'detallado';
    setModo(siguiente);
    try {
      localStorage.setItem(CLAVE_MODO_PENSAMIENTO, siguiente);
    } catch {
      // Sin almacenamiento disponible.
    }
  };

  // Avanza suavemente sin cerrar el último paso hasta recibir la respuesta real del servidor.
  const activo = Math.min(pasos.length - 1, Math.floor(segundos / 1.8));
  const progreso = Math.round(((activo + 0.6) / pasos.length) * 100);
  const pasoActual = pasos[activo]!;
  const IconoActual = ICONOS_PASO[pasoActual.icono];

  return (
    <li className="anim-burbuja mr-2 sm:mr-4">
      <div
        role="status"
        aria-live="polite"
        className="overflow-hidden rounded-2xl border border-borde bg-suave/85 text-sm shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
          <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-marca">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-acento-fondo text-acento-texto">
              <Sparkles size={13} className="animate-pulse" aria-hidden />
            </span>
            <span className="truncate">{enfoque}</span>
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={cambiarModo}
              className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-tenue ring-1 ring-borde/80 transition-colors hover:text-marca"
              title="Cambiar vista de línea de pensamiento"
            >
              {modo === 'detallado' ? 'Compactar' : 'Detallar'}
            </button>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-marca ring-1 ring-borde/80">
              {segundos}s
            </span>
          </div>
        </div>

        {/* Barra de progreso sutil */}
        <div className="mx-3.5 h-1 overflow-hidden rounded-full bg-borde/70">
          <div
            className="h-full rounded-full bg-acento transition-all duration-500 ease-out"
            style={{ width: `${Math.min(95, progreso)}%` }}
          />
        </div>

        {modo === 'compacto' ? (
          <div className="flex items-center gap-2.5 px-3.5 py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca text-white">
              <LoaderCircle size={12} className="animate-spin" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-marca">
                <IconoActual size={12} className="shrink-0 text-acento-texto" aria-hidden />
                <span className="truncate">{pasoActual.titulo}</span>
              </p>
              <p className="truncate text-[11px] text-tenue">{pasoActual.detalle}</p>
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-tenue">
              {activo + 1}/{pasos.length}
            </span>
          </div>
        ) : (
          <ol className="relative space-y-2.5 px-3.5 pt-3 pb-3.5">
            {pasos.map((p, i) => {
              const hecho = i < activo;
              const enCurso = i === activo;
              const Icono = ICONOS_PASO[p.icono];
              return (
                <li
                  key={p.titulo}
                  style={{ animationDelay: `${i * 55}ms` }}
                  className="anim-entrar relative flex items-start gap-2.5"
                >
                  {i < pasos.length - 1 ? (
                    <span
                      aria-hidden
                      className={`absolute top-5 left-[9px] h-[calc(100%-0.25rem)] w-px transition-colors duration-300 ${
                        hecho ? 'bg-emerald-300' : 'bg-borde'
                      }`}
                    />
                  ) : null}
                  <span
                    className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                      hecho
                        ? 'bg-emerald-600 text-white'
                        : enCurso
                          ? 'bg-marca text-white shadow-2xs'
                          : 'border border-borde bg-white text-tenue'
                    }`}
                  >
                    {hecho ? (
                      <Check size={12} aria-hidden />
                    ) : enCurso ? (
                      <LoaderCircle size={12} className="animate-spin" aria-hidden />
                    ) : (
                      <Circle size={6} aria-hidden />
                    )}
                  </span>
                  <div className={`min-w-0 flex-1 transition-opacity duration-300 ${!hecho && !enCurso ? 'opacity-50' : ''}`}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className={`text-xs leading-snug ${enCurso ? 'font-semibold text-marca' : 'font-medium text-texto'}`}>
                        {p.titulo}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded bg-white/90 px-1.5 py-0.25 text-[10px] font-semibold text-tenue ring-1 ring-borde/70">
                        <Icono size={10} aria-hidden />
                        {p.etiqueta}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug break-words text-tenue">{p.detalle}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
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
        {p.partida ? `Partida ${p.partida} · ` : ''}
        {CAMPOS[p.campo]?.nombre ?? p.campo}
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
        <p className="mt-2 font-semibold text-tenue">{RESULTADO[p.estado]}</p>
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
function Recomendados({ obra, recomendados }: { obra: VistaObra; recomendados: Recomendado[] }) {
  const { agregar, guardar, error } = useLista(obra.id);
  const [abiertos, setAbiertos] = useState<Set<number>>(() =>
    recomendados.length === 1 ? new Set([0]) : new Set(),
  );
  const [viendo, setViendo] = useState<{ p: Producto; cantidadSugerida: number } | null>(null);

  const enLista = (id: number) => obra.lista.find((l) => l.clave === `p${id}`)?.cantidad ?? 0;
  const lineaLibre = (r: Recomendado) =>
    obra.lista.find((l) => l.nombre === r.nombre)?.cantidad ?? 0;
  const tieneMaterial = (r: Recomendado) =>
    r.opciones.some((p) => enLista(p.id) > 0) || lineaLibre(r) > 0;
  const faltan = recomendados.filter((r) => !tieneMaterial(r));
  const agregados = recomendados.length - faltan.length;
  const todosAbiertos = recomendados.length > 0 && abiertos.size === recomendados.length;

  const lineaSugerida = (r: Recomendado) =>
    r.opciones[0]
      ? deProducto(r.opciones[0], r.cantidad ?? 1)
      : {
          clave: crypto.randomUUID(),
          nombre: r.nombre,
          unidad: 'un',
          cantidad: r.cantidad ?? 1,
          nota: '',
          referencia: null,
        };

  const agregarTodos = () => guardar(...faltan.map(lineaSugerida));
  const alternar = (i: number) =>
    setAbiertos((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  const alternarTodos = () =>
    setAbiertos(todosAbiertos ? new Set() : new Set(recomendados.map((_, i) => i)));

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
            const abierto = abiertos.has(i);
            const elegida = r.opciones.find((p) => enLista(p.id) > 0);
            const enMiLista = Boolean(elegida) || lineaLibre(r) > 0;
            const portada = elegida ?? r.opciones.find((p) => p.imagen) ?? r.opciones[0];
            const precios = r.opciones.map((p) => p.precio).filter((x): x is number => x !== null);
            const minPrecio = precios.length ? Math.min(...precios) : null;

            return (
              <li key={i} className="text-sm">
                <div className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-suave/50">
                  <button
                    type="button"
                    onClick={() => alternar(i)}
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
                        ) : (
                          'Sin catálogo · cotizable igual'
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
                  ) : (
                    <button
                      type="button"
                      onClick={() => agregar(lineaSugerida(r))}
                      aria-label={`Agregar ${r.nombre} a mi lista`}
                      title="Agregar opción principal"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-borde bg-white px-2 text-xs font-semibold text-marca transition-colors hover:border-marca hover:bg-suave"
                    >
                      <Plus size={14} aria-hidden />
                      <span className="hidden @[22rem]:inline">Sumar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => alternar(i)}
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
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-borde bg-white px-3 py-2 text-xs">
                        <span className="text-acento-texto">
                          No está en el catálogo. Se puede cotizar igual con los proveedores.
                        </span>
                        {!enMiLista ? (
                          <button
                            type="button"
                            onClick={() => agregar(lineaSugerida(r))}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-marca px-2.5 font-semibold text-white hover:bg-marca-claro"
                          >
                            <Plus size={13} aria-hidden />
                            Agregar igual
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <Aviso error={error} />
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
  mostrar,
}: {
  m: Mensaje;
  obra: VistaObra;
  ultimo?: boolean;
  mostrar: (panel: Panel) => void;
}) {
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
      <ProcesoAgente m={m} tienePropuesta={Boolean(propuesta)} />
      <div className="w-fit rounded-2xl rounded-bl-sm border border-borde/70 bg-fondo/80 px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-line text-marca">
        {m.texto}
        {m.citas.map((c, i) => (
          <blockquote key={i} className="mt-2 border-l-2 border-acento pl-2 text-xs text-tenue">
            Página {c.pagina}: {c.cita}
          </blockquote>
        ))}
      </div>
      {m.anotado ? <Anotado datos={m.anotado} /> : null}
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

/** Caja para escribir. La voz, cuando llegue, va a usar este mismo `enviar`. */
export function Compositor({
  enviar,
  adjuntar,
  ocupado,
  ayuda,
  lineas = 1,
}: {
  /** Si falla, la persona no pierde lo que escribió. */
  enviar: (texto: string) => Promise<unknown>;
  adjuntar: (archivo: File) => void;
  ocupado: boolean;
  ayuda: string;
  lineas?: number;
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
        rows={lineas}
        // Una lista pegada puede ser larga: se carga aparte, sin pasar por la IA.
        maxLength={20_000}
        aria-label="Mensaje para el agente"
        placeholder={ayuda}
        className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base outline-none placeholder:text-tenue sm:text-sm"
      />
      <Boton type="submit" disabled={!texto.trim() || ocupado} aria-label="Enviar" className="w-11 rounded-xl px-0">
        <SendHorizontal size={18} />
      </Boton>
    </form>
  );
}

const MAX_MENSAJE = 2000;

/** La conversación: desde aquí se maneja toda la compra. Los resultados se ven al lado. */
export function Chat({
  obra,
  paso,
  visible,
  mostrar,
  cargar,
}: {
  obra: VistaObra;
  paso: Paso | null;
  /** En celular se ve la conversación o los resultados. */
  visible: boolean;
  mostrar: (panel: Panel) => void;
  cargar: (carga: Carga | null) => void;
}) {
  const cache = useQueryClient();
  const fin = useRef<HTMLLIElement>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const mutationKey = ['conversar', obra.id];
  const conversar = useMutation({
    mutationKey,
    mutationFn: (mensaje: string) => api.conversar(obra.id, mensaje),
    onSuccess: (nueva) => {
      cache.setQueryData(['obra', obra.id], nueva);
      void cache.invalidateQueries({ queryKey: ['obras'] });
      const { panel } = nueva.mensajes.at(-1)!;
      if (panel) mostrar(panel);
    },
  });
  const subir = useCambiarObra(obra.id, (archivo: File) => api.subirDocumento(obra.id, archivo));
  // Sale de la caché y no de `conversar`: se ve igual si el mensaje partió antes de abrir esta pantalla.
  const [enviando] = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (m) => m.state.variables as string,
  });
  const ultimo = obra.mensajes.at(-1);
  const recomienda = Boolean(ultimo?.recomendados.length);

  const enviar = async (texto: string) => {
    setProblema(null);
    const lista = listaPegada(texto);
    if (lista) return cargar(lista);
    if (texto.length > MAX_MENSAJE) {
      setProblema(`Escribe hasta ${MAX_MENSAJE.toLocaleString('es-CL')} letras por mensaje.`);
      throw new Error('largo');
    }
    return conversar.mutateAsync(texto);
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
    conversar.mutate(mensaje);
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
  }, [obra.mensajes.length, enviando, visible, recomienda, paso?.texto]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="hidden shrink-0 items-center gap-2.5 border-b border-borde px-4 py-3 md:flex">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-marca text-acento shadow-2xs">
          <Sparkles size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight text-marca">Agente de abastecimiento</p>
          <p className="truncate text-xs text-tenue">
            {enviando ? 'Razonando sobre tu pedido…' : 'Propone materiales, cotiza y tú apruebas'}
          </p>
        </div>
      </div>
      <ul
        className="@container relative flex flex-1 flex-col gap-3.5 overflow-y-auto p-3 sm:p-4"
        aria-live="polite"
        aria-label="Conversación"
      >
        <li className="mr-4 space-y-3 sm:mr-6">
          <p className="w-fit rounded-2xl rounded-bl-sm border border-borde/70 bg-fondo/80 px-3.5 py-2.5 text-sm leading-relaxed text-marca">
            Dime qué necesitas comprar o qué vas a construir. Busco los materiales, cotizo con los proveedores y te aviso
            cuando haya que decidir.
          </p>
          {obra.mensajes.length || enviando || obra.lista.length || obra.paginas ? null : (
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
          <Burbuja key={i} m={m} obra={obra} ultimo={m === ultimo} mostrar={mostrar} />
        ))}
        {enviando ? (
          <>
            <Burbuja m={{ ...DE_PERSONA, texto: enviando }} obra={obra} mostrar={mostrar} />
            <LineaPensamiento mensaje={enviando} obra={obra} />
          </>
        ) : paso ? (
          <li className="anim-burbuja mr-4 space-y-2 rounded-2xl border border-acento bg-acento-fondo p-3.5 text-sm shadow-xs sm:mr-6">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-acento-texto">
              <Sparkles size={14} aria-hidden />
              Lo que sigue
            </p>
            <p className="break-words">{paso.texto}</p>
            <Boton onClick={() => mostrar(paso.panel)}>{paso.boton}</Boton>
          </li>
        ) : null}
        <li ref={fin} aria-hidden />
      </ul>
      <div className="space-y-2 border-t border-borde px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Aviso error={problema ?? conversar.error ?? subir.error} />
        <Compositor
          enviar={enviar}
          adjuntar={(a) => void adjuntar(a)}
          ocupado={Boolean(enviando) || !libre || subir.isPending}
          ayuda={libre ? '20 sacos de cemento, despacho en Maipú' : 'Leyendo la especificación…'}
        />
      </div>
    </div>
  );
}
