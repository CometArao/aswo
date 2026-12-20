import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Download, FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AdjuntoLicitacion, DestinoAdjunto, VistaObra } from '@aswo/contracts';
import { api, urlAdjunto } from '../../lib/api';
import { Aviso, Boton } from '../../ui/piezas';
import { useCambiarObra } from './usar-obra';

const DESTINO: Record<DestinoAdjunto, string> = {
  especificacion: 'Especificación técnica',
  itemizado: 'Itemizado',
  planos: 'Plano',
  otro: 'Para leer',
};

export function useAdjuntos(codigo: string, activo = true) {
  return useQuery({
    queryKey: ['adjuntos-licitacion', codigo],
    queryFn: () => api.adjuntosLicitacion(codigo),
    enabled: activo,
    staleTime: 10 * 60_000,
  });
}

/** Lista de los archivos publicados, con a dónde va cada uno y un enlace para abrirlo. */
export function ListaAdjuntos({ codigo, adjuntos, obra }: { codigo: string; adjuntos: AdjuntoLicitacion[]; obra?: VistaObra }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {adjuntos.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-2">
          <FileText size={15} className="shrink-0 text-tenue" aria-hidden />
          <a
            href={`/api${urlAdjunto(codigo, a.id)}`}
            className="min-w-0 flex-1 break-words underline decoration-borde underline-offset-2 hover:decoration-marca"
          >
            {a.nombre}
          </a>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              a.destino === 'otro' ? 'bg-borde/70 text-tenue' : 'bg-acento-fondo text-acento-texto'
            }`}
          >
            {DESTINO[a.destino]}
          </span>
          {obra && a.destino !== 'otro' && (esteEnLaObra(obra, a) || (a.destino === 'especificacion' && yaEnLaObra(obra, a))) ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
              <CircleCheck size={14} aria-hidden /> En la obra
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Antes de crear la obra: qué archivos trae la Compra Ágil y que se suben solos. */
export function AdjuntosAntesDeCrear({ codigo }: { codigo: string }) {
  const adjuntos = useAdjuntos(codigo);
  return (
    <section className="space-y-2 rounded-xl border border-borde bg-suave p-4">
      <h3 className="text-sm font-semibold">Especificación, itemizado y planos</h3>
      {adjuntos.isPending ? <p className="text-sm text-tenue">Buscando los archivos en Mercado Público…</p> : null}
      {adjuntos.data?.length === 0 ? <p className="text-sm text-tenue">Esta Compra Ágil no publicó especificación técnica, itemizado ni planos.</p> : null}
      {adjuntos.data?.length ? (
        <>
          <p className="text-sm text-tenue">
            Al crear la obra los subo solos, cada uno en su lugar. No necesitas bajarlos del portal.
          </p>
          <ListaAdjuntos codigo={codigo} adjuntos={adjuntos.data} />
        </>
      ) : null}
      <Aviso error={adjuntos.error} />
    </section>
  );
}

/** Si la obra ya tiene algo en el lugar de ese adjunto (subido por la persona o traído antes). */
function yaEnLaObra(obra: VistaObra, a: AdjuntoLicitacion): boolean {
  if (a.destino === 'especificacion') return obra.paginas > 0 || obra.estado === 'leyendo' || obra.estado === 'error';
  if (a.destino === 'itemizado') return Boolean(obra.itemizado);
  if (a.destino === 'planos') return Boolean(obra.planos);
  return false;
}

/** Lo que falta en la obra y viene en los adjuntos: solo se sube eso, sin pisar lo que la persona ya subió. */
const porSubir = (obra: VistaObra, adjuntos: AdjuntoLicitacion[]) => adjuntos.filter((a) => a.destino !== 'otro' && !yaEnLaObra(obra, a));

/** Si ese mismo archivo es el que quedó en la obra. */
function esteEnLaObra(obra: VistaObra, a: AdjuntoLicitacion): boolean {
  const base = a.nombre.replace(/\.(docx|pdf)$/i, '').toLowerCase();
  if (a.destino === 'itemizado') return obra.itemizado?.archivo.toLowerCase() === a.nombre.toLowerCase();
  if (a.destino === 'planos') return Boolean(obra.planos?.laminas.some((l) => l.nombre.toLowerCase().startsWith(base)));
  return false;
}

/**
 * En la obra: baja los adjuntos de la Compra Ágil y los sube como si la persona los hubiera elegido.
 * La primera vez lo hace solo; después queda el botón por si se quiere repetir.
 */
export function AdjuntosCompraAgil({ obra }: { obra: VistaObra }) {
  const codigo = obra.licitacion!.codigo;
  const adjuntos = useAdjuntos(codigo);
  const [paso, setPaso] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  const [hecho, setHecho] = useState<string[]>([]);
  const faltan = adjuntos.data ? porSubir(obra, adjuntos.data) : [];

  const traer = useCambiarObra(obra.id, async (lista: AdjuntoLicitacion[]) => {
    let vista = obra;
    const fallas: string[] = [];
    const listos: string[] = [];
    const intentar = async (nombres: string, subir: () => Promise<VistaObra>) => {
      try {
        vista = await subir();
        listos.push(nombres);
      } catch (e) {
        fallas.push(`${nombres}: ${e instanceof Error ? e.message : 'no se pudo subir'}`);
      }
    };
    const de = (d: DestinoAdjunto) => lista.filter((a) => a.destino === d);
    for (const a of de('itemizado')) {
      setPaso(`Subiendo el itemizado ${a.nombre}…`);
      await intentar(a.nombre, async () => api.subirItemizado(obra.id, await api.bajarAdjunto(codigo, a)));
    }
    const planos = de('planos');
    if (planos.length) {
      setPaso(`Subiendo ${planos.length === 1 ? 'el plano' : `${planos.length} planos`}…`);
      await intentar(planos.map((a) => a.nombre).join(', '), async () =>
        api.subirPlanos(obra.id, await Promise.all(planos.map((a) => api.bajarAdjunto(codigo, a)))),
      );
    }
    // La especificación al final: su lectura toma un rato y no frena lo demás.
    for (const a of de('especificacion')) {
      setPaso(`Subiendo la especificación ${a.nombre}…`);
      await intentar(a.nombre, async () => api.subirDocumento(obra.id, await api.bajarAdjunto(codigo, a)));
    }
    setPaso(null);
    setProblemas(fallas);
    setHecho(listos);
    return vista;
  });

  // La primera vez que se abre la obra, se traen solos.
  const yaIntento = useRef(false);
  useEffect(() => {
    const clave = `adjuntos-traidos-${obra.id}`;
    if (yaIntento.current || !faltan.length || traer.isPending || sessionStorage.getItem(clave)) return;
    yaIntento.current = true;
    sessionStorage.setItem(clave, '1');
    traer.mutate(faltan);
  }, [faltan, obra.id, traer]);

  if (adjuntos.data?.length === 0) return null;
  return (
    <div className="space-y-3 rounded-xl border border-borde p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 text-sm">
          <h3 className="font-semibold">Especificación, itemizado y planos</h3>
          <p className="text-tenue">Los bajo de Mercado Público y los subo en su lugar: no hace falta descargarlos.</p>
        </div>
        {faltan.length && !traer.isPending ? (
          <Boton estilo="marca" onClick={() => traer.mutate(faltan)}>
            <Download size={16} aria-hidden /> Traer los archivos a la obra
          </Boton>
        ) : null}
      </div>
      {adjuntos.isPending ? <p className="text-sm text-tenue">Buscando los archivos en Mercado Público…</p> : null}
      {adjuntos.data ? <ListaAdjuntos codigo={codigo} adjuntos={adjuntos.data} obra={obra} /> : null}
      {paso ? (
        <p role="status" className="text-sm font-semibold text-marca">
          {paso}
        </p>
      ) : null}
      {hecho.length && !paso ? (
        <p role="status" className="flex items-start gap-2 text-sm text-emerald-800">
          <CircleCheck size={16} className="mt-0.5 shrink-0" aria-hidden /> Subí {hecho.join(', ')}.
        </p>
      ) : null}
      {problemas.length ? (
        <ul role="alert" className="list-disc space-y-0.5 pl-5 text-sm text-red-800">
          {problemas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      <Aviso error={adjuntos.error ?? traer.error} />
    </div>
  );
}
