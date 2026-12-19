import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Minus, Plus, ShoppingCart, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { LineaLista, MAX_MATERIALES, sumarLineas } from '@aswo/contracts';
import { api, edicion } from '../../lib/api';
import { numero, pesos } from '../../ui/formato';
import { Aviso, Boton, TARJETA } from '../../ui/piezas';
import { useUsuario } from '../cuentas/sesion';
import { VentanaCarga } from '../obras/carga';
import { Explorador } from './explorador';

const IVA = 1.19;

/** La lista que se arma antes de crear la compra. Queda en este equipo, una por persona. */
function useBorrador(usuario: string) {
  const clave = `aswo.lista.${usuario}`;
  const [lineas, setLineas] = useState<LineaLista[]>(() => {
    try {
      return LineaLista.array().parse(JSON.parse(localStorage.getItem(clave) ?? '[]'));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(clave, JSON.stringify(lineas));
    } catch {
      // Sin almacenamiento, la lista dura mientras la pantalla esté abierta.
    }
  }, [clave, lineas]);
  return {
    lineas,
    guardar: (...nuevas: LineaLista[]) =>
      setLineas((antes) => [...new Map([...antes, ...nuevas].map((l) => [l.clave, l])).values()]),
    agregar: (nuevas: LineaLista[]) => setLineas((antes) => sumarLineas(antes, nuevas)),
    quitar: (c: string) => setLineas((antes) => antes.filter((l) => l.clave !== c)),
    /** Borra también lo guardado: al salir de la pantalla ya no alcanza a hacerlo el efecto. */
    vaciar: () => {
      setLineas([]);
      try {
        localStorage.removeItem(clave);
      } catch {
        // Sin almacenamiento no hay nada que borrar.
      }
    },
  };
}

export function PaginaCatalogo() {
  const ir = useNavigate();
  const cache = useQueryClient();
  const { lineas, guardar, agregar, quitar, vaciar } = useBorrador(useUsuario().id);
  const [importando, setImportando] = useState(false);
  // Si falla a la mitad, el segundo intento sigue con la misma compra.
  const creada = useRef<string | null>(null);
  const revisar = useMutation({
    mutationFn: async () => {
      creada.current ??= (await api.crearObra(`Pedido del ${new Date().toLocaleDateString('es-CL')}`, null)).id;
      return api.editar(edicion.guardarEnLista(creada.current, lineas));
    },
    onSuccess: (obra) => {
      cache.setQueryData(['obra', obra.id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
      vaciar();
      void ir(`/obras/${obra.id}?ver=materiales`);
    },
  });
  const total = Math.round(lineas.reduce((s, l) => s + (l.referencia ?? 0) * l.cantidad, 0));
  const neto = Math.round(total / IVA);
  const sinPrecio = lineas.filter((l) => l.referencia === null).length;
  const sobran = lineas.length - MAX_MATERIALES;
  const cuantos = `${lineas.length} ${lineas.length === 1 ? 'material' : 'materiales'}`;
  const botonRevisar = (className = '') => (
    <Boton
      className={className}
      disabled={!lineas.length || sobran > 0}
      cargando={revisar.isPending}
      onClick={() => revisar.mutate()}
    >
      Revisar carrito
      <ChevronRight size={16} aria-hidden />
    </Boton>
  );

  const lista = (
    <aside aria-label="Tu lista" className={`${TARJETA} min-w-0 space-y-4 p-5 lg:sticky lg:top-4 lg:col-span-5`}>
      <div className="flex min-h-6 items-center justify-between">
        <h2 className="font-semibold">
          Tu lista
          {lineas.length ? <span className="ml-2 text-sm font-normal text-tenue">{cuantos}</span> : null}
        </h2>
        {lineas.length ? (
          <button
            type="button"
            onClick={vaciar}
            className="-my-2 min-h-10 text-sm font-medium text-tenue hover:text-red-700"
          >
            Vaciar
          </button>
        ) : null}
      </div>
      {lineas.length ? (
        <ul className="max-h-[40vh] divide-y divide-borde overflow-y-auto pr-1">
          {lineas.map((l) => (
            <li key={l.clave} className="space-y-1 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <p className="line-clamp-2 min-w-0 pt-1 text-sm font-medium break-words">{l.nombre}</p>
                <button
                  type="button"
                  onClick={() => quitar(l.clave)}
                  aria-label={`Quitar ${l.nombre}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center rounded-lg border border-borde">
                  <button
                    type="button"
                    aria-label={`Quitar uno de ${l.nombre}`}
                    onClick={() => (l.cantidad > 1 ? guardar({ ...l, cantidad: l.cantidad - 1 }) : quitar(l.clave))}
                    className="flex h-9 w-9 items-center justify-center rounded-l-lg hover:bg-suave"
                  >
                    <Minus size={14} aria-hidden />
                  </button>
                  <span className="min-w-8 px-1 text-center font-semibold tabular-nums">{numero(l.cantidad)}</span>
                  <button
                    type="button"
                    aria-label={`Sumar uno de ${l.nombre}`}
                    onClick={() => guardar({ ...l, cantidad: l.cantidad + 1 })}
                    className="flex h-9 w-9 items-center justify-center rounded-r-lg hover:bg-suave"
                  >
                    <Plus size={14} aria-hidden />
                  </button>
                </div>
                <span className="font-semibold tabular-nums">
                  {l.referencia === null ? 'Por cotizar' : pesos(l.referencia * l.cantidad)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed border-borde px-4 py-8 text-center text-sm text-tenue">
          <ShoppingCart size={22} className="mx-auto mb-2" aria-hidden />
          Agrega materiales para armar tu cotización.
        </div>
      )}
      <dl className="space-y-2 border-t border-borde pt-4 text-sm tabular-nums">
        <div className="flex justify-between text-texto">
          <dt>Subtotal neto</dt>
          <dd>{pesos(neto)}</dd>
        </div>
        <div className="flex justify-between text-texto">
          <dt>IVA incluido (19%)</dt>
          <dd>{pesos(total - neto)}</dd>
        </div>
        <div className="flex items-baseline justify-between pt-2">
          <dt className="font-medium">Total estimado</dt>
          <dd className="text-xl font-bold">{pesos(total)}</dd>
        </div>
      </dl>
      {lineas.length ? (
        <p className="text-xs text-tenue">
          Precios de referencia de las tiendas. El precio final lo cotizan los proveedores.
          {sinPrecio ? ` ${sinPrecio} sin precio.` : ''}
        </p>
      ) : null}
      <Aviso
        error={
          sobran > 0 ? `Máximo ${MAX_MATERIALES} materiales por compra. Quita ${numero(sobran)}.` : revisar.error
        }
      />
      {botonRevisar('w-full')}
    </aside>
  );

  return (
    <main className="anim-entrar mx-auto w-full max-w-[1200px] space-y-5 px-4 pt-6 pb-10 md:px-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">Cotización manual</h1>
          <p className="mt-1 text-sm text-tenue">
            Busca materiales y agrégalos a tu lista. Luego comparamos precios por ti.
          </p>
        </div>
        <Boton estilo="borde" className="shrink-0" aria-label="Importar Excel" onClick={() => setImportando(true)}>
          <Upload size={16} aria-hidden />
          <span className="hidden sm:inline">Importar Excel</span>
        </Boton>
      </div>

      <Explorador lineas={lineas} guardar={guardar} quitar={quitar} lado={lista} />

      {/* En celular la lista queda al final: el total y el botón siguen a la vista, sobre el menú. */}
      {lineas.length ? (
        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center gap-4 border-t border-borde bg-white px-4 py-3 md:bottom-0 md:-mx-6 md:px-6 lg:hidden">
          <p className="min-w-0 flex-1">
            <span className="block text-xs text-tenue">{cuantos} · total estimado</span>
            <span className="block truncate text-lg font-bold tabular-nums">{pesos(total)}</span>
          </p>
          {botonRevisar()}
        </div>
      ) : null}

      {importando ? (
        <VentanaCarga inicial={null} agregar={agregar} cerrar={() => setImportando(false)} />
      ) : null}
    </main>
  );
}
