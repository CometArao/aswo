import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Carga, ResumenObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { leerPlanilla } from '../../lib/planilla';
import { dia } from '../../ui/formato';
import { Aviso, Esqueleto } from '../../ui/piezas';
import { useDirectas } from '../cotizaciones/directa';
import { useUsuario } from '../cuentas/sesion';
import { listaPegada } from './carga';
import { planosFallidos } from './planos';
import { DesdeEspecificacion, DesdeMateriales, ElegirCamino, esCamino, type Camino } from './caminos';
import { porEnviar } from './chat';
import { porRevisar } from './obra';

function Estado({ obra }: { obra: ResumenObra }) {
  const [texto, color] =
    obra.compra === 'recibida'
      ? ['Recibida', 'bg-emerald-50 text-emerald-800']
      : obra.compra === 'comprada'
        ? ['En compra', 'bg-emerald-50 text-emerald-800']
        : obra.compra === 'cotizada'
          ? ['Esperando ofertas', 'bg-acento-fondo text-acento-texto']
          : obra.estado === 'leyendo'
            ? ['Leyendo documento', 'bg-borde text-texto']
            : obra.estado === 'error'
              ? ['No se pudo leer', 'bg-red-50 text-red-700']
              : obra.materiales || obra.partidas
                ? ['Por cotizar', 'bg-acento-fondo text-acento-texto']
                : ['Sin materiales', 'bg-borde text-texto'];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{texto}</span>;
}

interface Entrada {
  mensaje?: string;
  pdf?: File | null;
  planos?: File[];
  lista?: Carga;
  nombre?: string;
  comuna?: string | null;
}

/** Un nombre de archivo sirve para partir; si no hay, el agente le pone uno al conversar. */
const nombreDe = ({ nombre }: Entrada) => {
  const limpio = nombre?.replace(/\.(pdf|dxf|dwg|xlsx?|csv|tsv|txt)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ?? '';
  return limpio.length >= 3 ? limpio : `Pedido del ${new Date().toLocaleDateString('es-CL')}`;
};

/** Primero se elige desde dónde partir: cada camino pide y recomienda datos distintos. */
export function PaginaInicio() {
  const ir = useNavigate();
  const cache = useQueryClient();
  const { nombre } = useUsuario();
  const [consulta, setConsulta] = useSearchParams();
  const desde = consulta.get('desde');
  const camino = esCamino(desde) ? desde : null;
  const [problema, setProblema] = useState<string | null>(null);
  const obras = useQuery({
    queryKey: ['obras'],
    queryFn: api.obras,
    refetchInterval: (q) => (q.state.data?.some((o) => o.estado === 'leyendo') ? 4000 : 30_000),
  });
  const { data: directas } = useDirectas();
  const empezar = useMutation({
    mutationFn: async (e: Entrada) => {
      let obra = await api.crearObra(nombreDe(e), e.pdf ?? null);
      // La obra ya existe: si los planos no se pueden medir, se avisa en la obra y se pueden subir de nuevo.
      if (e.planos?.length) {
        const creada = obra;
        obra = await api.subirPlanos(obra.id, e.planos).catch((error: Error) => {
          planosFallidos.set(creada.id, error.message);
          return creada;
        });
      }
      // Si la comuna no se guarda, se pide más adelante en el pedido.
      return e.comuna ? api.guardarPedido(obra.id, { comuna: e.comuna }).catch(() => obra) : obra;
    },
    onSuccess: (obra, { mensaje, lista }) => {
      if (mensaje) porEnviar.set(obra.id, mensaje);
      if (lista) porRevisar.set(obra.id, lista);
      cache.setQueryData(['obra', obra.id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
      void ir(`/obras/${obra.id}`);
    },
  });
  const partir = (c: Camino | null) => {
    setProblema(null);
    empezar.reset();
    setConsulta(c ? { desde: c } : {});
  };
  const enviar = (texto: string) => {
    setProblema(null);
    const lista = listaPegada(texto);
    if (!lista && texto.length > 2000) {
      return setProblema('No reconocimos esta lista. Escribe un material por línea, con su cantidad.');
    }
    empezar.mutate(lista ? { lista } : { mensaje: texto });
  };
  const adjuntar = async (archivo: File) => {
    setProblema(null);
    if (/\.pdf$/i.test(archivo.name)) return empezar.mutate({ pdf: archivo, nombre: archivo.name });
    try {
      empezar.mutate({ lista: await leerPlanilla(archivo), nombre: archivo.name });
    } catch (e) {
      setProblema((e as Error).message);
    }
  };

  return (
    <main className="flex-1 md:min-h-0 md:overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6 lg:py-10">
        <section aria-label="Nueva compra" className="space-y-4">
          {camino === 'especificacion' ? (
            <DesdeEspecificacion
              empezar={(d) =>
                empezar.mutate({ ...d, nombre: d.nombre || d.pdf?.name || d.planos[0]?.name.replace(/\.(dxf|dwg)$/i, '') })
              }
              ocupado={empezar.isPending}
              volver={() => partir(null)}
              aMateriales={() => partir('materiales')}
            />
          ) : camino === 'materiales' ? (
            <DesdeMateriales
              enviar={enviar}
              adjuntar={(a) => void adjuntar(a)}
              ocupado={empezar.isPending}
              volver={() => partir(null)}
            />
          ) : (
            <div className="anim-entrar space-y-5">
              <div className="space-y-1">
                <h1 className="text-xl font-bold sm:text-2xl">Hola, {nombre.split(' ')[0]}. ¿Desde dónde partes?</h1>
                <p className="text-sm text-tenue">Elige una opción para empezar una compra.</p>
              </div>
              <ElegirCamino elegir={partir} />
            </div>
          )}
          <Aviso error={problema ?? empezar.error} />
        </section>

        {/* Con un camino elegido, la pantalla es solo para completarlo. */}
        <section aria-label="Tus compras" className={camino ? 'hidden' : 'space-y-4'}>
          <h2 className="text-lg font-bold">Tus compras</h2>
          <Aviso error={obras.error} />
          {obras.isPending ? <Esqueleto filas={3} /> : null}
          {obras.data?.length === 0 ? (
            <p className="rounded-xl border border-dashed border-borde bg-white p-8 text-center text-sm text-tenue sm:p-10">
              Aquí vas a ver cada compra y en qué va.
            </p>
          ) : null}
          {obras.data?.length ? (
            <ul className="divide-y divide-borde overflow-hidden rounded-xl border border-borde bg-white">
              {obras.data.map((o) => (
                <li key={o.id}>
                  <Link
                    to={`/obras/${o.id}`}
                    className="flex items-center gap-3 p-3.5 -outline-offset-2 hover:bg-suave sm:p-4"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{o.nombre}</span>
                      <span className="block truncate text-xs text-tenue sm:text-sm">
                        {[
                          o.materiales ? `${o.materiales} ${o.materiales === 1 ? 'material' : 'materiales'}` : null,
                          o.partidas ? `${o.partidas} ${o.partidas === 1 ? 'partida' : 'partidas'}` : null,
                          dia(o.creada),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {o.aviso ? (
                        <span className="mt-1 flex items-start gap-1.5 text-xs text-acento-texto sm:text-sm">
                          <BellRing size={14} className="mt-0.5 shrink-0" aria-hidden />
                          <span className="line-clamp-2 min-w-0 break-words">{o.aviso}</span>
                        </span>
                      ) : null}
                    </span>
                    <Estado obra={o} />
                    <ChevronRight size={18} className="shrink-0 text-tenue" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {directas?.length ? (
            <Link to="/cotizaciones" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2">
              Ver cotizaciones anteriores
            </Link>
          ) : null}
        </section>
      </div>
    </main>
  );
}
