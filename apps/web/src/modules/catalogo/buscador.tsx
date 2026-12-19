import { useInfiniteQuery } from '@tanstack/react-query';
import { Check, ExternalLink, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { TIENDAS, type Producto } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero, pesos, useDemora } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando } from '../../ui/piezas';

export const NOMBRE_TIENDA: Record<(typeof TIENDAS)[number], string> = {
  imperial: 'Imperial',
  construmart: 'Construmart',
  sodimac: 'Sodimac',
  easy: 'Easy',
};

/** "2026-11-23" → "nov 2026". Con hora de mediodía, la zona horaria no cambia el mes. */
export const mes = (fecha: string) =>
  new Date(`${fecha}T12:00:00`).toLocaleDateString('es-CL', { month: 'short', year: 'numeric' });

/** Para empezar sin escribir: búsquedas de obra que el catálogo responde bien. */
const FRECUENTES = [
  'Cemento',
  'Fierro',
  'Pino',
  'OSB',
  'Yeso cartón',
  'Aislante',
  'Techo',
  'Cerámica',
  'Pintura',
  'PVC',
  'Cable',
  'Tornillos',
];

function Foto({ url, grande = false }: { url: string | null; grande?: boolean }) {
  const [falla, setFalla] = useState(false);
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-white text-tenue ${
        grande ? 'h-28 w-full' : 'h-14 w-14 rounded-lg border border-borde'
      }`}
    >
      {url && !falla ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFalla(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <Package size={grande ? 32 : 22} aria-hidden />
      )}
    </span>
  );
}

function Precio({ p }: { p: Producto }) {
  return p.precio ? (
    <p>
      <strong>{pesos(p.precio)}</strong> <span className="text-xs text-tenue">con IVA, {mes(p.precioAl)}</span>
    </p>
  ) : (
    <p className="text-tenue">Sin precio</p>
  );
}

/** Producto que se puede sumar a una lista. */
export function TarjetaProducto({ p, cantidad, agregar }: { p: Producto; cantidad: number; agregar: () => void }) {
  return (
    <li
      className={`flex min-w-0 flex-col gap-2 rounded-xl border bg-white p-3 text-sm ${cantidad ? 'border-marca' : 'border-borde'}`}
    >
      <Foto url={p.imagen} grande />
      <div className="flex-1">
        <p className="line-clamp-3 font-semibold break-words" title={p.nombre}>
          {p.nombre}
        </p>
        <p className="text-xs text-tenue">{[NOMBRE_TIENDA[p.tienda], p.marca].filter(Boolean).join(' · ')}</p>
      </div>
      <Precio p={p} />
      <Boton
        estilo={cantidad ? 'marca' : 'borde'}
        onClick={agregar}
        className="w-full px-2"
        aria-label={cantidad ? `Sumar otro ${p.nombre}. Tienes ${numero(cantidad)}` : `Agregar ${p.nombre}`}
      >
        {cantidad ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
        {cantidad ? `${numero(cantidad)} en tu lista` : 'Agregar'}
      </Boton>
    </li>
  );
}

/** Con `elegir` sirve para escoger un producto; sin él, solo para consultar. */
export function Buscador({
  inicial = '',
  accion = 'Elegir',
  elegir,
  enLista,
}: {
  inicial?: string;
  accion?: string;
  elegir?: (p: Producto) => void;
  /** Cuántos hay en la lista. Con esto los productos se muestran en tarjetas. */
  enLista?: (p: Producto) => number;
}) {
  const [texto, setTexto] = useState(inicial);
  const [tienda, setTienda] = useState('');
  const q = useDemora(texto.trim(), 300);
  const listo = q.length >= 2;
  const { data, error, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['catalogo', q, tienda],
    queryFn: ({ pageParam }) => api.catalogo(q, tienda, pageParam),
    initialPageParam: 1,
    getNextPageParam: (ultima, todas) => (ultima.hayMas ? todas.length + 1 : undefined),
    enabled: listo,
    staleTime: 5 * 60_000,
  });
  const productos = data?.pages.flatMap((p) => p.productos) ?? [];

  return (
    <div className="@container space-y-4">
      <div className="grid gap-3 @md:grid-cols-[1fr_12rem]">
        <Campo
          etiqueta="Buscar producto"
          type="search"
          maxLength={100}
          placeholder="Plancha OSB 11,1"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Tienda</span>
          <select value={tienda} onChange={(e) => setTienda(e.target.value)} className={`${CAJA} h-12 font-normal`}>
            <option value="">Todas</option>
            {TIENDAS.map((t) => (
              <option key={t} value={t}>
                {NOMBRE_TIENDA[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {enLista ? (
        <ul
          className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] @md:mx-0 @md:flex-wrap @md:px-0"
          aria-label="Búsquedas frecuentes"
        >
          {FRECUENTES.map((f) => (
            <li key={f}>
              <button
                type="button"
                aria-pressed={texto === f}
                onClick={() => setTexto(f)}
                className={`min-h-11 rounded-full border px-4 text-sm font-semibold whitespace-nowrap ${
                  texto === f ? 'border-marca bg-marca text-white' : 'border-borde bg-white hover:bg-suave'
                }`}
              >
                {f}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Aviso error={error} />
      {isFetching && !data ? <Cargando texto="Buscando…" /> : null}
      {listo && data && !productos.length ? (
        <p className="p-6 text-center text-sm text-tenue">No encontramos productos con esas palabras.</p>
      ) : null}
      {productos.length && data?.pages[0]?.parecidos ? (
        <p className="text-sm text-tenue">Nada coincide con todas las palabras. Estos son parecidos.</p>
      ) : null}
      {productos.length && enLista ? (
        <ul className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 @xl:grid-cols-3">
          {productos.map((p) => (
            <TarjetaProducto key={p.id} p={p} cantidad={enLista(p)} agregar={() => elegir?.(p)} />
          ))}
        </ul>
      ) : null}
      {productos.length && !enLista ? (
        <ul className="divide-y divide-borde rounded-xl border border-borde bg-white">
          {productos.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
              <Foto url={p.imagen} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">{p.nombre}</p>
                <p className="text-xs text-tenue">{[NOMBRE_TIENDA[p.tienda], p.marca].filter(Boolean).join(' · ')}</p>
                <Precio p={p} />
              </div>
              {elegir ? (
                <Boton estilo="borde" onClick={() => elegir(p)} aria-label={`${accion} ${p.nombre}`}>
                  {accion}
                </Boton>
              ) : p.url ? (
                <a
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ver ${p.nombre} en ${NOMBRE_TIENDA[p.tienda]}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                >
                  <ExternalLink size={18} />
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {hasNextPage ? (
        <Boton estilo="borde" className="w-full" cargando={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          Ver más
        </Boton>
      ) : null}
    </div>
  );
}

export function PaginaCatalogo() {
  return (
    <main className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">Catálogo</h1>
        <p className="text-sm text-tenue">Precios publicados por las tiendas, como referencia. No son cotizaciones.</p>
      </div>
      <Buscador />
    </main>
  );
}
