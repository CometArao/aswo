import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PedirDirecta, type Envio, type LineaLista } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Cargando, TARJETA } from '../../ui/piezas';
import { Buscador } from '../catalogo/buscador';
import { useUsuario } from '../cuentas/sesion';
import { FormularioEnvio } from './envio';
import { AMano, deProducto, Lineas } from './lista';
import { claveCotizaciones, Solicitud } from './solicitud';

interface Borrador {
  nombre: string;
  lineas: LineaLista[];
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

export function PaginaNueva() {
  const ir = useNavigate();
  const cache = useQueryClient();
  const [{ nombre, lineas }, setBorrador] = useBorrador();
  const [aMano, setAMano] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  const setLineas = (cambio: (l: LineaLista[]) => LineaLista[]) => setBorrador((b) => ({ ...b, lineas: cambio(b.lineas) }));
  /** Elegir dos veces el mismo producto suma cantidad. */
  const agregar = (nueva: LineaLista) =>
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

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-4">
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

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_26rem]">
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold">Elige los materiales</h2>
            <Boton estilo="borde" onClick={() => setAMano(true)}>
              <Plus size={16} aria-hidden />A mano
            </Boton>
          </div>
          <Buscador
            elegir={(p) => agregar(deProducto(p))}
            enLista={(p) => lineas.find((l) => l.clave === `p${p.id}`)?.cantidad ?? 0}
          />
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
              <Lineas
                lineas={lineas}
                cambiar={(l) => setLineas((x) => x.map((y) => (y.clave === l.clave ? l : y)))}
                quitar={(clave) => setLineas((x) => x.filter((y) => y.clave !== clave))}
              />
            ) : (
              <p className="text-sm text-tenue">Busca un producto o agrégalo a mano.</p>
            )}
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
