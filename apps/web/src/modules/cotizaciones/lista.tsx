import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Eye, Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { leerNumero, TIENDAS, type LineaLista, type Producto } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Ventana } from '../../ui/piezas';
import { FotoProducto, InsigniaTienda, NOMBRE_TIENDA } from '../catalogo/buscador';

export const deProducto = (p: Producto, cantidad = 1): LineaLista => ({
  clave: `p${p.id}`,
  nombre: p.nombre.slice(0, 200),
  unidad: p.unidad.slice(0, 20),
  cantidad,
  nota: [`Referencia: ${NOMBRE_TIENDA[p.tienda]}, código ${p.sku}`, p.marca && `marca ${p.marca}`]
    .filter(Boolean)
    .join(', ')
    .slice(0, 1000),
  referencia: p.precio,
  imagen: p.imagen,
  url: p.url,
  tienda: p.tienda,
  marca: p.marca,
  sku: p.sku,
});

type Tienda = (typeof TIENDAS)[number];
const TIENDA_POR_NOMBRE: Record<string, Tienda> = {
  easy: 'easy',
  sodimac: 'sodimac',
  imperial: 'imperial',
  construmart: 'construmart',
};

/** Extrae tienda, SKU y marca de la nota automática en líneas antiguas que aún no los guardaban aparte. */
function metaDeLinea(linea: LineaLista, catalogo?: Producto) {
  const match = linea.nota.match(/^Referencia:\s*([^,]+),\s*código\s*([^,]+)(?:,\s*marca\s*(.+))?$/i);
  const tiendaNota = match ? TIENDA_POR_NOMBRE[match[1]!.trim().toLowerCase()] : undefined;
  const tienda = linea.tienda ?? catalogo?.tienda ?? tiendaNota ?? null;
  const sku = linea.sku ?? catalogo?.sku ?? (match ? match[2]!.trim() : null);
  const marca = linea.marca ?? catalogo?.marca ?? (match?.[3]?.trim() || null);
  const imagen = linea.imagen ?? catalogo?.imagen ?? null;
  const url = linea.url ?? catalogo?.url ?? null;
  // Si la nota es solo la referencia automática, no repetirla debajo de los badges.
  const notaVisible = match ? '' : linea.nota.trim();
  return { tienda, sku, marca, imagen, url, notaVisible };
}

function Cantidad({ linea, cambiar }: { linea: LineaLista; cambiar: (n: number) => void }) {
  const [texto, setTexto] = useState(numero(linea.cantidad));
  useEffect(() => setTexto(numero(linea.cantidad)), [linea.cantidad]);
  const confirmar = () => {
    const n = leerNumero(texto);
    if (n && n > 0 && n <= 1_000_000) cambiar(n);
    else setTexto(numero(linea.cantidad));
  };
  const boton =
    'flex h-9 w-9 shrink-0 items-center justify-center text-texto transition-colors hover:bg-white hover:text-marca disabled:opacity-35';
  return (
    <div className="flex items-center gap-2">
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-borde bg-suave/80">
        <button
          type="button"
          className={boton}
          aria-label={`Quitar uno de ${linea.nombre}`}
          disabled={linea.cantidad <= 1}
          onClick={() => cambiar(Math.max(1, linea.cantidad - 1))}
        >
          <Minus size={15} />
        </button>
        <input
          inputMode="decimal"
          aria-label={`Cantidad de ${linea.nombre}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') confirmar();
          }}
          className="h-9 w-12 border-x border-borde bg-white px-1 text-center text-sm font-semibold text-marca outline-none focus:bg-acento-fondo/30 sm:w-14"
        />
        <button
          type="button"
          className={boton}
          aria-label={`Sumar uno de ${linea.nombre}`}
          onClick={() => cambiar(linea.cantidad + 1)}
        >
          <Plus size={15} />
        </button>
      </div>
      <span className="text-xs font-medium text-tenue sm:text-sm">{linea.unidad}</span>
    </div>
  );
}

/** Permite ver la foto en grande, abrir el producto en la tienda y ajustar cantidad o nota. */
function DetalleLinea({
  linea,
  catalogo,
  guardar,
  quitar,
  cerrar,
}: {
  linea: LineaLista;
  catalogo?: Producto;
  guardar: (l: LineaLista) => void;
  quitar: () => void;
  cerrar: () => void;
}) {
  const [problema, setProblema] = useState<string | null>(null);
  const { tienda, sku, marca, imagen, url } = metaDeLinea(linea, catalogo);

  const alGuardar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const cantidad = leerNumero(f.cantidad ?? '');
    if (!cantidad) return setProblema('Revisa la cantidad.');
    guardar({
      ...linea,
      nombre: f.nombre!.trim(),
      unidad: f.unidad!.trim(),
      cantidad,
      nota: f.nota!.trim(),
      imagen,
      url,
      tienda,
      marca,
      sku,
    });
    cerrar();
  };

  return (
    <Ventana titulo="Revisar material" cerrar={cerrar}>
      <div className="space-y-4 text-sm">
        <FotoProducto url={imagen} alt={linea.nombre} tamano="detalle" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {tienda ? <InsigniaTienda tienda={tienda} /> : null}
            {marca ? (
              <span className="rounded-md bg-suave px-2 py-0.5 text-xs font-medium text-texto">{marca}</span>
            ) : null}
            {sku ? <span className="rounded-md bg-suave px-2 py-0.5 text-xs text-tenue">Código {sku}</span> : null}
            {!tienda && !sku ? (
              <span className="rounded-md bg-suave px-2 py-0.5 text-xs text-tenue">Agregado a mano o desde lista</span>
            ) : null}
          </div>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-borde bg-white px-3 text-xs font-semibold text-marca hover:bg-suave"
            >
              <ExternalLink size={14} aria-hidden />
              Ver en {tienda ? NOMBRE_TIENDA[tienda] : 'tienda'}
            </a>
          ) : null}
        </div>
        {linea.referencia !== null ? (
          <div className="flex items-center justify-between rounded-xl border border-borde bg-suave/70 px-3.5 py-2.5">
            <span className="text-xs text-tenue">
              Referencia unitaria: <strong className="text-texto">{pesos(linea.referencia)}</strong> (IVA incl.)
            </span>
            <span className="text-base font-bold text-marca">{pesos(linea.referencia * linea.cantidad)}</span>
          </div>
        ) : null}

        <form onSubmit={alGuardar} className="space-y-3">
          <Campo etiqueta="Material" name="nombre" defaultValue={linea.nombre} minLength={2} maxLength={200} required />
          <div className="grid grid-cols-2 gap-3">
            <Campo
              etiqueta="Cantidad"
              name="cantidad"
              inputMode="decimal"
              defaultValue={numero(linea.cantidad)}
              required
            />
            <Campo etiqueta="Unidad" name="unidad" defaultValue={linea.unidad} maxLength={20} required />
          </div>
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Nota o especificación para el proveedor</span>
            <textarea
              name="nota"
              rows={2}
              maxLength={1000}
              defaultValue={linea.nota}
              placeholder="Medida, norma, marca preferida o alternativa aceptada"
              className={`${CAJA} py-2 font-normal`}
            />
          </label>
          <Aviso error={problema} />
          <div className="flex flex-wrap gap-2 pt-1">
            <Boton type="submit" className="flex-1">
              Guardar cambios
            </Boton>
            <Boton
              estilo="borde"
              className="text-red-700 hover:bg-red-50"
              onClick={() => {
                quitar();
                cerrar();
              }}
            >
              <Trash2 size={16} aria-hidden />
              Quitar
            </Boton>
          </div>
        </form>
      </div>
    </Ventana>
  );
}

export function AMano({ agregar, cerrar }: { agregar: (l: LineaLista) => void; cerrar: () => void }) {
  const [problema, setProblema] = useState<string | null>(null);
  const alGuardar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const cantidad = leerNumero(f.cantidad ?? '');
    if (!cantidad) return setProblema('Revisa la cantidad.');
    agregar({
      clave: crypto.randomUUID(),
      nombre: f.nombre!.trim(),
      unidad: f.unidad!.trim(),
      cantidad,
      nota: f.nota!.trim(),
      referencia: null,
    });
    cerrar();
  };
  return (
    <Ventana titulo="Agregar a mano" cerrar={cerrar}>
      <form onSubmit={alGuardar} className="space-y-4">
        <Campo etiqueta="Material" name="nombre" minLength={2} maxLength={200} required />
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Cantidad" name="cantidad" inputMode="decimal" required />
          <Campo etiqueta="Unidad" name="unidad" maxLength={20} placeholder="saco, m², un" required />
        </div>
        <Campo etiqueta="Detalle (opcional)" name="nota" maxLength={1000} placeholder="Medida, norma o color" />
        <Aviso error={problema} />
        <Boton type="submit" className="w-full">
          Agregar
        </Boton>
      </form>
    </Ventana>
  );
}

/** Hidrata fotos y enlaces del catálogo para líneas antiguas guardadas solo con clave `p<id>`. */
function useProductosDeLista(lineas: LineaLista[]) {
  const faltantes = [
    ...new Set(
      lineas
        .filter((l) => l.imagen === undefined && /^p(\d+)$/.test(l.clave))
        .map((l) => Number(l.clave.slice(1))),
    ),
  ].sort((a, b) => a - b);

  const { data } = useQuery({
    queryKey: ['productos-lista', faltantes.join(',')],
    queryFn: () => api.productosPorId(faltantes),
    enabled: faltantes.length > 0,
    staleTime: 10 * 60_000,
  });

  return new Map((data ?? []).map((p) => [`p${p.id}`, p]));
}

/** Materiales elegidos, con imagen, ficha revisable, cantidad y precio de tienda como referencia. */
export function Lineas({
  lineas,
  cambiar,
  quitar,
}: {
  lineas: LineaLista[];
  cambiar: (l: LineaLista) => void;
  quitar: (clave: string) => void;
}) {
  const [revisando, setRevisando] = useState<string | null>(null);
  const porClave = useProductosDeLista(lineas);
  const conPrecio = lineas.filter((l) => l.referencia !== null);
  const referencia = conPrecio.reduce((s, l) => s + l.referencia! * l.cantidad, 0);
  const lineaActiva = revisando ? lineas.find((l) => l.clave === revisando) ?? null : null;

  return (
    <>
      <ul className="divide-y divide-borde/80">
        {lineas.map((l) => {
          const prod = porClave.get(l.clave);
          const { tienda, sku, marca, imagen, notaVisible } = metaDeLinea(l, prod);
          const subtotal = l.referencia !== null ? l.referencia * l.cantidad : null;

          return (
            <li
              key={l.clave}
              className="group flex items-start gap-3 p-3.5 text-sm transition-colors hover:bg-suave/50 sm:gap-4 sm:p-4"
            >
              <button
                type="button"
                onClick={() => setRevisando(l.clave)}
                aria-label={`Ver imagen y detalle de ${l.nombre}`}
                className="relative shrink-0"
              >
                <FotoProducto url={imagen} alt={l.nombre} tamano="mediano" />
                <span className="absolute right-1 bottom-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-tenue opacity-90 shadow-xs ring-1 ring-borde/70 transition-opacity group-hover:text-marca sm:opacity-0 sm:group-hover:opacity-100">
                  <Eye size={13} aria-hidden />
                </span>
              </button>

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <button
                      type="button"
                      onClick={() => setRevisando(l.clave)}
                      className="block text-left font-semibold leading-snug break-words text-marca hover:underline"
                    >
                      {l.nombre}
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-tenue">
                      {tienda ? <InsigniaTienda tienda={tienda} /> : null}
                      {marca ? <span className="font-medium text-texto">{marca}</span> : null}
                      {sku ? <span>Cód. {sku}</span> : null}
                    </div>
                    {notaVisible ? (
                      <p className="line-clamp-2 text-xs break-words text-tenue">{notaVisible}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={`Revisar ${l.nombre}`}
                      title="Revisar producto"
                      onClick={() => setRevisando(l.clave)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-tenue transition-colors hover:bg-white hover:text-marca"
                    >
                      <Eye size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar ${l.nombre}`}
                      title="Quitar de la lista"
                      onClick={() => quitar(l.clave)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-tenue transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Cantidad linea={l} cambiar={(cantidad) => cambiar({ ...l, cantidad })} />
                  {subtotal !== null ? (
                    <div className="text-right leading-tight">
                      <p className="text-base font-bold text-marca">{pesos(subtotal)}</p>
                      {l.cantidad !== 1 ? (
                        <p className="text-xs text-tenue">{pesos(l.referencia!)} c/u</p>
                      ) : (
                        <p className="text-[11px] text-tenue">ref. tienda</p>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-tenue">Sin precio de ref.</span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {conPrecio.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde bg-suave/60 px-4 py-3 text-sm">
          <span className="text-tenue">
            Total referencial en tiendas (IVA incl.)
            {conPrecio.length < lineas.length ? ` · ${lineas.length - conPrecio.length} sin precio` : ''}
          </span>
          <strong className="text-base text-marca">{pesos(referencia)}</strong>
        </div>
      ) : null}

      {lineaActiva ? (
        <DetalleLinea
          linea={lineaActiva}
          catalogo={porClave.get(lineaActiva.clave)}
          guardar={cambiar}
          quitar={() => quitar(lineaActiva.clave)}
          cerrar={() => setRevisando(null)}
        />
      ) : null}
    </>
  );
}
