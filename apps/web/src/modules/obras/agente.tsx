import { LoaderCircle, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  type Campo,
  type Decision,
  type Mensaje,
  type Propuesta,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, CAJA } from '../../ui/piezas';
import { useCambiarObra } from './usar-obra';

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

function Burbuja({ m, obra }: { m: Mensaje; obra: VistaObra }) {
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
    <li className="mr-6">
      <div className="w-fit rounded-2xl rounded-bl-sm bg-fondo px-3.5 py-2.5 text-sm break-words whitespace-pre-line">
        {m.texto}
        {m.citas.map((c, i) => (
          <blockquote key={i} className="mt-2 border-l-2 border-acento pl-2 text-xs text-tenue">
            Página {c.pagina}: {c.cita}
          </blockquote>
        ))}
      </div>
      {propuesta ? <TarjetaPropuesta obra={obra.id} p={propuesta} /> : null}
    </li>
  );
}

export function PanelAgente({ obra }: { obra: VistaObra }) {
  const [texto, setTexto] = useState('');
  const fin = useRef<HTMLLIElement>(null);
  const conversar = useCambiarObra(obra.id, (mensaje: string) => api.conversar(obra.id, mensaje));

  useEffect(() => {
    // Solo se mueve la conversación, no la página completa.
    const lista = fin.current?.parentElement;
    lista?.scrollTo({ top: lista.scrollHeight });
  }, [obra.mensajes.length, conversar.isPending]);

  const enviar = (mensaje: string) => {
    if (!mensaje.trim() || conversar.isPending) return;
    setTexto('');
    // Si falla, la persona no pierde lo que escribió.
    conversar.mutate(mensaje.trim(), { onError: () => setTexto((t) => t || mensaje) });
  };

  return (
    <section
      aria-label="Agente"
      className="flex h-[calc(100dvh-13rem)] min-h-96 flex-col rounded-xl border border-borde bg-white lg:h-[calc(100dvh-10rem)]"
    >
      <h2 className="border-b border-borde px-4 py-3 font-bold">Agente</h2>
      <ul className="flex flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {obra.mensajes.length === 0 && !conversar.isPending ? (
          <li className="m-auto max-w-xs space-y-3 text-center text-sm text-tenue">
            <p>Te ayudo a completar la ficha. Propongo con respaldo y tú decides.</p>
            <Boton estilo="borde" onClick={() => enviar('¿Qué dato falta primero?')}>
              ¿Qué dato falta primero?
            </Boton>
          </li>
        ) : null}
        {obra.mensajes.map((m, i) => (
          <Burbuja key={i} m={m} obra={obra} />
        ))}
        {conversar.isPending ? (
          <>
            <Burbuja m={{ rol: 'persona', texto: conversar.variables, citas: [], propuestaId: null }} obra={obra} />
            <li className="flex items-center gap-2 text-sm text-tenue">
              <LoaderCircle size={16} className="animate-spin" aria-hidden /> Revisando…
            </li>
          </>
        ) : null}
        <li ref={fin} aria-hidden />
      </ul>
      <form
        className="space-y-2 border-t border-borde p-3"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
      >
        <Aviso error={conversar.error} />
        <div className="flex items-end gap-2">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar(texto);
              }
            }}
            rows={1}
            maxLength={2000}
            aria-label="Mensaje para el agente"
            placeholder="Escribe tu pregunta o un dato"
            className={`${CAJA} field-sizing-content max-h-32 min-h-11 resize-none py-2.5`}
          />
          <Boton type="submit" disabled={!texto.trim() || conversar.isPending} aria-label="Enviar" className="w-11 px-0">
            <SendHorizontal size={18} />
          </Boton>
        </div>
      </form>
    </section>
  );
}
