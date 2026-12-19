import { ArrowLeft, FileUp, RotateCw, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../../lib/api';
import { Aviso, Boton, Cargando } from '../../ui/piezas';
import { PanelAgente } from './agente';
import { Ficha } from './ficha';
import { PanelMateriales } from './materiales';
import { useCambiarObra, useObra } from './usar-obra';

const PARTES = { materiales: 'Materiales', especificacion: 'Especificación técnica' } as const;
const VISTAS = { ficha: 'Ficha', agente: 'Agente' } as const;

export function PaginaObra() {
  const { id = '' } = useParams();
  const { data: obra, error } = useObra(id);
  const leer = useCambiarObra(id, () => api.leerDeNuevo(id));
  const subir = useCambiarObra(id, (archivo: File) => api.subirDocumento(id, archivo));
  const [consulta, setConsulta] = useSearchParams();
  // Sin documento ni partidas se parte por elegir materiales: la especificación es opcional.
  const pedida = consulta.get('ver');
  const parte =
    pedida === 'materiales' || pedida === 'especificacion'
      ? pedida
      : obra && (obra.paginas || obra.ficha.partidas.length)
        ? 'especificacion'
        : 'materiales';
  // En celular se ve una a la vez; en pantalla grande, las dos.
  const [vista, setVista] = useState<keyof typeof VISTAS>('ficha');

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-4">
      <div className="flex items-center gap-2">
        <Link
          to="/obras"
          aria-label="Volver a las obras"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white"
        >
          <ArrowLeft size={20} />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold">{obra?.nombre ?? 'Obra'}</h1>
        {obra ? (
          <Link
            to={`/obras/${id}/cotizar`}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-borde bg-white px-4 text-sm font-semibold hover:bg-suave"
          >
            <Send size={16} aria-hidden />
            Cotizaciones
          </Link>
        ) : null}
      </div>

      {!obra ? error ? <Aviso error={error} /> : <Cargando /> : null}

      {obra ? (
        <div className="flex gap-1 border-b border-borde" role="group" aria-label="Partes de la obra">
          {Object.entries(PARTES).map(([clave, nombre]) => (
            <button
              key={clave}
              type="button"
              aria-pressed={parte === clave}
              onClick={() => setConsulta({ ver: clave }, { replace: true })}
              className={`-mb-px min-h-11 border-b-2 px-3 text-sm font-semibold whitespace-nowrap ${
                parte === clave ? 'border-acento' : 'border-transparent text-tenue hover:text-marca'
              }`}
            >
              {nombre}
              {clave === 'materiales' && obra.lista.length ? ` (${obra.lista.length})` : ''}
              {clave === 'especificacion' && !obra.paginas ? <span className="hidden font-normal sm:inline"> · opcional</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {obra && parte === 'materiales' ? <PanelMateriales obra={obra} /> : null}

      {parte === 'especificacion' ? (
        <>
          {obra?.estado === 'leyendo' ? (
            <div className="rounded-xl border border-borde bg-white">
              <Cargando texto={`Leyendo ${obra.paginas} páginas. Puede tardar unos minutos; puedes salir y volver.`} />
            </div>
          ) : null}

          {obra?.estado === 'error' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
              <p className="text-red-700">
                <strong>No se pudo leer el documento.</strong> {obra.error} También puedes completar la ficha a mano.
              </p>
              <Boton estilo="borde" cargando={leer.isPending} onClick={() => leer.mutate(undefined)}>
                <RotateCw size={16} aria-hidden />
                Leer de nuevo
              </Boton>
              <Aviso error={leer.error} />
            </div>
          ) : null}

          {obra && obra.estado !== 'leyendo' && obra.paginas === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-borde bg-white p-4 text-sm">
              <p className="text-tenue">
                <strong className="text-texto">Esta obra no tiene especificación técnica.</strong> Es opcional: si la subes, la
                IA completa la ficha y mantiene lo que ya confirmaste.
              </p>
              <label
                className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-borde px-4 font-semibold hover:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento ${subir.isPending ? 'pointer-events-none opacity-60' : ''}`}
              >
                <FileUp size={16} aria-hidden />
                {subir.isPending ? 'Subiendo…' : 'Subir PDF'}
                <input
                  type="file"
                  accept="application/pdf"
                  className="sr-only"
                  disabled={subir.isPending}
                  onChange={(e) => {
                    const archivo = e.target.files?.[0];
                    e.target.value = '';
                    if (archivo) subir.mutate(archivo);
                  }}
                />
              </label>
              <Aviso error={subir.error} />
            </div>
          ) : null}

          {obra && obra.estado !== 'leyendo' ? (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-borde p-1 lg:hidden">
                {Object.entries(VISTAS).map(([clave, nombre]) => (
                  <button
                    key={clave}
                    type="button"
                    aria-pressed={vista === clave}
                    onClick={() => setVista(clave as keyof typeof VISTAS)}
                    className={`min-h-11 rounded-md text-sm font-semibold ${vista === clave ? 'bg-white' : 'text-tenue'}`}
                  >
                    {nombre}
                  </button>
                ))}
              </div>
              <div className="grid items-start gap-5 lg:grid-cols-[1fr_26rem]">
                <div className={`min-w-0 ${vista === 'ficha' ? '' : 'hidden lg:block'}`}>
                  <Ficha obra={obra} />
                </div>
                <div className={`min-w-0 lg:sticky lg:top-4 ${vista === 'agente' ? '' : 'hidden lg:block'}`}>
                  <PanelAgente obra={obra} />
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
