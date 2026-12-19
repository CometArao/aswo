import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, ExternalLink, Landmark, MapPin, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { codigoLicitacion, type VistaLicitacion } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, CAJA } from '../../ui/piezas';
import { Marco } from './caminos';

/** Ítems que pasan como partidas al crear la obra: más que eso se completa en la ficha. */
export const MAX_ITEMS_OBRA = 60;

const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

function quedan(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Cerrada';
  const dias = Math.floor(ms / 86_400_000);
  return dias >= 1 ? `Cierra en ${dias} ${dias === 1 ? 'día' : 'días'}` : `Cierra en ${Math.max(1, Math.floor(ms / 3_600_000))} h`;
}

function Ficha({ l }: { l: VistaLicitacion }) {
  const cuenta = quedan(l.cierre);
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-semibold text-tenue">
          {l.codigo}
          {l.tipo ? ` · ${l.tipo}` : ''}
        </p>
        <h2 className="text-lg font-bold text-marca">{l.nombre}</h2>
        {l.descripcion ? <p className="text-sm text-tenue">{l.descripcion}</p> : null}
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {l.organismo ? (
          <div className="flex items-start gap-2">
            <Landmark size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
            <div>
              <dt className="sr-only">Organismo</dt>
              <dd>{l.organismo}</dd>
            </div>
          </div>
        ) : null}
        {l.region ? (
          <div className="flex items-start gap-2">
            <MapPin size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
            <div>
              <dt className="sr-only">Ubicación</dt>
              <dd>{[l.direccion, l.region].filter(Boolean).join(', ')}</dd>
            </div>
          </div>
        ) : null}
        {l.cierre ? (
          <div className="flex items-start gap-2">
            <CalendarClock size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
            <div>
              <dt className="sr-only">Cierre de ofertas</dt>
              <dd>
                Cierre {fecha(l.cierre)}
                {cuenta ? <span className="ml-2 rounded-full bg-acento-fondo px-2 py-0.5 text-xs font-semibold text-acento-texto">{cuenta}</span> : null}
              </dd>
            </div>
          </div>
        ) : null}
        {l.estado ? (
          <div>
            <dt className="sr-only">Estado</dt>
            <dd className="text-tenue">Estado en el portal: {l.estado}</dd>
          </div>
        ) : null}
      </dl>

      <div>
        <h3 className="text-sm font-semibold">
          {l.items.length} {l.items.length === 1 ? 'ítem' : 'ítems'} de la licitación
        </h3>
        {l.items.length ? (
          <ul className="mt-1 max-h-72 divide-y divide-borde overflow-y-auto text-sm">
            {l.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{i.descripcion}</span>
                <span className="shrink-0 tabular-nums text-tenue">
                  {i.cantidad === null ? 'Sin cantidad' : `${numero(i.cantidad)} ${i.unidad ?? ''}`}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-tenue">El portal no trae ítems para esta licitación.</p>
        )}
      </div>

      <a
        href={l.url}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-marca underline-offset-2 hover:underline"
      >
        <ExternalLink size={16} aria-hidden /> Abrir la ficha en Mercado Público para descargar las bases
      </a>
    </div>
  );
}

export function DesdeLicitacion({
  empezar,
  ocupado,
  volver,
}: {
  empezar: (l: VistaLicitacion) => void;
  ocupado: boolean;
  volver: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [problema, setProblema] = useState<string | null>(null);
  const traer = useMutation({ mutationFn: (codigo: string) => api.licitacion(codigo) });
  const l = traer.data;

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const codigo = codigoLicitacion(texto);
    setProblema(codigo ? null : 'Pega un código como 1393093-128-LE26, o el enlace de la licitación.');
    if (codigo) traer.mutate(codigo);
  };

  return (
    <Marco
      titulo="¿Qué licitación vas a ofertar?"
      texto="Pega el código de Mercado Público. Traigo la ficha y sus ítems directo del portal, sin IA."
      volver={volver}
      lado={
        <ol className="space-y-3 text-sm">
          {[
            ['Traigo la ficha', 'Organismo, región, cierre y los ítems que pide.'],
            ['Creo la obra', 'Cada ítem queda como partida, con su cantidad.'],
            ['Sumas las bases', 'Descárgalas del portal y súbelas en la especificación.'],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca text-xs font-bold text-acento">
                {i + 1}
              </span>
              <span>
                <strong className="block">{t}</strong>
                <span className="text-tenue">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      }
    >
      <div className="space-y-5">
        <form onSubmit={buscar} className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="codigo-licitacion">
            Código o enlace de la licitación
          </label>
          <input
            id="codigo-licitacion"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej: 1393093-128-LE26"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            className={`${CAJA} flex-1`}
          />
          <Boton type="submit" estilo="marca" cargando={traer.isPending}>
            <Search size={16} aria-hidden /> Buscar
          </Boton>
        </form>
        <Aviso error={problema ?? traer.error} />

        {l ? (
          <>
            <Ficha l={l} />
            <div className="flex flex-wrap items-center gap-3 border-t border-borde pt-4">
              <Boton cargando={ocupado} onClick={() => empezar(l)}>
                Crear la obra con esta licitación <ArrowRight size={16} aria-hidden />
              </Boton>
              {l.items.length > MAX_ITEMS_OBRA ? (
                <p className="text-xs text-tenue">Pasan los primeros {MAX_ITEMS_OBRA} ítems; el resto lo sumas en la ficha.</p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </Marco>
  );
}
