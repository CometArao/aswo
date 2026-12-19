import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { PedirCotizacion, type Envio, type PartidaCotizable } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Cargando, CASILLA, TARJETA } from '../../ui/piezas';
import { comunaEn, FormularioEnvio } from '../cotizaciones/envio';
import { claveCotizaciones, Solicitud } from '../cotizaciones/solicitud';
import { useObra } from './usar-obra';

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
  comuna,
  partidas,
  enviada,
}: {
  obra: string;
  comuna: string;
  partidas: PartidaCotizable[];
  enviada: () => void;
}) {
  const cache = useQueryClient();
  const listas = partidas.filter((p) => !p.impedimento);
  const [elegidas, setElegidas] = useState(() => new Set(listas.map((p) => p.partida)));
  const [problema, setProblema] = useState<string | null>(null);
  const pedir = useMutation({
    mutationFn: (p: PedirCotizacion) => api.pedirCotizacion(obra, p),
    onSuccess: enviada,
    // También si falla: la solicitud pudo quedar registrada.
    onSettled: () => cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
  });
  const enviar = (envio: Envio) => {
    const r = PedirCotizacion.safeParse({
      ...envio,
      partidas: listas.filter((p) => elegidas.has(p.partida)).map(({ partida, huella }) => ({ partida, huella })),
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
        <Partidas partidas={partidas} elegidas={elegidas} alternar={(p) => setElegidas(alternar(elegidas, p))} />
      </fieldset>
      <FormularioEnvio
        comuna={comuna}
        listo={elegidas.size > 0}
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
        {data && !data.partidas.length ? (
          <p className={`${TARJETA} p-6 text-center text-sm text-tenue`}>La obra todavía no tiene partidas.</p>
        ) : null}
        {data?.partidas.length && obra ? (
          <NuevaSolicitud
            // Si cambia lo aprobado, las partidas elegidas dejan de valer.
            key={`${enviadas} ${data.partidas.map((p) => (p.impedimento ? '' : p.huella)).join()}`}
            obra={id}
            partidas={data.partidas}
            comuna={comuna && 'valor' in comuna ? comunaEn(String(comuna.valor)) : ''}
            enviada={() => setEnviadas((n) => n + 1)}
          />
        ) : null}
      </section>
    </main>
  );
}
