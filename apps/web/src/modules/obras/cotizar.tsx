import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { PedirCotizacion, type Envio, type LineaLista, type PartidaCotizable } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Cargando, CASILLA, TARJETA } from '../../ui/piezas';
import { comunaEn, FormularioEnvio } from '../cotizaciones/envio';
import { claveCotizaciones, Solicitud } from '../cotizaciones/solicitud';
import { useObra } from './usar-obra';

/** Para reconocer lo que ya se pidió antes. */
const firma = (x: { nombre: string; unidad: string }) => `${x.nombre}|${x.unidad}`;

const alternar = (s: Set<string>, v: string) => {
  const n = new Set(s);
  if (!n.delete(v)) n.add(v);
  return n;
};

function Partidas({
  partidas,
  elegidas,
  alternar,
}: {
  partidas: PartidaCotizable[];
  elegidas: Set<string>;
  alternar: (partida: string) => void;
}) {
  return partidas.map((p) => (
    <label
      key={p.partida}
      className={`flex items-start gap-3 rounded-lg border border-borde p-3 text-sm ${p.impedimento ? 'bg-suave' : ''}`}
    >
      <input
        type="checkbox"
        className={`${CASILLA} mt-0.5`}
        disabled={p.impedimento !== null}
        checked={!p.impedimento && elegidas.has(p.partida)}
        onChange={() => alternar(p.partida)}
      />
      <span className="min-w-0 break-words">
        <span className="font-semibold">
          {p.partida} · {p.nombre}
        </span>
        {p.impedimento ? (
          <span className="block text-acento-texto">{p.impedimento}</span>
        ) : (
          p.items.map((i, n) => (
            <span key={n} className="block text-tenue">
              {numero(i.cantidad)} × {i.unidad}, {i.nombre}
            </span>
          ))
        )}
      </span>
    </label>
  ));
}

function NuevaSolicitud({
  obra,
  lista,
  cotizados,
  comuna,
  partidas,
  enviada,
}: {
  obra: string;
  lista: LineaLista[];
  /** Materiales que ya van en otra solicitud: parten sin marcar. */
  cotizados: Set<string>;
  comuna: string;
  partidas: PartidaCotizable[];
  enviada: () => void;
}) {
  const cache = useQueryClient();
  const listas = partidas.filter((p) => !p.impedimento);
  const [elegidas, setElegidas] = useState(() => new Set(listas.map((p) => p.partida)));
  const [cambios, setCambios] = useState<Record<string, boolean>>({});
  const marcado = (l: LineaLista) => cambios[l.clave] ?? !cotizados.has(firma(l));
  const materiales = lista.filter(marcado);
  const [problema, setProblema] = useState<string | null>(null);
  const pedir = useMutation({
    mutationFn: (p: PedirCotizacion) => api.pedirCotizacion(obra, p),
    onSuccess: enviada,
    // También si falla: la solicitud pudo quedar registrada o la lista pudo cambiar.
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
        cache.invalidateQueries({ queryKey: ['obra', obra] }),
      ]),
  });
  const enviar = (envio: Envio) => {
    const r = PedirCotizacion.safeParse({
      ...envio,
      partidas: listas.filter((p) => elegidas.has(p.partida)).map(({ partida, huella }) => ({ partida, huella })),
      materiales: materiales.map(({ clave, cantidad }) => ({ clave, cantidad })),
    });
    if (r.success) pedir.mutate(r.data);
    setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
  };
  return (
    <div className="space-y-4">
      <fieldset className={`${TARJETA} space-y-2 p-4`}>
        <legend className="sr-only">Qué cotizar</legend>
        <h3 className="mb-2 font-bold" aria-hidden>
          Qué cotizar
        </h3>
        {lista.map((l) => (
          <label key={l.clave} className="flex items-start gap-3 rounded-lg border border-borde p-3 text-sm">
            <input
              type="checkbox"
              className={`${CASILLA} mt-0.5`}
              checked={marcado(l)}
              onChange={(e) => setCambios({ ...cambios, [l.clave]: e.target.checked })}
            />
            <span className="min-w-0 break-words">
              <span className="font-semibold">{l.nombre}</span>
              <span className="block text-tenue">
                {numero(l.cantidad)} × {l.unidad}
                {cotizados.has(firma(l)) ? ' · Ya lo cotizaste' : ''}
              </span>
            </span>
          </label>
        ))}
        {partidas.length ? (
          <>
            {lista.length ? <h4 className="pt-2 text-sm font-semibold">De la especificación</h4> : null}
            <Partidas partidas={partidas} elegidas={elegidas} alternar={(p) => setElegidas(alternar(elegidas, p))} />
          </>
        ) : null}
        <Link
          to={`/obras/${obra}?ver=materiales`}
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2"
        >
          Cambiar materiales
        </Link>
      </fieldset>
      <FormularioEnvio
        comuna={comuna}
        listo={elegidas.size + materiales.length > 0}
        enviando={pedir.isPending}
        error={problema ?? pedir.error}
        enviar={enviar}
      />
    </div>
  );
}

export function PaginaCotizar() {
  const { id = '' } = useParams();
  const { data: obra } = useObra(id);
  const { data, error, isPending } = useQuery({
    queryKey: claveCotizaciones(id),
    queryFn: () => api.cotizaciones(id),
  });
  const comuna = obra?.ficha.obra.comuna;
  const vacia = !data?.partidas.length && !obra?.lista.length;
  const cotizados = new Set(
    data?.cotizaciones.filter((c) => c.estado !== 'error').flatMap((c) => c.items.filter((i) => !i.partida).map(firma)),
  );
  /** Cambia en cada envío logrado para partir con un formulario limpio. */
  const [enviadas, setEnviadas] = useState(0);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      <div className="flex items-center gap-2">
        <Link
          to={`/obras/${id}`}
          aria-label="Volver a la obra"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white"
        >
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Cotizar</h1>
          <p className="truncate text-sm text-tenue">{obra?.nombre}</p>
        </div>
      </div>

      {data?.cotizaciones.length ? (
        <section className="space-y-3">
          <h2 className="font-bold">Solicitudes</h2>
          {data.cotizaciones.map((c, i) => (
            <Solicitud key={c.id} obra={id} c={c} abierta={i === 0} />
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-bold">Nueva solicitud</h2>
        <Aviso error={error} />
        {isPending || !obra ? <Cargando /> : null}
        {data && obra && vacia ? (
          <div className={`${TARJETA} space-y-3 p-6 text-center text-sm`}>
            <p className="text-tenue">Todavía no eliges materiales para esta obra.</p>
            <Link
              to={`/obras/${id}?ver=materiales`}
              className="inline-flex min-h-11 items-center rounded-lg bg-acento px-4 font-semibold hover:bg-acento-claro"
            >
              Elegir materiales
            </Link>
          </div>
        ) : null}
        {data && obra && !vacia ? (
          <NuevaSolicitud
            // Si cambia lo aprobado, las partidas elegidas dejan de valer.
            key={`${enviadas} ${data.partidas.map((p) => (p.impedimento ? '' : p.huella)).join()}`}
            obra={id}
            lista={obra.lista}
            cotizados={cotizados}
            partidas={data.partidas}
            comuna={comuna && 'valor' in comuna ? comunaEn(String(comuna.valor)) : ''}
            enviada={() => setEnviadas((n) => n + 1)}
          />
        ) : null}
      </section>
    </main>
  );
}
