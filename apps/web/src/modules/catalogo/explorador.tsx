import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Minus, Plus, Search, TrendingUp } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import {
  FAMILIAS,
  lineaDeProducto,
  NOMBRE_TIENDA,
  ORDENES_CATALOGO,
  TIENDAS,
  type Familia,
  type LineaLista,
  type OrdenCatalogo,
  type Producto,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero, pesos, useDemora } from '../../ui/formato';
import { Aviso, Boton, Esqueleto, TARJETA } from '../../ui/piezas';
import { DetalleProducto, FotoProducto } from './buscador';

const SELECTOR =
  'min-h-10 rounded-lg border border-borde bg-white px-2.5 text-base text-texto outline-none focus:border-marca sm:text-sm';

export function Sumar({ p, cantidad, fijar }: { p: Producto; cantidad: number; fijar: (n: number) => void }) {
  if (!cantidad) {
    return (
      <button
        type="button"
        onClick={() => fijar(1)}
        aria-label={`Agregar ${p.nombre}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-borde transition-colors hover:border-marca hover:bg-marca hover:text-white"
      >
        <Plus size={18} aria-hidden />
      </button>
    );
  }
  const boton = 'flex h-10 w-9 items-center justify-center';
  return (
    <div className="flex shrink-0 items-center rounded-lg border border-marca bg-suave">
      <button type="button" className={boton} aria-label={`Quitar uno de ${p.nombre}`} onClick={() => fijar(cantidad - 1)}>
        <Minus size={16} aria-hidden />
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums">{numero(cantidad)}</span>
      <button type="button" className={boton} aria-label={`Sumar uno de ${p.nombre}`} onClick={() => fijar(cantidad + 1)}>
        <Plus size={16} aria-hidden />
      </button>
    </div>
  );
}

/** El catálogo completo: se recorre, se busca y se suma a una lista. `lado` acompaña al listado. */
export function Explorador({
  lineas,
  guardar,
  quitar,
  lado,
}: {
  lineas: LineaLista[];
  guardar: (l: LineaLista) => void;
  quitar: (clave: string) => void;
  lado?: ReactNode;
}) {
  const [texto, setTexto] = useState('');
  const [familia, setFamilia] = useState<Familia | undefined>();
  const [tienda, setTienda] = useState<(typeof TIENDAS)[number] | undefined>();
  const [orden, setOrden] = useState<OrdenCatalogo>('usados');
  const [viendo, setViendo] = useState<Producto | null>(null);
  const listado = useRef<HTMLElement>(null);
  const escrito = useDemora(texto.trim(), 300);
  const q = escrito.length >= 2 ? escrito : undefined;

  const portada = useQuery({
    queryKey: ['catalogo', 'portada'],
    queryFn: api.portadaCatalogo,
    staleTime: 10 * 60_000,
  });
  const busqueda = useInfiniteQuery({
    queryKey: ['catalogo', 'explorar', q, familia, tienda, orden],
    queryFn: ({ pageParam }) => api.catalogo({ q, familia, tienda, orden, pagina: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (ultima, todas) => (ultima.hayMas ? todas.length + 1 : undefined),
    // Al cambiar el filtro queda a la vista lo anterior hasta que llega lo nuevo.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  const productos = busqueda.data?.pages.flatMap((p) => p.productos) ?? [];
  const totalFamilia = familia
    ? portada.data?.familias.find((f) => f.clave === familia)?.total
    : portada.data?.total;
  const total = q || tienda ? undefined : totalFamilia;
  const destacados = q || familia || tienda ? [] : (portada.data?.masUsados ?? []);

  const enLista = (p: Producto) => lineas.find((l) => l.clave === `p${p.id}`);
  const fijar = (p: Producto, n: number) => {
    const linea = enLista(p) ?? lineaDeProducto(p);
    if (n > 0) guardar({ ...linea, cantidad: n });
    else quitar(linea.clave);
  };
  const sumar = (p: Producto) => <Sumar p={p} cantidad={enLista(p)?.cantidad ?? 0} fijar={(n) => fijar(p, n)} />;

  return (
    <div className="@container space-y-6">
      <div className="space-y-3">
        <label className="flex items-center gap-2 rounded-lg border border-borde bg-white px-3 focus-within:border-marca">
          <Search size={18} className="shrink-0 text-tenue" aria-hidden />
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={100}
            aria-label="Buscar material"
            placeholder="Buscar material por nombre o código…"
            className="h-11 w-full bg-transparent text-base outline-none placeholder:text-tenue sm:text-sm"
          />
        </label>
        <div
          role="group"
          aria-label="Categorías"
          className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] @3xl:mx-0 @3xl:flex-wrap @3xl:px-0"
        >
          {[{ clave: undefined, total: portada.data?.total }, ...(portada.data?.familias ?? [])].map((f) => (
            <button
              key={f.clave ?? 'todos'}
              type="button"
              aria-pressed={familia === f.clave}
              onClick={() => setFamilia(f.clave)}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                familia === f.clave
                  ? 'border-marca bg-marca text-white'
                  : 'border-borde bg-white text-texto hover:border-marca'
              }`}
            >
              {f.clave ? FAMILIAS[f.clave].nombre : 'Todos'}
              {f.total ? (
                <span className={`ml-1.5 text-xs ${familia === f.clave ? 'text-sobre-marca' : 'text-tenue'}`}>
                  {numero(f.total)}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {destacados.length ? (
        <section aria-label="Más usados en terreno">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold">
              <TrendingUp size={18} className="text-acento-texto" aria-hidden />
              Más usados en terreno
            </h2>
            <button
              type="button"
              onClick={() => listado.current?.scrollIntoView({ behavior: 'smooth' })}
              className="flex min-h-11 items-center gap-0.5 text-sm font-medium text-tenue hover:text-marca"
            >
              Ver todos
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>
          <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-4 @3xl:gap-4">
            {destacados.map((p) => (
              <li
                key={p.id}
                className="group flex flex-col rounded-xl border border-borde bg-white p-3 transition-shadow hover:shadow-sm"
              >
                <button type="button" onClick={() => setViendo(p)} className="flex-1 text-left">
                  <FotoProducto url={p.imagen} tamano="tarjeta" className="mb-3 !h-24 !rounded-lg" />
                  <span className="line-clamp-2 min-h-10 text-sm font-medium">{p.nombre}</span>
                </button>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold tabular-nums">{p.precio ? pesos(p.precio) : 'Sin precio'}</span>
                  {sumar(p)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className={lado ? 'grid items-start gap-6 lg:grid-cols-12' : ''}>
        <section
          ref={listado}
          aria-label="Catálogo"
          className={`${TARJETA} min-w-0 scroll-mt-4 overflow-hidden lg:col-span-7`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde px-4 py-3 sm:px-5">
            <h2 className="text-sm font-semibold">Catálogo</h2>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Tienda"
                value={tienda ?? ''}
                onChange={(e) => setTienda(TIENDAS.find((t) => t === e.target.value))}
                className={SELECTOR}
              >
                <option value="">Todas las tiendas</option>
                {TIENDAS.map((t) => (
                  <option key={t} value={t}>
                    {NOMBRE_TIENDA[t]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Ordenar catálogo"
                value={orden}
                onChange={(e) => setOrden(e.target.value as OrdenCatalogo)}
                className={SELECTOR}
              >
                {Object.entries(ORDENES_CATALOGO).map(([clave, nombre]) => (
                  <option key={clave} value={clave}>
                    {nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {busqueda.error ? (
            <div className="p-4">
              <Aviso error={busqueda.error} />
            </div>
          ) : null}
          {busqueda.isPending ? <Esqueleto filas={8} texto="Cargando el catálogo…" /> : null}
          {busqueda.data && !productos.length ? (
            <p className="px-6 py-12 text-center text-sm text-tenue">No encontramos materiales con ese filtro.</p>
          ) : null}
          {busqueda.data?.pages[0]?.parecidos && productos.length ? (
            <p className="border-b border-borde bg-suave px-4 py-2.5 text-sm text-tenue sm:px-5">
              Nada coincide con todas las palabras. Estos son parecidos:
            </p>
          ) : null}
          <ul className={`divide-y divide-borde transition-opacity ${busqueda.isPlaceholderData ? 'opacity-50' : ''}`}>
            {productos.map((p) => (
              <li key={p.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-suave sm:px-5">
                <button
                  type="button"
                  onClick={() => setViendo(p)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <FotoProducto url={p.imagen} className="!h-11 !w-11 !rounded-lg !p-0.5" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-medium">{p.nombre}</span>
                    <span className="mt-0.5 block text-xs text-tenue">
                      {[p.precio ? pesos(p.precio) : 'Sin precio', NOMBRE_TIENDA[p.tienda], p.categoria]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
                {sumar(p)}
              </li>
            ))}
          </ul>
          {productos.length ? (
            <div className="flex min-h-14 items-center justify-between gap-3 border-t border-borde px-4 text-sm text-tenue sm:px-5">
              <span>
                {numero(productos.length)} {total ? `de ${numero(total)} ` : ''}materiales
              </span>
              {busqueda.hasNextPage ? (
                <Boton
                  estilo="borde"
                  cargando={busqueda.isFetchingNextPage}
                  onClick={() => void busqueda.fetchNextPage()}
                >
                  Ver más
                  <ChevronDown size={16} aria-hidden />
                </Boton>
              ) : null}
            </div>
          ) : null}
        </section>
        {lado}
      </div>

      {viendo ? (
        <DetalleProducto
          p={viendo}
          cantidad={enLista(viendo)?.cantidad}
          agregar={() => fijar(viendo, (enLista(viendo)?.cantidad ?? 0) + 1)}
          cerrar={() => setViendo(null)}
        />
      ) : null}
    </div>
  );
}
