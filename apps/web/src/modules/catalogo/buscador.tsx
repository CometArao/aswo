import { useInfiniteQuery } from '@tanstack/react-query';
import { Check, ExternalLink, Eye, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { TIENDAS, type Producto } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero, pesos, useDemora } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, Ventana } from '../../ui/piezas';

export const NOMBRE_TIENDA: Record<(typeof TIENDAS)[number], string> = {
  imperial: 'Imperial',
  construmart: 'Construmart',
  sodimac: 'Sodimac',
  easy: 'Easy',
};

const COLOR_TIENDA: Record<(typeof TIENDAS)[number], string> = {
  easy: 'bg-red-50 text-red-700 ring-red-200/80',
  sodimac: 'bg-sky-50 text-sky-800 ring-sky-200/80',
  imperial: 'bg-amber-50 text-amber-800 ring-amber-200/80',
  construmart: 'bg-indigo-50 text-indigo-800 ring-indigo-200/80',
};

export function InsigniaTienda({ tienda }: { tienda: (typeof TIENDAS)[number] }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${COLOR_TIENDA[tienda]}`}
    >
      {NOMBRE_TIENDA[tienda]}
    </span>
  );
}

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

const TAMANO_FOTO = {
  chico: 'h-16 w-16 rounded-xl border border-borde/80 p-1.5',
  mediano: 'h-20 w-20 rounded-xl border border-borde/80 p-2',
  tarjeta: 'h-32 w-full rounded-xl bg-suave/70 p-2.5',
  detalle: 'h-56 w-full rounded-xl border border-borde/70 bg-suave/60 p-4 sm:h-64',
} as const;

export function FotoProducto({
  url,
  alt = '',
  tamano = 'chico',
  className = '',
}: {
  url: string | null | undefined;
  alt?: string;
  tamano?: keyof typeof TAMANO_FOTO;
  className?: string;
}) {
  const [falloUrl, setFalloUrl] = useState<string | null>(null);
  const icono = tamano === 'detalle' ? 44 : tamano === 'tarjeta' ? 32 : 22;
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-white text-tenue/70 ${TAMANO_FOTO[tamano]} ${className}`}
    >
      {url && falloUrl !== url ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFalloUrl(url)}
          className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
        />
      ) : (
        <span className="flex flex-col items-center gap-1 text-center">
          <Package size={icono} aria-hidden />
          {tamano === 'detalle' ? <span className="text-xs text-tenue">Sin imagen disponible</span> : null}
        </span>
      )}
    </span>
  );
}

function Precio({ p }: { p: Producto }) {
  return p.precio ? (
    <p className="leading-tight">
      <strong className="text-base text-marca">{pesos(p.precio)}</strong>{' '}
      <span className="block text-[11px] whitespace-nowrap text-tenue">IVA incl. · {mes(p.precioAl)}</span>
    </p>
  ) : (
    <p className="text-xs font-medium text-tenue">Precio referencial no disponible</p>
  );
}

/** Vista detallada de un producto del catálogo antes o después de agregarlo. */
export function DetalleProducto({
  p,
  cantidad,
  agregar,
  cerrar,
}: {
  p: Producto;
  cantidad?: number;
  agregar?: () => void;
  cerrar: () => void;
}) {
  return (
    <Ventana titulo="Detalle del producto" cerrar={cerrar}>
      <div className="space-y-4 text-sm">
        <FotoProducto url={p.imagen} alt={p.nombre} tamano="detalle" />
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <InsigniaTienda tienda={p.tienda} />
            {p.marca ? (
              <span className="rounded-md bg-suave px-2 py-0.5 text-xs font-medium text-texto">{p.marca}</span>
            ) : null}
            <span className="rounded-md bg-suave px-2 py-0.5 text-xs text-tenue">Código {p.sku}</span>
          </div>
          <h3 className="text-base font-bold leading-snug text-marca">{p.nombre}</h3>
          {p.categoria ? <p className="text-xs text-tenue">Categoría: {p.categoria}</p> : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borde bg-suave/70 p-3.5">
          <div>
            <span className="block text-xs text-tenue">Precio referencial ({p.unidad})</span>
            <Precio p={p} />
          </div>
          {p.url ? (
            <a
              href={p.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-borde bg-white px-3 text-xs font-semibold text-marca hover:bg-suave"
            >
              <ExternalLink size={14} aria-hidden />
              Ver en {NOMBRE_TIENDA[p.tienda]}
            </a>
          ) : null}
        </div>
        {agregar ? (
          <Boton
            estilo={cantidad ? 'marca' : 'principal'}
            className="w-full"
            onClick={() => {
              agregar();
              cerrar();
            }}
          >
            {cantidad ? <Plus size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
            {cantidad ? `Sumar otro (tienes ${numero(cantidad)} en tu lista)` : 'Agregar a mi lista'}
          </Boton>
        ) : null}
      </div>
    </Ventana>
  );
}

/** Producto que se puede sumar a una lista o inspeccionar en detalle. */
export function TarjetaProducto({ p, cantidad, agregar }: { p: Producto; cantidad: number; agregar: () => void }) {
  const [viendo, setViendo] = useState(false);
  return (
    <>
      <li
        className={`group flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-white p-3 text-sm shadow-xs transition-all hover:shadow-sm ${
          cantidad ? 'border-marca ring-1 ring-marca/15' : 'border-borde hover:border-marca/35'
        }`}
      >
        <button
          type="button"
          onClick={() => setViendo(true)}
          aria-label={`Revisar ${p.nombre}`}
          className="relative block w-full text-left"
        >
          <FotoProducto url={p.imagen} alt={p.nombre} tamano="tarjeta" />
          <span className="absolute top-2 left-2">
            <InsigniaTienda tienda={p.tienda} />
          </span>
          <span className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-tenue shadow-xs ring-1 ring-borde/70 transition-colors group-hover:text-marca">
            <Eye size={14} aria-hidden />
          </span>
        </button>
        <div className="flex-1 space-y-1">
          <button
            type="button"
            onClick={() => setViendo(true)}
            className="line-clamp-2 text-left font-semibold leading-snug text-marca hover:underline"
            title={p.nombre}
          >
            {p.nombre}
          </button>
          <p className="truncate text-xs text-tenue">
            {[p.marca, `Cód. ${p.sku}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Precio p={p} />
        <Boton
          estilo={cantidad ? 'marca' : 'borde'}
          onClick={agregar}
          className="w-full px-2.5"
          aria-label={cantidad ? `Sumar otro ${p.nombre}. Tienes ${numero(cantidad)}` : `Agregar ${p.nombre}`}
        >
          {cantidad ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
          {cantidad ? `${numero(cantidad)} en lista` : 'Agregar'}
        </Boton>
      </li>
      {viendo ? (
        <DetalleProducto p={p} cantidad={cantidad} agregar={agregar} cerrar={() => setViendo(false)} />
      ) : null}
    </>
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
  const [viendo, setViendo] = useState<Producto | null>(null);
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
          placeholder="Plancha OSB 11,1, cemento, tornillos…"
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
              className={`min-h-10 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                texto === f
                  ? 'border-marca bg-marca text-white shadow-xs'
                  : 'border-borde bg-white text-texto hover:border-marca/40 hover:bg-suave'
              }`}
            >
              {f}
            </button>
          </li>
        ))}
      </ul>
      <Aviso error={error} />
      {isFetching && !data ? <Cargando texto="Buscando en el catálogo…" /> : null}
      {listo && data && !productos.length ? (
        <p className="rounded-xl border border-dashed border-borde bg-white p-8 text-center text-sm text-tenue">
          No encontramos productos con esas palabras.
        </p>
      ) : null}
      {productos.length && data?.pages[0]?.parecidos ? (
        <p className="text-sm text-tenue">Nada coincide con todas las palabras. Estos son parecidos:</p>
      ) : null}
      {productos.length && enLista ? (
        <ul className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 @xl:grid-cols-3">
          {productos.map((p) => (
            <TarjetaProducto key={p.id} p={p} cantidad={enLista(p)} agregar={() => elegir?.(p)} />
          ))}
        </ul>
      ) : null}
      {productos.length && !enLista ? (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-white shadow-xs">
          {productos.map((p) => (
            <li key={p.id} className="group flex items-center gap-3 p-3.5 text-sm transition-colors hover:bg-suave/50">
              <button
                type="button"
                onClick={() => setViendo(p)}
                aria-label={`Revisar ${p.nombre}`}
                className="shrink-0"
              >
                <FotoProducto url={p.imagen} alt={p.nombre} tamano="chico" />
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <InsigniaTienda tienda={p.tienda} />
                  {p.marca ? <span className="text-xs text-tenue">{p.marca}</span> : null}
                  <span className="text-xs text-tenue">· Cód. {p.sku}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setViendo(p)}
                  className="block text-left font-semibold break-words text-marca hover:underline"
                >
                  {p.nombre}
                </button>
                <Precio p={p} />
              </div>
              {elegir ? (
                <Boton estilo="borde" onClick={() => elegir(p)} aria-label={`${accion} ${p.nombre}`}>
                  {accion}
                </Boton>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setViendo(p)}
                    aria-label={`Ver detalle de ${p.nombre}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                  >
                    <Eye size={18} />
                  </button>
                  {p.url ? (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Ver ${p.nombre} en ${NOMBRE_TIENDA[p.tienda]}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
                    >
                      <ExternalLink size={18} />
                    </a>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {hasNextPage ? (
        <Boton estilo="borde" className="w-full" cargando={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          Ver más productos
        </Boton>
      ) : null}
      {viendo ? (
        <DetalleProducto
          p={viendo}
          agregar={elegir ? () => elegir(viendo) : undefined}
          cerrar={() => setViendo(null)}
        />
      ) : null}
    </div>
  );
}

export function PaginaCatalogo() {
  return (
    <main className="anim-entrar mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">Catálogo</h1>
        <p className="text-sm text-tenue">Precios publicados por las tiendas, como referencia. No son cotizaciones.</p>
      </div>
      <Buscador />
    </main>
  );
}
