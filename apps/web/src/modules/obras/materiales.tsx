import { List, Plus, Search, Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { VistaObra } from '@aswo/contracts';
import { Aviso, Boton, TARJETA } from '../../ui/piezas';
import { Buscador } from '../catalogo/buscador';
import { AMano, deProducto, Lineas } from '../cotizaciones/lista';
import { PanelAgente } from './agente';
import { useLista } from './usar-obra';

const FORMAS = [
  { clave: 'catalogo', nombre: 'Buscar en el catálogo', Icono: Search },
  { clave: 'agente', nombre: 'Pedir ayuda al agente', Icono: Sparkles },
] as const;

/** Elegir materiales sin especificación: del catálogo, a mano o con recomendaciones del agente. */
export function PanelMateriales({ obra }: { obra: VistaObra }) {
  const { error, agregar, guardar, quitar } = useLista(obra.id);
  const [forma, setForma] = useState<(typeof FORMAS)[number]['clave']>('catalogo');
  const [aMano, setAMano] = useState(false);
  const { lista } = obra;
  const cotizar = (
    <Link
      to={`/obras/${obra.id}/cotizar`}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-acento px-4 text-sm font-semibold hover:bg-acento-claro"
    >
      <Send size={16} aria-hidden />
      Cotizar
    </Link>
  );

  return (
    <div className={`grid items-start gap-5 lg:grid-cols-[1fr_24rem] ${lista.length ? 'pb-20 lg:pb-0' : ''}`}>
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {FORMAS.map(({ clave, nombre, Icono }) => (
            <button
              key={clave}
              type="button"
              aria-pressed={forma === clave}
              onClick={() => setForma(clave)}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${
                forma === clave ? 'border-marca bg-marca text-white' : 'border-borde bg-white hover:bg-suave'
              }`}
            >
              <Icono size={18} className="shrink-0" aria-hidden />
              {nombre}
            </button>
          ))}
        </div>
        {/* Se ocultan sin desmontar: cambiar de una a otra no pierde la búsqueda ni la respuesta en camino. */}
        <div className={forma === 'catalogo' ? '' : 'hidden'}>
          <Buscador
            elegir={(p) => agregar(deProducto(p))}
            enLista={(p) => lista.find((l) => l.clave === `p${p.id}`)?.cantidad ?? 0}
          />
        </div>
        <div className={forma === 'agente' ? '' : 'hidden'}>
          <PanelAgente obra={obra} visible={forma === 'agente'} />
        </div>
      </div>

      <section
        id="lista"
        aria-label="Tu lista"
        className={`${TARJETA} flex min-w-0 scroll-mt-4 flex-col p-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Tu lista{lista.length ? ` (${lista.length})` : ''}</h2>
          <Boton estilo="borde" onClick={() => setAMano(true)}>
            <Plus size={16} aria-hidden />A mano
          </Boton>
        </div>
        <div className="mt-2 empty:hidden">
          <Aviso error={error} />
        </div>
        {lista.length ? (
          <>
            <div className="min-h-0 lg:overflow-y-auto">
              <Lineas lineas={lista} cambiar={guardar} quitar={quitar} />
            </div>
            <div className="mt-4 hidden lg:grid">{cotizar}</div>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-tenue">
            Agrega productos del catálogo o cuéntale al agente qué vas a construir.
          </p>
        )}
      </section>

      {lista.length ? (
        <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-borde bg-white p-3 lg:hidden">
          <a href="#lista" className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold">
            <List size={18} aria-hidden />
            {lista.length === 1 ? '1 material' : `${lista.length} materiales`}
          </a>
          {cotizar}
        </div>
      ) : null}
      {aMano ? <AMano agregar={agregar} cerrar={() => setAMano(false)} /> : null}
    </div>
  );
}
