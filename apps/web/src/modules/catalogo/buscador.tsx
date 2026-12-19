import { useInfiniteQuery } from '@tanstack/react-query';
import { ExternalLink, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { NOMBRE_TIENDA, TIENDAS, type Producto } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero, pesos, useDemora } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, Ventana } from '../../ui/piezas';

export { NOMBRE_TIENDA };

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

/** Para escoger un solo producto. El catálogo completo está en `explorador.tsx`. */
export function Buscador({
  inicial = '',
  accion = 'Elegir',
  elegir,
}: {
  inicial?: string;
  accion?: string;
  elegir: (p: Producto) => void;
}) {
  const [texto, setTexto] = useState(inicial);
  const [tienda, setTienda] = useState<(typeof TIENDAS)[number] | ''>('');
  const [viendo, setViendo] = useState<Producto | null>(null);
  const q = useDemora(texto.trim(), 300);
  const listo = q.length >= 2;
  const { data, error, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['catalogo', 'elegir', q, tienda],
    queryFn: ({ pageParam }) => api.catalogo({ q, tienda: tienda || undefined, pagina: pageParam }),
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
          <select value={tienda} onChange={(e) => setTienda(e.target.value as typeof tienda)} className={`${CAJA} h-12 font-normal`}>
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
      {productos.length ? (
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
              <Boton estilo="borde" onClick={() => elegir(p)} aria-label={`${accion} ${p.nombre}`}>
                {accion}
              </Boton>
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
          agregar={() => elegir(viendo)}
          cerrar={() => setViendo(null)}
        />
      ) : null}
    </div>
  );
}
