import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Paperclip, Plus, SendHorizontal, Sparkles } from 'lucide-react';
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
  type Propuesta,
  type Recomendado,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { leerPlanilla, TIPOS_PLANILLA } from '../../lib/planilla';
import { dia, numero } from '../../ui/formato';
import { Aviso, Boton, CAJA } from '../../ui/piezas';
import { TarjetaProducto } from '../catalogo/buscador';
import { deProducto } from '../cotizaciones/lista';
import { listaPegada } from './carga';
import type { Paso } from './flujo';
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

/** El agente sugiere; los productos y precios son del catálogo y la persona elige. */
function Recomendados({ obra, recomendados }: { obra: VistaObra; recomendados: Recomendado[] }) {
  const { agregar, guardar, error } = useLista(obra.id);
  const enLista = (id: number) => obra.lista.find((l) => l.clave === `p${id}`)?.cantidad ?? 0;
  const faltan = recomendados.filter(
    (r) => !r.opciones.some((p) => enLista(p.id)) && !obra.lista.some((l) => l.nombre === r.nombre),
  );
  /** La primera opción de cada uno; lo que no está en el catálogo va con el nombre que le puso el agente. */
  const agregarTodos = () =>
    guardar(
      ...faltan.map((r) =>
        r.opciones[0]
          ? deProducto(r.opciones[0], r.cantidad ?? 1)
          : { clave: crypto.randomUUID(), nombre: r.nombre, unidad: 'un', cantidad: r.cantidad ?? 1, nota: '', referencia: null },
      ),
    );
  return (
    <div className="mt-2 space-y-3">
      {faltan.length > 1 ? (
        <Boton onClick={agregarTodos}>
          <Plus size={16} aria-hidden />
          Agregar los {faltan.length} a mi lista
        </Boton>
      ) : null}
      {recomendados.map((r, i) => (
        <section key={i} className="rounded-xl border border-borde p-3 text-sm">
          <h3 className="font-bold break-words">
            {r.nombre}
            {r.cantidad ? <span className="font-normal text-tenue"> · {numero(r.cantidad)}</span> : null}
          </h3>
          <p className="break-words text-tenue">{r.motivo}</p>
          {r.opciones.length ? (
            <ul className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
              {r.opciones.map((p) => (
                <TarjetaProducto
                  key={p.id}
                  p={p}
                  cantidad={enLista(p.id)}
                  agregar={() => agregar(deProducto(p, enLista(p.id) ? 1 : (r.cantidad ?? 1)))}
                />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-acento-texto">No está en el catálogo. Se puede cotizar igual con los proveedores.</p>
          )}
        </section>
      ))}
      <Aviso error={error} />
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
      <li className="ml-10 w-fit self-end rounded-2xl rounded-br-sm bg-marca px-3.5 py-2.5 text-sm break-words whitespace-pre-line text-white">
        {m.texto}
      </li>
    );
  }
  const propuesta = obra.propuestas.find((p) => p.id === m.propuestaId);
  return (
    <li className={m.recomendados.length ? '' : 'mr-6'} data-ultimo={ultimo || undefined}>
      <div className="w-fit rounded-2xl rounded-bl-sm bg-fondo px-3.5 py-2.5 text-sm break-words whitespace-pre-line">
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
          className="mt-1 min-h-11 text-sm font-semibold underline underline-offset-2 lg:hidden"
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
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-tenue hover:bg-suave hover:text-marca has-focus-visible:outline-3 has-focus-visible:outline-acento"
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
    <div className="flex h-full flex-col bg-white">
      <ul className="flex flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite" aria-label="Conversación">
        <li className="mr-6 space-y-3">
          <p className="w-fit rounded-2xl rounded-bl-sm bg-fondo px-3.5 py-2.5 text-sm">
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
            <li className="flex items-center gap-2 text-sm text-tenue">
              <LoaderCircle size={16} className="animate-spin" aria-hidden /> Pensando…
            </li>
          </>
        ) : paso ? (
          <li className="mr-6 space-y-2 rounded-2xl border border-acento bg-acento-fondo p-3.5 text-sm">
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
      <div className="space-y-2 border-t border-borde p-3">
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
