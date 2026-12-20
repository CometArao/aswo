import { Check, Plus, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { estaDescartado, lineaDeProducto, mismoMaterial, NOMBRE_TIENDA, type LineaLista, type Producto, type Recomendado, type VistaObra } from '@aswo/contracts';
import { numero, pesos } from '../../ui/formato';
import { Aviso, Boton, TARJETA } from '../../ui/piezas';
import { DetalleProducto, FotoProducto } from '../catalogo/buscador';
import { Parecido } from './parecidos';
import { Sumar } from '../catalogo/explorador';
import { useDescartes, useLista } from './usar-obra';

/** Lo último que recomendó el agente y en qué mensaje. null = todavía no recomienda nada. */
export function ultimaSugerencia({ mensajes }: VistaObra): { mensaje: number; recomendados: Recomendado[] } | null {
  for (let i = mensajes.length - 1; i >= 0; i--) {
    const { recomendados } = mensajes[i]!;
    if (recomendados.length) return { mensaje: i, recomendados };
  }
  return null;
}

/** Un material está listo si se eligió una de sus opciones o se agregó con su nombre. */
const yaElegido = (lista: LineaLista[], r: Recomendado) =>
  lista.some((l) => l.nombre === r.nombre || r.opciones.some((p) => l.clave === `p${p.id}`));

/** Las sugerencias frente a la lista: lo usan la conversación y el panel del lado. */
export function useSugeridos(obra: VistaObra, recomendados: Recomendado[]) {
  const { agregar, guardar, quitar, error } = useLista(obra.id);
  const { descartar, error: errorDescarte } = useDescartes(obra.id);
  const tiene = (r: Recomendado) => yaElegido(obra.lista, r);
  // Si igual lo agregó, se sigue viendo.
  const fuera = (r: Recomendado) => !tiene(r) && estaDescartado(r.nombre, obra.descartados);
  const visibles = recomendados.filter((r) => !fuera(r));
  const faltan = visibles.filter((r) => !tiene(r));
  const sugerida = (r: Recomendado): LineaLista =>
    r.opciones[0]
      ? lineaDeProducto(r.opciones[0], r.cantidad ?? 1)
      : {
          clave: crypto.randomUUID(),
          nombre: r.nombre,
          unidad: 'un',
          cantidad: r.cantidad ?? 1,
          nota: '',
          referencia: null,
        };
  return {
    agregar,
    guardar,
    quitar,
    error: error ?? errorDescarte,
    tiene,
    visibles,
    descartados: recomendados.filter(fuera),
    descartar,
    /** Vuelve a servir aunque se haya descartado con un nombre más corto. */
    devolver: (nombre: string) =>
      obra.descartados.filter((d) => mismoMaterial(d, nombre)).forEach((d) => descartar(d, false)),
    faltan,
    sugerida,
    enLista: (id: number) => obra.lista.find((l) => l.clave === `p${id}`)?.cantidad ?? 0,
    /** Solo lo que está en el catálogo: un parecido o algo que no está lo decide la persona. */
    agregarTodos: () => guardar(...faltan.filter((r) => r.opciones.length).map(sugerida)),
  };
}

/** Lo descartado se puede traer de vuelta. */
export function Descartados({ lista, devolver }: { lista: Recomendado[]; devolver: (nombre: string) => void }) {
  if (!lista.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tenue">
      No lo considero:
      {lista.map((r) => (
        <button
          key={r.nombre}
          type="button"
          onClick={() => devolver(r.nombre)}
          aria-label={`Volver a considerar ${r.nombre}`}
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-borde bg-white px-2.5 font-medium text-texto hover:border-marca"
        >
          <span className="line-through">{r.nombre}</span>
          <Undo2 size={12} aria-hidden />
        </button>
      ))}
    </p>
  );
}

/** Lo que recomendó el agente, en grande: cada material con sus opciones para comparar y sumar. */
export function PanelSugeridos({ obra, recomendados: todos }: { obra: VistaObra; recomendados: Recomendado[] }) {
  const { agregar, guardar, quitar, error, tiene, visibles, descartados, descartar, devolver, faltan, sugerida, enLista, agregarTodos } =
    useSugeridos(obra, todos);
  const recomendados = visibles;
  const [viendo, setViendo] = useState<{ p: Producto; cantidad: number } | null>(null);
  // La primera vez entra con la cantidad que sugirió el agente.
  const fijar = (p: Producto, n: number, sugerido: number) => {
    const linea = obra.lista.find((l) => l.clave === `p${p.id}`);
    if (!linea) agregar(lineaDeProducto(p, sugerido));
    else if (n > 0) guardar({ ...linea, cantidad: n });
    else quitar(linea.clave);
  };

  return (
    <section aria-label="Materiales sugeridos" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">
            {recomendados.length === 1 ? 'El agente te sugiere 1 material' : `El agente te sugiere ${recomendados.length} materiales`}
          </h2>
          <p className="text-sm text-tenue">
            {faltan.length
              ? 'Compara las opciones y suma las que quieras a tu lista.'
              : 'Ya están todos en tu lista.'}
          </p>
        </div>
        {faltan.length ? (
          <Boton onClick={agregarTodos}>
            <Plus size={16} aria-hidden />
            {faltan.length === recomendados.length ? 'Agregar todo' : `Agregar ${faltan.length === 1 ? 'el que falta' : `los ${faltan.length} que faltan`}`}
          </Boton>
        ) : null}
      </div>
      <Aviso error={error} />
      <ul className="grid items-start gap-4 @3xl:grid-cols-2">
        {recomendados.map((r, i) => (
          <li key={i} className={`${TARJETA} overflow-hidden`}>
            <div className="border-b border-borde px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 font-semibold break-words">
                  {r.nombre}
                  {r.cantidad ? <span className="font-normal text-tenue"> · {numero(r.cantidad)}</span> : null}
                </h3>
                {tiene(r) ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-700">
                    <Check size={16} aria-hidden />
                    En tu lista
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => descartar(r.nombre)}
                    aria-label={`No necesito ${r.nombre}`}
                    className="-my-1 min-h-8 shrink-0 text-xs font-medium text-tenue underline underline-offset-2 hover:text-marca"
                  >
                    No lo necesito
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-sm break-words text-tenue">{r.motivo}</p>
            </div>
            {r.opciones.length ? (
              <ul className="divide-y divide-borde">
                {r.opciones.map((p) => (
                  <li key={p.id} className="group flex items-center gap-3 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setViendo({ p, cantidad: r.cantidad ?? 1 })}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <FotoProducto url={p.imagen} />
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-sm font-medium">{p.nombre}</span>
                        <span className="mt-0.5 block text-sm">
                          <strong>{p.precio ? pesos(p.precio) : 'Sin precio'}</strong>
                          <span className="text-tenue"> · {NOMBRE_TIENDA[p.tienda]}</span>
                        </span>
                      </span>
                    </button>
                    <Sumar p={p} cantidad={enLista(p.id)} fijar={(n) => fijar(p, n, r.cantidad ?? 1)} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-3 px-4 py-3 text-sm">
                {r.parecido && !tiene(r) && enLista(r.parecido.producto.id) === 0 ? (
                  <>
                    <p className="text-tenue">No está tal cual en el catálogo. Este es el más parecido:</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Parecido producto={r.parecido.producto} coincide={r.parecido.coincide} falta={r.parecido.falta} />
                      <div className="flex w-full gap-2 sm:w-auto">
                        <Boton
                          estilo="marca"
                          className="flex-1 sm:flex-none"
                          onClick={() => agregar({ ...lineaDeProducto(r.parecido!.producto, r.cantidad ?? 1), nota: `Pedido: ${r.nombre}`.slice(0, 1000) })}
                        >
                          Usar este
                        </Boton>
                        <Boton estilo="borde" className="flex-1 sm:flex-none" onClick={() => agregar(sugerida(r))}>
                          Agregar el mío igual
                        </Boton>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-tenue">
                      Por ahora no fue posible con este material: no encontré «{r.nombre}» ni algo parecido en el catálogo.
                    </p>
                    {tiene(r) ? null : (
                      <button
                        type="button"
                        onClick={() => agregar(sugerida(r))}
                        className="min-h-11 text-sm font-semibold text-marca underline underline-offset-2"
                      >
                        Pedirlo igual a los proveedores
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Descartados lista={descartados} devolver={devolver} />
      {viendo ? (
        <DetalleProducto
          p={viendo.p}
          cantidad={enLista(viendo.p.id)}
          agregar={() => fijar(viendo.p, enLista(viendo.p.id) + 1, viendo.cantidad)}
          cerrar={() => setViendo(null)}
        />
      ) : null}
    </section>
  );
}
