import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { PedirDirecta, type Envio, type Producto } from '@aswo/contracts';
import { api } from '../../lib/api';
import { leerNumero, numero, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, TARJETA, Ventana } from '../../ui/piezas';
import { Buscador, NOMBRE_TIENDA } from '../catalogo/buscador';
import { useUsuario } from '../cuentas/sesion';
import { FormularioEnvio } from './envio';
import { claveCotizaciones, Solicitud } from './solicitud';

interface Linea {
  clave: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  nota: string;
  /** Precio publicado por la tienda, con IVA. Solo de referencia. */
  referencia: number | null;
}

interface Borrador {
  nombre: string;
  lineas: Linea[];
}

const VACIO: Borrador = { nombre: '', lineas: [] };

/** Se guarda en el navegador, por persona: salir de la página no pierde la lista. */
function useBorrador() {
  const clave = `aswo-lista-${useUsuario().id}`;
  const [borrador, setBorrador] = useState<Borrador>(() => {
    try {
      return { ...VACIO, ...(JSON.parse(localStorage.getItem(clave) ?? '{}') as Partial<Borrador>) };
    } catch {
      return VACIO;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(clave, JSON.stringify(borrador));
    } catch {
      // Sin espacio o en modo privado: la lista sigue en pantalla.
    }
  }, [clave, borrador]);
  return [borrador, setBorrador] as const;
}

const deProducto = (p: Producto): Linea => ({
  clave: `p${p.id}`,
  nombre: p.nombre.slice(0, 200),
  unidad: p.unidad.slice(0, 20),
  cantidad: 1,
  nota: [`Referencia: ${NOMBRE_TIENDA[p.tienda]}, código ${p.sku}`, p.marca && `marca ${p.marca}`]
    .filter(Boolean)
    .join(', '),
  referencia: p.precio,
});

function Cantidad({ linea, cambiar }: { linea: Linea; cambiar: (n: number) => void }) {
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
      <div className="w-20 shrink-0">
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

function AMano({ agregar, cerrar }: { agregar: (l: Linea) => void; cerrar: () => void }) {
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

export function PaginaNueva() {
  const ir = useNavigate();
  const cache = useQueryClient();
  const [{ nombre, lineas }, setBorrador] = useBorrador();
  const [aMano, setAMano] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  const setLineas = (cambio: (l: Linea[]) => Linea[]) => setBorrador((b) => ({ ...b, lineas: cambio(b.lineas) }));
  /** Elegir dos veces el mismo producto suma cantidad. */
  const agregar = (nueva: Linea) =>
    setLineas((l) =>
      l.some((x) => x.clave === nueva.clave)
        ? l.map((x) => (x.clave === nueva.clave ? { ...x, cantidad: x.cantidad + 1 } : x))
        : [...l, nueva],
    );
  const pedir = useMutation({
    mutationFn: (d: PedirDirecta) => api.pedirDirecta(d),
    onSuccess: (c) => {
      if (c.estado === 'enviada') setBorrador(VACIO);
      void ir('/cotizaciones');
    },
    // También si falla: la solicitud pudo quedar registrada.
    onSettled: () => cache.invalidateQueries({ queryKey: claveCotizaciones(null) }),
  });
  const enviar = (envio: Envio) => {
    const r = PedirDirecta.safeParse({
      ...envio,
      nombre,
      items: lineas.map(({ nombre, unidad, cantidad, nota }) => ({ nombre, unidad, cantidad, nota })),
    });
    if (r.success) pedir.mutate(r.data);
    setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
  };
  const conPrecio = lineas.filter((l) => l.referencia !== null);
  const referencia = conPrecio.reduce((s, l) => s + l.referencia! * l.cantidad, 0);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 p-4">
      <div className="flex items-center gap-2">
        <Link
          to="/cotizaciones"
          aria-label="Volver a las cotizaciones"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white"
        >
          <ArrowLeft size={20} />
        </Link>
        <h1 className="text-xl font-bold">Nueva cotización</h1>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold">Elige los materiales</h2>
            <Boton estilo="borde" onClick={() => setAMano(true)}>
              <Plus size={16} aria-hidden />A mano
            </Boton>
          </div>
          <Buscador accion="Agregar" elegir={(p) => agregar(deProducto(p))} />
        </section>

        <div className="min-w-0 space-y-4">
          <section className={`${TARJETA} space-y-3 p-4`}>
            <Campo
              etiqueta="Nombre de la cotización"
              placeholder="Ampliación casa Los Robles"
              maxLength={120}
              value={nombre}
              onChange={(e) => setBorrador((b) => ({ ...b, nombre: e.target.value }))}
            />
            <h2 className="font-bold">Tu lista{lineas.length ? ` (${lineas.length})` : ''}</h2>
            {lineas.length ? (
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
                        onClick={() => setLineas((x) => x.filter((y) => y.clave !== l.clave))}
                        className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center text-tenue hover:text-red-700"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Cantidad
                        linea={l}
                        cambiar={(cantidad) =>
                          setLineas((x) => x.map((y) => (y.clave === l.clave ? { ...y, cantidad } : y)))
                        }
                      />
                      {l.referencia !== null ? <span>{pesos(l.referencia * l.cantidad)}</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-tenue">Busca un producto o agrégalo a mano.</p>
            )}
            {conPrecio.length ? (
              <p className="border-t border-borde pt-3 text-sm">
                Precio en tiendas: <strong>{pesos(referencia)}</strong>{' '}
                <span className="text-tenue">
                  con IVA, como referencia
                  {conPrecio.length < lineas.length ? `. ${lineas.length - conPrecio.length} sin precio` : ''}.
                </span>
              </p>
            ) : null}
          </section>

          <FormularioEnvio
            listo={lineas.length > 0}
            enviando={pedir.isPending}
            error={problema ?? pedir.error}
            enviar={enviar}
          />
        </div>
      </div>
      {aMano ? <AMano agregar={agregar} cerrar={() => setAMano(false)} /> : null}
    </main>
  );
}

export function PaginaCotizaciones() {
  const { data, error, isPending } = useQuery({ queryKey: claveCotizaciones(null), queryFn: () => api.directas() });
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Cotizaciones</h1>
        <Link
          to="/cotizaciones/nueva"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-acento px-4 text-sm font-semibold text-marca hover:bg-acento-claro"
        >
          <Plus size={18} aria-hidden />
          Nueva
        </Link>
      </div>
      <Aviso error={error} />
      {isPending ? <Cargando /> : null}
      {data?.length === 0 ? (
        <p className="rounded-xl border border-dashed border-borde bg-white p-10 text-center text-sm text-tenue">
          Elige tus materiales y el agente arma el envío a los proveedores. Las cotizaciones de una obra están dentro de
          esa obra.
        </p>
      ) : null}
      {data?.map((c, i) => (
        <Solicitud key={c.id} obra={null} c={c} abierta={i === 0} />
      ))}
    </main>
  );
}
