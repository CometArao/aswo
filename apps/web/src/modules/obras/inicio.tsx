import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, ChevronRight, CloudUpload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Carga, ResumenObra, VistaLicitacion, VistaObra } from '@aswo/contracts';
import { api, edicion, ErrorApi } from '../../lib/api';
import { cola, dejarPendiente, usePendientes, usePendientesDe } from '../../lib/pendientes';
import { hayInternet, useInternet } from '../../lib/red';
import { leerPlanilla } from '../../lib/planilla';
import { dia } from '../../ui/formato';
import { Aviso, Esqueleto } from '../../ui/piezas';
import { useDirectas } from '../cotizaciones/directa';
import { useUsuario } from '../cuentas/sesion';
import { listaPegada } from './carga';
import { claveCotizaciones } from './flujo';
import { PdfEnEspera } from './lectura-local';
import { planosFallidos } from './planos';
import { DesdeEspecificacion, DesdeMateriales, ElegirCamino, esCamino, type Camino } from './caminos';
import { porEnviar } from './chat';
import { porRevisar } from './obra';
import { DesdeLicitacion, MAX_ITEMS_OBRA } from './licitacion';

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
  licitacion?: VistaLicitacion;
}

/** Un nombre de archivo sirve para partir; si no hay, el agente le pone uno al conversar. */
const nombreDe = ({ nombre }: Entrada) => {
  const limpio = nombre?.replace(/\.(pdf|dxf|dwg|xlsx?|csv|tsv|txt)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ?? '';
  return limpio.length >= 3 ? limpio : `Pedido del ${new Date().toLocaleDateString('es-CL')}`;
};

/** Deja la compra en este equipo: se crea sola cuando vuelve internet. */
const esperarInternet = (e: Entrada, intentos: number, creado: string) =>
  dejarPendiente(
    {
      tipo: 'compra',
      obra: null,
      nombre: nombreDe(e),
      pdf: e.pdf ?? null,
      planos: e.planos ?? [],
      mensaje: e.mensaje ?? null,
      lista: e.lista ?? null,
      comuna: e.comuna ?? null,
    },
    { intentos, creado },
  );

/** Las compras empezadas sin internet, con lo que ya se puede ver de ellas. */
function PorCrear() {
  const compras = usePendientesDe('compra', null);
  const { ahora } = usePendientes();
  return compras.map((c) => {
    const quitar = () => {
      if (window.confirm(`¿Quitar «${c.nombre}»? Todavía no se ha enviado.`)) void cola.quitar(c.id);
    };
    return (
      <article key={c.id} className="space-y-3 rounded-xl border border-acento bg-acento-fondo p-4 text-sm">
        <div className="flex items-start gap-3">
          <CloudUpload size={20} className="mt-0.5 shrink-0 text-acento-texto" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.nombre}</p>
            <p className="text-texto">{ahora === c.id ? 'Creando la compra…' : 'Se crea cuando vuelva internet.'}</p>
            {c.mensaje ? <p className="mt-1 line-clamp-3 break-words text-tenue">{c.mensaje}</p> : null}
            {c.lista ? <p className="mt-1 text-tenue">Lista con {c.lista.materiales.length} materiales.</p> : null}
            {c.planos.length ? <p className="mt-1 text-tenue">Planos: {c.planos.map((p) => p.name).join(', ')}.</p> : null}
          </div>
          {ahora === c.id ? null : (
            <button type="button" onClick={quitar} className="min-h-11 shrink-0 font-semibold underline underline-offset-2">
              Quitar
            </button>
          )}
        </div>
        {c.pdf ? <PdfEnEspera id={c.id} archivo={c.pdf} /> : null}
      </article>
    );
  });
}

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
  const internet = useInternet();
  // Las últimas compras quedan en este equipo aunque no se abran: en la obra puede no haber señal.
  const ultimas = obras.data?.slice(0, 5).map((o) => o.id).join();
  useEffect(() => {
    if (!internet || !ultimas) return;
    for (const id of ultimas.split(',')) {
      void cache.prefetchQuery({ queryKey: ['obra', id], queryFn: () => api.obra(id), staleTime: 60_000 });
      void cache.prefetchQuery({ queryKey: claveCotizaciones(id), queryFn: () => api.cotizaciones(id), staleTime: 60_000 });
    }
  }, [internet, ultimas, cache]);
  const empezar = useMutation({
    mutationFn: async (e: Entrada) => {
      const creado = new Date().toISOString();
      if (!hayInternet()) {
        await esperarInternet(e, 0, creado);
        return null;
      }
      let obra: VistaObra;
      try {
        obra = await api.crearObra(nombreDe(e), e.pdf ?? null);
      } catch (error) {
        if (!(error instanceof ErrorApi && error.estado === 0)) throw error;
        await esperarInternet(e, 1, creado);
        return null;
      }
      // La obra ya existe: si los planos no se pueden medir, se avisa en la obra y se pueden subir de nuevo.
      if (e.planos?.length) {
        const creada = obra;
        obra = await api.subirPlanos(obra.id, e.planos).catch((error: Error) => {
          planosFallidos.set(creada.id, error.message);
          return creada;
        });
      }
      // Cada ítem de la licitación queda como partida, con la cantidad que pide el portal.
      if (e.licitacion) {
        const items = e.licitacion.items.slice(0, MAX_ITEMS_OBRA);
        for (const [n, item] of items.entries()) {
          const codigo = String(n + 1);
          obra = await api.sumarPartida(obra.id, { codigo, nombre: item.descripcion.slice(0, 200) });
          if (item.cantidad !== null) {
            const unidad = item.unidad && /^unidad(es)?$/i.test(item.unidad) ? 'un' : (item.unidad?.slice(0, 20) ?? null);
            obra = await api.guardarDato(obra.id, { partida: codigo, campo: 'cantidad', valor: item.cantidad, unidad });
          }
        }
      }
      // Si la comuna no se guarda, se pide más adelante en el pedido.
      return e.comuna ? api.editar(edicion.pedido(obra.id, { comuna: e.comuna })).catch(() => obra) : obra;
    },
    onSuccess: (obra, { mensaje, lista }) => {
      if (!obra) return setConsulta({});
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
          {camino === 'licitacion' ? (
            <DesdeLicitacion
              empezar={(l) => empezar.mutate({ licitacion: l, nombre: l.nombre })}
              ocupado={empezar.isPending}
              volver={() => partir(null)}
            />
          ) : camino === 'especificacion' ? (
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
          <PorCrear />
          <Aviso error={obras.data ? null : obras.error} />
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
