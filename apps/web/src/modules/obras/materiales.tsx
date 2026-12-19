import { FileSpreadsheet, Plus } from 'lucide-react';
import { useState } from 'react';
import type { VistaObra } from '@aswo/contracts';
import { Aviso, Boton, Pestanas, TARJETA } from '../../ui/piezas';
import { Buscador } from '../catalogo/buscador';
import { AMano, deProducto, Lineas } from '../cotizaciones/lista';
import { useLista } from './usar-obra';

/** Lo que se va a comprar: lo que pidió la persona, lo que eligió y lo que recomendó el agente. */
export function PanelMateriales({ obra, cargar, seguir }: { obra: VistaObra; cargar: () => void; seguir: () => void }) {
  const { error, agregar, guardar, quitar } = useLista(obra.id);
  const [elegida, setElegida] = useState<'lista' | 'catalogo' | null>(null);
  const [aMano, setAMano] = useState(false);
  const { lista } = obra;
  const parte = elegida ?? (lista.length ? 'lista' : 'catalogo');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pestanas
          nombre="Materiales"
          opciones={{ lista: `Tu lista${lista.length ? ` (${lista.length})` : ''}`, catalogo: 'Catálogo' }}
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
      <Aviso error={error} />

      {/* Se oculta sin desmontar: volver no pierde la búsqueda. */}
      <div className={parte === 'catalogo' ? '' : 'hidden'}>
        <Buscador
          elegir={(p) => agregar(deProducto(p))}
          enLista={(p) => lista.find((l) => l.clave === `p${p.id}`)?.cantidad ?? 0}
        />
      </div>
      {parte === 'lista' ? (
        <section className={`${TARJETA} p-4`} aria-label="Tu lista">
          {lista.length ? (
            <Lineas lineas={lista} cambiar={(l) => guardar(l)} quitar={quitar} />
          ) : (
            <p className="py-6 text-center text-sm text-tenue">Tu lista está vacía.</p>
          )}
        </section>
      ) : null}
      {lista.length ? (
        <Boton onClick={seguir} className="w-full sm:w-auto">
          Seguir con el pedido
        </Boton>
      ) : null}
      {aMano ? <AMano agregar={agregar} cerrar={() => setAMano(false)} /> : null}
    </div>
  );
}
