import { Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { leerNumero, type LineaLista, type Producto } from '@aswo/contracts';
import { numero, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Ventana } from '../../ui/piezas';
import { NOMBRE_TIENDA } from '../catalogo/buscador';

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
});

function Cantidad({ linea, cambiar }: { linea: LineaLista; cambiar: (n: number) => void }) {
  const [texto, setTexto] = useState(numero(linea.cantidad));
  useEffect(() => setTexto(numero(linea.cantidad)), [linea.cantidad]);
  const confirmar = () => {
    const n = leerNumero(texto);
    if (n && n > 0 && n <= 1_000_000) cambiar(n);
    else setTexto(numero(linea.cantidad));
  };
  const boton = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-borde hover:bg-suave disabled:opacity-40';
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        className={boton}
        aria-label={`Quitar uno de ${linea.nombre}`}
        disabled={linea.cantidad <= 1}
        onClick={() => cambiar(Math.max(1, linea.cantidad - 1))}
      >
        <Minus size={16} />
      </button>
      <div className="w-16 shrink-0 sm:w-20">
        <input
          inputMode="decimal"
          aria-label={`Cantidad de ${linea.nombre}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') confirmar();
          }}
          className={`${CAJA} h-11 text-center`}
        />
      </div>
      <button
        type="button"
        className={boton}
        aria-label={`Sumar uno de ${linea.nombre}`}
        onClick={() => cambiar(linea.cantidad + 1)}
      >
        <Plus size={16} />
      </button>
      <span className="min-w-0 text-sm break-words text-tenue">{linea.unidad}</span>
    </div>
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

/** Materiales elegidos, con su cantidad y el precio de tienda como referencia. */
export function Lineas({
  lineas,
  cambiar,
  quitar,
}: {
  lineas: LineaLista[];
  cambiar: (l: LineaLista) => void;
  quitar: (clave: string) => void;
}) {
  const conPrecio = lineas.filter((l) => l.referencia !== null);
  const referencia = conPrecio.reduce((s, l) => s + l.referencia! * l.cantidad, 0);
  return (
    <>
      <ul className="divide-y divide-borde">
        {lineas.map((l) => (
          <li key={l.clave} className="space-y-2 py-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold break-words">{l.nombre}</p>
                {l.nota ? <p className="text-xs break-words text-tenue">{l.nota}</p> : null}
              </div>
              <button
                type="button"
                aria-label={`Quitar ${l.nombre}`}
                onClick={() => quitar(l.clave)}
                className="-my-2 flex h-11 w-11 shrink-0 items-center justify-center text-tenue hover:text-red-700"
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Cantidad linea={l} cambiar={(cantidad) => cambiar({ ...l, cantidad })} />
              {l.referencia !== null ? <span>{pesos(l.referencia * l.cantidad)}</span> : null}
            </div>
          </li>
        ))}
      </ul>
      {conPrecio.length ? (
        <p className="border-t border-borde pt-3 text-sm">
          Precio en tiendas: <strong>{pesos(referencia)}</strong>{' '}
          <span className="text-tenue">
            con IVA, como referencia
            {conPrecio.length < lineas.length ? `. ${lineas.length - conPrecio.length} sin precio` : ''}.
          </span>
        </p>
      ) : null}
    </>
  );
}
