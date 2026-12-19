import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Carga, ResumenObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { leerPlanilla } from '../../lib/planilla';
import { dia } from '../../ui/formato';
import { Aviso, Boton, Cargando } from '../../ui/piezas';
import { useDirectas } from '../cotizaciones/directa';
import { useUsuario } from '../cuentas/sesion';
import { listaPegada } from './carga';
import { Compositor, porEnviar } from './chat';
import { porRevisar } from './obra';

const EJEMPLOS = [
  'Necesito 20 sacos de cemento y 15 planchas de OSB',
  'Voy a ampliar un dormitorio en madera, ¿qué materiales necesito?',
];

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
  pdf?: File;
  lista?: Carga;
  nombre?: string;
}

/** Un nombre de archivo sirve para partir; si no hay, el agente le pone uno al conversar. */
const nombreDe = ({ nombre }: Entrada) => {
  const limpio = nombre?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ?? '';
  return limpio.length >= 3 ? limpio : `Pedido del ${new Date().toLocaleDateString('es-CL')}`;
};

/** La pantalla principal es una conversación: con el primer mensaje parte la compra. */
export function PaginaInicio() {
  const ir = useNavigate();
  const cache = useQueryClient();
  const { nombre } = useUsuario();
  const [problema, setProblema] = useState<string | null>(null);
  const obras = useQuery({
    queryKey: ['obras'],
    queryFn: api.obras,
    refetchInterval: (q) => (q.state.data?.some((o) => o.estado === 'leyendo') ? 4000 : false),
  });
  const { data: directas } = useDirectas();
  const empezar = useMutation({
    mutationFn: (e: Entrada) => api.crearObra(nombreDe(e), e.pdf ?? null),
    onSuccess: (obra, { mensaje, lista }) => {
      if (mensaje) porEnviar.set(obra.id, mensaje);
      if (lista) porRevisar.set(obra.id, lista);
      cache.setQueryData(['obra', obra.id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
      void ir(`/obras/${obra.id}`);
    },
  });
  const enviar = async (texto: string) => {
    setProblema(null);
    const lista = listaPegada(texto);
    if (!lista && texto.length > 2000) {
      setProblema('Escribe hasta 2.000 letras por mensaje.');
      throw new Error('largo');
    }
    return empezar.mutateAsync(lista ? { lista } : { mensaje: texto });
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
    <main className="flex flex-1 flex-col md:min-h-0 md:flex-row">
      <section
        aria-label="Agente"
        className="anim-entrar flex flex-col justify-center gap-4 border-b border-borde bg-white p-4 sm:gap-5 sm:p-6 md:w-[21rem] md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 lg:w-[26rem] lg:p-8 xl:w-[32rem]"
      >
        <div className="space-y-1.5 sm:space-y-2">
          <h1 className="text-xl font-bold sm:text-2xl">Hola, {nombre.split(' ')[0]}. ¿Qué necesitas comprar?</h1>
          <p className="text-sm text-tenue">
            Escríbelo, pega tu lista o adjunta un Excel o una especificación técnica en PDF. El agente cotiza y tú apruebas.
          </p>
        </div>
        <Compositor
          enviar={enviar}
          adjuntar={(a) => void adjuntar(a)}
          ocupado={empezar.isPending}
          ayuda="Escribe qué materiales necesitas o qué vas a construir"
          lineas={3}
        />
        {empezar.isPending ? <p className="text-sm text-tenue">Preparando tu pedido…</p> : null}
        <Aviso error={problema ?? empezar.error} />
        <div className="space-y-2">
          {EJEMPLOS.map((e) => (
            <Boton
              key={e}
              estilo="borde"
              disabled={empezar.isPending}
              className="w-full justify-start py-2.5 text-left font-normal leading-snug"
              onClick={() => void enviar(e).catch(() => undefined)}
            >
              {e}
            </Boton>
          ))}
        </div>
      </section>

      <section
        aria-label="Tus compras"
        className="anim-entrar min-w-0 flex-1 space-y-4 p-4 sm:p-6 md:overflow-y-auto lg:p-8"
      >
        <div className="mx-auto max-w-4xl space-y-4">
          <h2 className="text-lg font-bold">Tus compras</h2>
          <Aviso error={obras.error} />
          {obras.isPending ? <Cargando /> : null}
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
        </div>
      </section>
    </main>
  );
}
