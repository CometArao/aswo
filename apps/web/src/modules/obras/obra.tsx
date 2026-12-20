import { useIsMutating } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronRight, FileText } from 'lucide-react';
import { Fragment, useCallback, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { PANELES, ultimoEnvio, type Carga, type Panel, type VistaObra } from '@aswo/contracts';
import { cola, usePendientesDe } from '../../lib/pendientes';
import { Mascota } from '../../ui/mascota';
import { Aviso, Cargando, Esqueleto, Pestanas, TARJETA } from '../../ui/piezas';
import { TarjetaCompra } from '../cotizaciones/compra';
import { Solicitud } from '../cotizaciones/solicitud';
import { VentanaCarga } from './carga';
import { Chat, claveConversar } from './chat';
import { PanelEspecificacion } from './especificacion';
import { conEspecificacion, useCotizaciones, useFlujo } from './flujo';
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
/** En el orden de la compra. Sin documento, la especificación es opcional y va aparte. */
const ETAPAS = PANELES.filter((p) => p !== 'especificacion');
const ETAPAS_CON_DOCUMENTO: Panel[] = ['especificacion', ...ETAPAS];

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
  const envio = ultimoEnvio(data.cotizaciones);
  return data.cotizaciones.length ? (
    data.cotizaciones.map((c, i) => (
      <Solicitud key={c.id} obra={obra} c={c} abierta={envio.length ? envio.includes(c) : i === 0} />
    ))
  ) : (
    <Vacio>Cuando envíes el pedido, aquí comparas lo que responda cada proveedor.</Vacio>
  );
}

/** Mientras el agente arma la primera propuesta todavía no hay nada que mostrar al lado. */
function Preparando() {
  return (
    <div className="space-y-4">
      <div className={`${TARJETA} flex items-center gap-3 p-4`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
          <Mascota clara animo="piensa" className="h-8 w-8" />
        </span>
        <div className="min-w-0">
          <p className="font-bold">Buscando tus materiales</p>
          <p className="text-sm text-tenue">El agente te los propone en la conversación y aquí armas tu lista.</p>
        </div>
      </div>
      <Esqueleto filas={5} texto="Buscando tus materiales" />
    </div>
  );
}

function Mesa({ obra }: { obra: VistaObra }) {
  const { paso, hechas } = useFlujo(obra);
  const { agregar } = useLista(obra.id);
  const [consulta, setConsulta] = useSearchParams();
  // En celular se ve una a la vez; en pantalla grande, las dos.
  const [vista, setVista] = useState<'chat' | 'resultados'>('chat');
  // undefined = ventana cerrada; null = abierta sin nada leído.
  const [porCruzar] = usePendientesDe('revisar', obra.id);
  const [carga, setCarga] = useState<Carga | null | undefined>(() => porRevisar.get(obra.id) ?? porCruzar?.lista);
  // La persona escribió «empieza»: el panel del pedido lo envía una vez.
  const [empezarYa, setEmpezarYa] = useState(false);
  const alEmpezar = useCallback(() => setEmpezarYa(false), []);
  const pensando = useIsMutating({ mutationKey: claveConversar(obra.id) }) > 0;
  const documento = conEspecificacion(obra);
  const pedido = PANELES.find((p) => p === consulta.get('ver'));
  const panel = pedido ?? paso?.panel ?? 'materiales';
  const recomendar = panel === 'pedido' && consulta.get('paso') === 'recomendacion';
  // Cada pantalla queda en el historial del navegador: «atrás» vuelve a la anterior y no sale de la compra.
  const ver = (p: Panel, recomendacion = false) => {
    if (p === pedido && recomendacion === recomendar) return;
    setConsulta({ ver: p, ...(recomendacion ? { paso: 'recomendacion' } : {}) });
  };
  const abrir = (p: Panel, recomendacion = false) => {
    ver(p, recomendacion);
    setVista('resultados');
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col md:flex-row">
      {/* En celular el título, volver y el cambio Chat/Resultados siempre quedan a la mano. */}
      <div className="shrink-0 border-b border-borde bg-white px-3 pt-1.5 pb-2 md:hidden">
        <div className="flex items-center gap-1">
          <Link
            to="/obras"
            aria-label="Volver a tus compras"
            className="-ml-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-suave"
          >
            <ArrowLeft size={20} />
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-base font-bold">{obra.nombre}</h1>
        </div>
        <Pestanas
          nombre="Qué ver"
          opciones={{ chat: 'Conversación', resultados: NOMBRES[panel] }}
          valor={vista}
          cambiar={setVista}
          className="mt-1"
        />
      </div>

      <section
        aria-label="Agente"
        className={`min-h-0 flex-1 border-borde md:block md:w-[21rem] md:flex-none md:border-r lg:w-[25rem] xl:w-[28rem] ${
          vista === 'chat' ? 'flex flex-col' : 'hidden'
        }`}
      >
        <Chat
          obra={obra}
          paso={paso}
          // Si falta un dato, aunque la dirección diga otra cosa, lo que se ve es el formulario.
          lugar={{ panel, recomendar: recomendar && Boolean(paso?.recomendar) }}
          visible={vista === 'chat'}
          // En tablet y PC cambia el panel del lado; en celular la persona decide cuándo dejar el chat.
          mostrar={(p, r) => (window.matchMedia('(min-width: 48rem)').matches ? ver(p, r) : abrir(p, r))}
          empezar={() => {
            abrir('pedido', true);
            setEmpezarYa(true);
          }}
          cargar={setCarga}
        />
      </section>

      <section
        aria-label="Resultados"
        className={`min-h-0 min-w-0 flex-1 flex-col md:flex ${vista === 'resultados' ? 'flex' : 'hidden'}`}
      >
        <header className="shrink-0 border-b border-borde bg-white px-3 shadow-2xs md:px-5 md:pt-2.5">
          <div className="hidden items-center gap-2 pb-1 md:flex">
            <Link
              to="/obras"
              aria-label="Volver a tus compras"
              className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-texto hover:bg-suave hover:text-marca"
            >
              <ArrowLeft size={19} />
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-bold leading-tight text-marca">{obra.nombre}</h1>
              <p className="text-xs text-tenue">
                {[
                  obra.lista.length
                    ? `${obra.lista.length} ${obra.lista.length === 1 ? 'material' : 'materiales'}`
                    : 'Sin materiales aún',
                  obra.paginas
                    ? `Especificación (${obra.paginas} págs.)`
                    : obra.licitacion
                      ? `${obra.licitacion.compraAgil ? 'Compra Ágil' : 'Licitación'} ${obra.licitacion.codigo}`
                      : documento
                      ? 'Desde una especificación'
                      : 'Compra directa sin especificación',
                ].join(' · ')}
              </p>
            </div>
          </div>
          <nav
            aria-label="Etapas de la compra"
            className="-mx-3 flex items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none] md:-mx-5 md:px-5"
          >
            {/* Los dos costados miden lo mismo: las etapas quedan al medio aunque a la derecha vaya la especificación. */}
            <span className="hidden flex-1 md:block" />
            <div className="mx-auto flex shrink-0 items-center gap-1 sm:gap-2">
              {(documento ? ETAPAS_CON_DOCUMENTO : ETAPAS).map((p, i) => (
                <Fragment key={p}>
                  {i ? <ChevronRight size={16} className="shrink-0 text-tenue/60" aria-hidden /> : null}
                  <button
                    type="button"
                    aria-current={panel === p ? 'step' : undefined}
                    onClick={() => abrir(p)}
                    className={`-mb-px flex min-h-11 items-center gap-2 border-b-2 px-2.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-3 ${
                      panel === p ? 'border-acento text-marca' : 'border-transparent text-tenue hover:text-marca'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        hechas[p]
                          ? 'bg-emerald-600 text-white'
                          : panel === p
                            ? 'bg-marca text-white'
                            : 'bg-borde/90 text-texto'
                      }`}
                    >
                      {hechas[p] ? <Check size={12} aria-label="Listo" /> : i + 1}
                    </span>
                    {NOMBRES[p]}
                  </button>
                </Fragment>
              ))}
            </div>
            <div className="flex flex-1 justify-end">
              {documento ? null : (
                <button
                  type="button"
                  aria-current={panel === 'especificacion' ? 'step' : undefined}
                  onClick={() => abrir('especificacion')}
                  className={`my-1.5 inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    panel === 'especificacion'
                      ? 'border-acento bg-acento-fondo text-marca'
                      : 'border-borde bg-suave/70 text-texto hover:border-marca/30 hover:bg-suave'
                  }`}
                >
                  <FileText size={14} aria-hidden />
                  <span>{NOMBRES.especificacion}</span>
                  <span className="font-normal text-tenue">· opcional</span>
                </button>
              )}
            </div>
          </nav>
        </header>
        <div key={panel} className="seguro-abajo @container relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6">
          <div className="anim-entrar mx-auto max-w-4xl space-y-4">
            {panel === 'materiales' ? (
              <>
                {pensando && !obra.lista.length ? <Preparando /> : null}
                {/* Se oculta sin desmontar: no se pierde lo buscado en el catálogo. */}
                <div className={pensando && !obra.lista.length ? 'hidden' : ''}>
                  <PanelMateriales obra={obra} cargar={() => setCarga(null)} seguir={() => ver('pedido')} />
                </div>
              </>
            ) : panel === 'especificacion' ? (
              <PanelEspecificacion obra={obra} seguir={() => ver('pedido')} />
            ) : panel === 'pedido' ? (
              <PanelPedido
                obra={obra}
                recomendar={recomendar}
                verRecomendacion={(r) => ver('pedido', r)}
                empezarYa={empezarYa}
                alEmpezar={alEmpezar}
                verOfertas={() => ver('ofertas')}
              />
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
            agregar(...lineas);
            ver('materiales');
          }}
          cerrar={() => {
            porRevisar.delete(obra.id);
            if (porCruzar) void cola.quitar(porCruzar.id);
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
      {error ? <Aviso error={error} /> : <Esqueleto filas={5} />}
      <Link to="/obras" className="inline-flex min-h-11 items-center font-semibold underline">
        Volver a tus compras
      </Link>
    </main>
  );
}
