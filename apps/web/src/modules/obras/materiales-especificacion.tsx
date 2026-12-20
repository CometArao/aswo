import { ArrowRight, Check, ListChecks, TriangleAlert } from 'lucide-react';
import type { VistaMaterialesEspecificacion, VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, TARJETA } from '../../ui/piezas';
import { useCambiarObra } from './usar-obra';

const MOTIVO: Record<VistaMaterialesEspecificacion['pendientes'][number]['motivo'], string> = {
  cantidad: 'Falta la cantidad',
  unidad: 'La unidad no dice cuánto material lleva',
  diseno: 'Falta aprobar el diseño',
};

/** De las partidas a la lista: todos los materiales juntos, con el cálculo a la vista y un solo botón. */
export function PanelMateriales({ obra, seguir }: { obra: VistaObra; seguir?: () => void }) {
  const pasar = useCambiarObra(obra.id, () => api.pasarEspecificacionALista(obra.id));
  const v = obra.especificados;
  if (!v || !(v.materiales.length + v.pendientes.length + v.porRevisar.length)) return null;
  const { materiales, pendientes, porRevisar } = v;
  const todo = materiales.length > 0 && v.enLista === materiales.length;
  return (
    <section className={`${TARJETA} space-y-4 p-5`} aria-label="Materiales de la especificación">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
          <ListChecks size={20} aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <h3 className="font-bold text-marca">Materiales de la especificación</h3>
          <p className="text-sm text-tenue">
            {materiales.length
              ? `${materiales.length} ${materiales.length === 1 ? 'material calculado' : 'materiales calculados'}, sumados entre todas las partidas.`
              : 'Completa las cantidades de abajo y aquí aparece lo que hay que comprar.'}
            {pendientes.length ? ` Faltan datos en ${pendientes.length === 1 ? '1 partida' : `${pendientes.length} partidas`}.` : ''}
          </p>
        </div>
      </div>

      {materiales.length ? (
        <ul className="max-h-112 divide-y divide-borde/60 overflow-y-auto">
          {materiales.map((m) => (
            <li key={m.clave} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold break-words">{m.nombre}</p>
                <p className="text-xs break-words text-tenue">{m.desarrollo}</p>
              </div>
              <p className="shrink-0 text-right font-bold whitespace-nowrap text-marca tabular-nums">
                {numero(m.cantidad)} {m.unidad}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {materiales.some((m) => m.supuesto) ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
          Los rendimientos y pérdidas son valores de referencia: la especificación no los indica. Confírmalos con la ficha
          técnica de cada producto.
        </p>
      ) : null}

      {pendientes.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-marca">
            {pendientes.length === 1 ? '1 partida todavía no entra' : `${pendientes.length} partidas todavía no entran`}
          </summary>
          <ul className="mt-2 divide-y divide-borde text-sm">
            {pendientes.map((p) => (
              <li key={p.partida} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                <span className="min-w-0 break-words">
                  <span className="text-tenue">{p.partida}</span> {p.nombre}
                </span>
                <span className="text-xs text-acento-texto">{MOTIVO[p.motivo]}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {porRevisar.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-marca">
            {porRevisar.length === 1 ? '1 material sin cantidad' : `${porRevisar.length} materiales sin cantidad`}: agrégalos tú
          </summary>
          <p className="mt-1 text-xs text-tenue">El documento los pide, pero no dice cuánto llevan.</p>
          <ul className="mt-2 divide-y divide-borde text-sm">
            {porRevisar.map((m, i) => (
              <li key={i} className="py-1.5 break-words">
                <span className="text-tenue">{m.partida}</span> {m.material}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {materiales.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-suave p-3">
          <p className="flex items-center gap-2 text-sm">
            {todo ? <Check size={16} className="text-acento-texto" aria-hidden /> : null}
            {todo
              ? 'Ya están en tu lista.'
              : v.enLista
                ? 'Cambiaron las cantidades: actualiza la lista.'
                : 'Revísalos y pásalos a la lista para cotizar.'}
          </p>
          {todo && !seguir ? null : (
            <Boton cargando={pasar.isPending} onClick={() => (todo ? seguir?.() : pasar.mutate(undefined))}>
              {todo ? 'Seguir al pedido' : v.enLista ? 'Actualizar la lista' : 'Pasar a la lista'}
              {todo ? <ArrowRight size={16} aria-hidden /> : null}
            </Boton>
          )}
        </div>
      ) : null}
      <Aviso error={pasar.error} />
    </section>
  );
}
