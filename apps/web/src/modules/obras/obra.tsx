import { ArrowLeft, Check } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { PANELES, type Carga, type Panel, type VistaObra } from '@aswo/contracts';
import { Aviso, Cargando, Pestanas } from '../../ui/piezas';
import { TarjetaCompra } from '../cotizaciones/compra';
import { Solicitud } from '../cotizaciones/solicitud';
import { VentanaCarga } from './carga';
import { Chat } from './chat';
import { PanelEspecificacion } from './especificacion';
import { useCotizaciones, useFlujo } from './flujo';
import { PanelMateriales } from './materiales';
import { PanelPedido } from './pedido';
import { useLista, useObra } from './usar-obra';

const NOMBRES: Record<Panel, string> = {
  materiales: 'Materiales',
  especificacion: 'Especificación',
  pedido: 'Pedido',
  ofertas: 'Ofertas',
  compra: 'Compra',
};
/** En el orden de la compra. La especificación es opcional y va aparte. */
const ETAPAS = PANELES.filter((p) => p !== 'especificacion');

/** Listas leídas en el inicio, por obra: se revisan al abrirla. */
export const porRevisar = new Map<string, Carga>();

const Vacio = ({ children }: { children: string }) => (
  <p className="rounded-xl border border-dashed border-borde bg-white p-10 text-center text-sm text-tenue">{children}</p>
);

function Cotizaciones({ obra, panel }: { obra: string; panel: 'ofertas' | 'compra' }) {
  const { data, error } = useCotizaciones(obra);
  if (!data) return error ? <Aviso error={error} /> : <Cargando />;
  if (panel === 'compra') {
    const compras = data.cotizaciones.filter((c) => c.compra);
    return compras.length ? (
      compras.map((c) => <TarjetaCompra key={c.id} obra={obra} c={c} />)
    ) : (
      <Vacio>Cuando apruebes una oferta, aquí sigues la orden, la factura, el pago y la entrega.</Vacio>
    );
  }
  return data.cotizaciones.length ? (
    data.cotizaciones.map((c, i) => <Solicitud key={c.id} obra={obra} c={c} abierta={i === 0} />)
  ) : (
    <Vacio>Cuando envíes el pedido, aquí comparas lo que responda cada proveedor.</Vacio>
  );
}

function Mesa({ obra }: { obra: VistaObra }) {
  const { paso, hechas } = useFlujo(obra);
  const { agregar, guardar } = useLista(obra.id);
  const [consulta, setConsulta] = useSearchParams();
  // En celular se ve una a la vez; en pantalla grande, las dos.
  const [vista, setVista] = useState<'chat' | 'resultados'>('chat');
  // undefined = ventana cerrada; null = abierta sin nada leído.
  const [carga, setCarga] = useState<Carga | null | undefined>(() => porRevisar.get(obra.id));
  const pedido = PANELES.find((p) => p === consulta.get('ver'));
  const panel = pedido ?? paso?.panel ?? 'materiales';
  const ver = (p: Panel) => setConsulta({ ver: p }, { replace: true });
  const abrir = (p: Panel) => {
    ver(p);
    setVista('resultados');
  };

  return (
    <main className="flex h-[calc(100dvh-4rem)] flex-col lg:flex-row">
      <Pestanas
        nombre="Qué ver"
        opciones={{ chat: 'Conversación', resultados: NOMBRES[panel] }}
        valor={vista}
        cambiar={setVista}
        className="m-2 shrink-0 lg:hidden"
      />
      <section
        aria-label="Agente"
        className={`min-h-0 flex-1 border-borde lg:block lg:w-[27rem] lg:flex-none lg:border-r ${vista === 'chat' ? '' : 'hidden'}`}
      >
        <Chat
          obra={obra}
          paso={paso}
          visible={vista === 'chat'}
          // Al lado se cambia solo; en celular la persona decide cuándo dejar la conversación.
          mostrar={(p) => (window.matchMedia('(min-width: 64rem)').matches ? ver(p) : abrir(p))}
          cargar={setCarga}
        />
      </section>

      <section
        aria-label="Resultados"
        className={`min-h-0 min-w-0 flex-1 flex-col lg:flex ${vista === 'resultados' ? 'flex' : 'hidden'}`}
      >
        <header className="shrink-0 border-b border-borde bg-white px-4 pt-2">
          <div className="flex items-center gap-1">
            <Link
              to="/obras"
              aria-label="Volver a tus compras"
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-suave"
            >
              <ArrowLeft size={20} />
            </Link>
            <h1 className="min-w-0 truncate text-lg font-bold">{obra.nombre}</h1>
          </div>
          <nav aria-label="Etapas de la compra" className="-mx-4 flex overflow-x-auto px-4 [scrollbar-width:none]">
            {[...ETAPAS, 'especificacion' as const].map((p, i) => (
              <button
                key={p}
                type="button"
                aria-current={panel === p ? 'step' : undefined}
                onClick={() => abrir(p)}
                className={`-mb-px flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold whitespace-nowrap ${
                  panel === p ? 'border-acento' : 'border-transparent text-tenue hover:text-marca'
                } ${p === 'especificacion' ? 'ml-auto' : ''}`}
              >
                {p === 'especificacion' ? null : (
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${
                      hechas[p] ? 'bg-emerald-600 text-white' : 'bg-borde text-texto'
                    }`}
                  >
                    {hechas[p] ? <Check size={12} aria-label="Listo" /> : i + 1}
                  </span>
                )}
                {NOMBRES[p]}
                {p === 'especificacion' && !obra.paginas ? <span className="font-normal">opcional</span> : null}
              </button>
            ))}
          </nav>
        </header>
        <div key={panel} className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mx-auto max-w-4xl space-y-4">
            {panel === 'materiales' ? (
              <PanelMateriales obra={obra} cargar={() => setCarga(null)} seguir={() => ver('pedido')} />
            ) : panel === 'especificacion' ? (
              <PanelEspecificacion obra={obra} />
            ) : panel === 'pedido' ? (
              <PanelPedido obra={obra} enviada={() => ver('ofertas')} />
            ) : (
              <Cotizaciones obra={obra.id} panel={panel} />
            )}
          </div>
        </div>
      </section>

      {carga === undefined ? null : (
        <VentanaCarga
          inicial={carga}
          agregar={(lineas) => {
            if (lineas.length === 1) agregar(lineas[0]!);
            else guardar(...lineas);
            ver('materiales');
          }}
          cerrar={() => {
            porRevisar.delete(obra.id);
            setCarga(undefined);
          }}
        />
      )}
    </main>
  );
}

export function PaginaObra() {
  const { id = '' } = useParams();
  const { data: obra, error } = useObra(id);
  if (obra) return <Mesa key={id} obra={obra} />;
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      {error ? <Aviso error={error} /> : <Cargando />}
      <Link to="/obras" className="inline-flex min-h-11 items-center font-semibold underline">
        Volver a tus compras
      </Link>
    </main>
  );
}
