import { ArrowRight, FileSpreadsheet, Package, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import type { VistaObra } from '@aswo/contracts';
import { pesos } from '../../ui/formato';
import { Aviso, Boton, Pestanas, TARJETA } from '../../ui/piezas';
import { Explorador } from '../catalogo/explorador';
import { AMano, Lineas } from '../cotizaciones/lista';
import { PanelParecidos } from './parecidos';
import { PanelSugeridos, ultimaSugerencia, useSugeridos } from './sugeridos';
import { useLista } from './usar-obra';

type Parte = 'sugeridos' | 'lista' | 'catalogo';

/** Lo que se va a comprar: lo que pidió la persona, lo que eligió y lo que recomendó el agente. */
export function PanelMateriales({ obra, cargar, seguir }: { obra: VistaObra; cargar: () => void; seguir: () => void }) {
  const { error, agregar, guardar, quitar } = useLista(obra.id);
  const sugerencia = ultimaSugerencia(obra);
  const { faltan, visibles } = useSugeridos(obra, sugerencia?.recomendados ?? []);
  // Lo elegido vale hasta que el agente sugiere algo nuevo.
  const [eleccion, setEleccion] = useState<{ parte: Parte; mensaje: number | undefined } | null>(null);
  const setElegida = (parte: Parte) => setEleccion({ parte, mensaje: sugerencia?.mensaje });
  const elegida = eleccion?.mensaje === sugerencia?.mensaje ? eleccion?.parte : undefined;
  const [aMano, setAMano] = useState(false);
  const { lista } = obra;
  const recienSugerido = Boolean(sugerencia) && faltan.length > 0 && !obra.mensajes.slice(sugerencia!.mensaje + 1).some((m) => m.rol !== 'aviso');
  const parte = elegida ?? (recienSugerido ? 'sugeridos' : lista.length ? 'lista' : 'catalogo');
  const conPrecio = lista.filter((l) => l.referencia !== null);
  const totalRef = conPrecio.reduce((s, l) => s + l.referencia! * l.cantidad, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Pestanas
          nombre="Materiales"
          opciones={{
            ...(sugerencia ? { sugeridos: `Sugeridos (${visibles.length})` } : {}),
            lista: `Tu lista${lista.length ? ` (${lista.length})` : ''}`,
            catalogo: 'Catálogo',
          } as Record<Parte, string>}
          valor={parte}
          cambiar={setElegida}
          className="w-full @lg:w-auto"
        />
        <div className="flex w-full gap-2 @lg:ml-auto @lg:w-auto">
          <Boton estilo="borde" onClick={cargar} className="flex-1 @lg:flex-none">
            <FileSpreadsheet size={16} aria-hidden />
            Cargar lista
          </Boton>
          <Boton estilo="borde" onClick={() => setAMano(true)} className="flex-1 @lg:flex-none">
            <Plus size={16} aria-hidden />A mano
          </Boton>
        </div>
      </div>

      {lista.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-borde bg-white px-4 py-3 shadow-xs">
          <div className="min-w-0">
            <p className="text-sm font-bold text-marca">
              {lista.length} {lista.length === 1 ? 'material listo' : 'materiales listos'} para cotizar
            </p>
            <p className="text-xs text-tenue">
              {conPrecio.length
                ? `Referencia en tiendas: ${pesos(totalRef)} IVA incl.`
                : 'Los proveedores cotizarán el precio al enviar el pedido.'}
            </p>
          </div>
          <Boton onClick={seguir} className="w-full @sm:w-auto">
            Seguir con el pedido
            <ArrowRight size={16} aria-hidden />
          </Boton>
        </div>
      ) : null}

      <Aviso error={error} />

      {sugerencia && parte === 'sugeridos' ? (
        <PanelSugeridos obra={obra} recomendados={sugerencia.recomendados} />
      ) : null}

      {/* Se oculta sin desmontar: volver no pierde la búsqueda. */}
      <div className={parte === 'catalogo' ? '' : 'hidden'}>
        <Explorador lineas={lista} guardar={(l) => guardar(l)} quitar={quitar} />
      </div>

      {parte === 'lista' ? <PanelParecidos obra={obra} /> : null}

      {parte === 'lista' ? (
        <section className={`${TARJETA} overflow-hidden`} aria-label="Tu lista">
          {lista.length ? (
            <Lineas lineas={lista} cambiar={(l) => guardar(l)} quitar={quitar} />
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-suave text-tenue">
                <Package size={24} aria-hidden />
              </span>
              <div className="space-y-1">
                <p className="font-semibold text-marca">Tu lista aún está vacía</p>
                <p className="max-w-sm text-sm text-tenue">
                  Pide materiales al agente en el chat, explora el catálogo con fotos o sube un Excel/CSV.
                </p>
              </div>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                <Boton estilo="marca" onClick={() => setElegida('catalogo')}>
                  <Search size={16} aria-hidden />
                  Explorar catálogo
                </Boton>
                <Boton estilo="borde" onClick={cargar}>
                  <FileSpreadsheet size={16} aria-hidden />
                  Cargar Excel o lista
                </Boton>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {lista.length > 4 && parte === 'lista' ? (
        <div className="flex justify-end">
          <Boton onClick={seguir} className="w-full @sm:w-auto">
            Seguir con el pedido
            <ArrowRight size={16} aria-hidden />
          </Boton>
        </div>
      ) : null}

      {aMano ? <AMano agregar={agregar} cerrar={() => setAMano(false)} /> : null}
    </div>
  );
}
