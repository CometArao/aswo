import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  CalendarDays,
  ChevronDown,
  CircleCheck,
  Clock,
  CreditCard,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Send,
  Sparkles,
  Truck,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  cantidadRara,
  COMUNAS,
  comunaMasCercana,
  direccionDePunto,
  empresaCompleta,
  faltaEnPedido,
  FORMAS_PAGO,
  notaAfuera,
  PedirCotizacion,
  puntoDeDireccion,
  TIPOS_PEDIDO,
  ultimoEnvio,
  type Cotizacion,
  type PlanEnvio,
  type TipoPedido,
  type VistaCotizaciones,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, pesos } from '../../ui/formato';
import { Mascota } from '../../ui/mascota';
import { Aviso, Boton, CAJA, Campo, Cargando, CASILLA, TARJETA } from '../../ui/piezas';
import { FormularioEmpresa } from '../cuentas/empresa';
import { useUsuario } from '../cuentas/sesion';
import { PanelAfuera, useAfuera } from './afuera';
import { claveCotizaciones, useCotizaciones } from './flujo';
import { usePedido } from './usar-obra';

const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const OPCIONES = [...new Set(COMUNAS.map(([, region]) => region))].map((region) => (
  <optgroup key={region} label={region}>
    {COMUNAS.filter(([, r]) => r === region).map(([n]) => (
      <option key={n}>{n}</option>
    ))}
  </optgroup>
));

/** Hoy en la hora de la persona, AAAA-MM-DD. */
const hoy = () => new Date().toLocaleDateString('en-CA');

function Titulo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <header>
      <h2 className="text-2xl font-bold text-marca">{titulo}</h2>
      <p className="mt-1 text-sm text-tenue">{children}</p>
    </header>
  );
}

/** Una de dos o tres respuestas posibles, como tarjeta. */
function Opcion({
  grupo,
  activa,
  elegir,
  Icono,
  titulo,
  detalle,
}: {
  grupo: string;
  activa: boolean;
  elegir: () => void;
  Icono: LucideIcon;
  titulo: string;
  detalle: string;
}) {
  return (
    <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-borde bg-white p-3.5 transition-colors hover:border-marca/40 has-checked:border-marca has-checked:bg-marca/[0.03] has-checked:ring-2 has-checked:ring-marca/15 has-focus-visible:outline-3 has-focus-visible:outline-acento">
      <input type="radio" name={grupo} className="sr-only" checked={activa} onChange={elegir} />
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${activa ? 'bg-marca text-acento' : 'bg-suave text-marca'}`}
      >
        <Icono size={19} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-marca">{titulo}</span>
        <span className="block text-xs text-tenue">{detalle}</span>
      </span>
    </label>
  );
}

function Pregunta({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <fieldset className={`${TARJETA} p-5`}>
      <legend className="sr-only">{titulo}</legend>
      <p aria-hidden className="mb-3 flex items-center gap-2.5 text-base font-bold text-marca">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-marca text-xs text-white">{n}</span>
        {titulo}
      </p>
      <div className="space-y-3">{children}</div>
    </fieldset>
  );
}

function Empresa() {
  const { empresa } = useUsuario();
  const completa = empresaCompleta(empresa);
  const [editando, setEditando] = useState(false);
  if (completa && !editando) {
    return (
      <p className="text-center text-sm text-tenue">
        Se cotiza a nombre de <strong className="text-texto">{empresa.nombre}</strong>.{' '}
        <button type="button" onClick={() => setEditando(true)} className="font-semibold text-marca underline">
          Cambiar
        </button>
      </p>
    );
  }
  return (
    <section className={`${TARJETA} space-y-3 p-5`}>
      <div>
        <h3 className="text-base font-bold text-marca">Datos de tu empresa</h3>
        <p className="text-sm text-tenue">Los proveedores los necesitan para cotizar y facturar. Se piden una sola vez.</p>
      </div>
      <FormularioEmpresa listo={() => setEditando(false)} />
    </section>
  );
}

/** Ubicación, fecha y pago. El agente completa los mismos datos desde la conversación. */
function Datos({ obra, seguir }: { obra: VistaObra; seguir: () => void }) {
  const { pedido: p } = obra;
  const { error, cambiar } = usePedido(obra.id);
  const completa = empresaCompleta(useUsuario().empresa);
  const punto = puntoDeDireccion(p.calle);
  const [escrita, setEscrita] = useState(!punto && Boolean(p.comuna || p.calle));
  const [conFecha, setConFecha] = useState(p.fecha !== null);
  const [buscando, setBuscando] = useState(false);
  const [errorGps, setErrorGps] = useState<string | null>(null);

  const ubicarme = () => {
    setEscrita(false);
    setErrorGps(null);
    if (!navigator.geolocation) return setErrorGps('Este navegador no entrega tu ubicación. Escribe la dirección.');
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => {
        setBuscando(false);
        cambiar({ comuna: comunaMasCercana(latitude, longitude) || null, calle: direccionDePunto(latitude, longitude) });
      },
      () => {
        setBuscando(false);
        setErrorGps('No pudimos leer tu ubicación. Revisa el permiso del navegador o escribe la dirección.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };
  const escribir = () => {
    setEscrita(true);
    setErrorGps(null);
    if (punto) cambiar({ calle: null });
  };

  const faltan = [
    ...faltaEnPedido(p),
    conFecha && !p.fecha ? 'la fecha' : '',
    completa ? '' : 'los datos de tu empresa',
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <Titulo titulo="Tres datos y lo pido por ti">
        Con esto busco a los proveedores y te recomiendo cómo pedir tus materiales.
      </Titulo>

      <Pregunta n={1} titulo="¿Dónde los necesitas?">
        <div className="grid gap-3 @lg:grid-cols-2">
          <Opcion
            grupo="ubicacion"
            activa={!escrita && (buscando || punto !== null)}
            elegir={ubicarme}
            Icono={LocateFixed}
            titulo="Mi ubicación actual"
            detalle="Uso el GPS de este equipo"
          />
          <Opcion
            grupo="ubicacion"
            activa={escrita}
            elegir={escribir}
            Icono={MapPin}
            titulo="Una dirección específica"
            detalle="Escribe la calle y la comuna"
          />
        </div>
        {buscando ? (
          <p role="status" className="flex items-center gap-2 text-sm text-tenue">
            <LoaderCircle size={16} className="animate-spin" aria-hidden /> Buscando tu ubicación…
          </p>
        ) : punto && !escrita ? (
          <p className="flex flex-wrap items-center gap-x-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <CircleCheck size={16} className="shrink-0" aria-hidden />
            <span>
              Estás en <strong>{p.comuna}</strong>.
            </span>
            <button type="button" onClick={ubicarme} className="ml-auto font-semibold underline">
              Actualizar
            </button>
          </p>
        ) : null}
        <Aviso error={errorGps} />
        {escrita ? (
          <div className="grid gap-3 @lg:grid-cols-2">
            {p.despacho ? (
              <Campo
                // Si el agente anota otra dirección, el campo la muestra.
                key={p.calle}
                etiqueta="Calle y número"
                defaultValue={p.calle ?? ''}
                placeholder="Av. Pajaritos 1234"
                maxLength={250}
                onBlur={(e) => {
                  const calle = e.target.value.trim();
                  if (calle !== (p.calle ?? '') && (!calle || calle.length >= 3)) cambiar({ calle: calle || null });
                }}
              />
            ) : null}
            <label className="block text-sm font-semibold text-texto">
              <span className="mb-1.5 block">Comuna</span>
              <select
                value={p.comuna ?? ''}
                onChange={(e) => cambiar({ comuna: e.target.value || null })}
                className={`${CAJA} h-12 font-normal`}
              >
                <option value="">Elige la comuna</option>
                {OPCIONES}
              </select>
            </label>
          </div>
        ) : null}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className={CASILLA}
            checked={!p.despacho}
            onChange={(e) => cambiar({ despacho: !e.target.checked })}
          />
          Los retiro yo en la ferretería
        </label>
      </Pregunta>

      <Pregunta n={2} titulo="¿Para cuándo?">
        <div className="grid gap-3 @lg:grid-cols-2">
          <Opcion
            grupo="fecha"
            activa={!conFecha}
            elegir={() => {
              setConFecha(false);
              if (p.fecha) cambiar({ fecha: null });
            }}
            Icono={Zap}
            titulo="Lo antes posible"
            detalle="Priorizo a quien entregue primero"
          />
          <Opcion
            grupo="fecha"
            activa={conFecha}
            elegir={() => setConFecha(true)}
            Icono={CalendarDays}
            titulo="En una fecha"
            detalle={p.fecha ? `A más tardar el ${dia(p.fecha)}` : 'Elige el día en que los necesitas'}
          />
        </div>
        {conFecha ? (
          <Campo
            etiqueta="Fecha requerida"
            type="date"
            min={hoy()}
            value={p.fecha ?? ''}
            onChange={(e) => cambiar({ fecha: e.target.value || null })}
          />
        ) : null}
      </Pregunta>

      <Pregunta n={3} titulo="¿Cómo pagas?">
        <div className="grid gap-3 @lg:grid-cols-2">
          <Opcion
            grupo="pago"
            activa={p.pago === 'contado'}
            elegir={() => cambiar({ pago: 'contado' })}
            Icono={Banknote}
            titulo={FORMAS_PAGO.contado}
            detalle="Transfieres cuando llega la factura"
          />
          <Opcion
            grupo="pago"
            activa={p.pago === 'credito'}
            elegir={() => cambiar({ pago: 'credito' })}
            Icono={CreditCard}
            titulo={FORMAS_PAGO.credito}
            detalle="Busco proveedores que den crédito"
          />
        </div>
      </Pregunta>

      <Empresa />
      <Aviso error={error} />
      <div className="space-y-2">
        <Boton className="min-h-12 w-full" disabled={faltan.length > 0 || buscando} onClick={seguir}>
          <Sparkles size={17} aria-hidden />
          Continuar
        </Boton>
        {faltan.length ? (
          <p className="text-center text-sm text-tenue">Falta {new Intl.ListFormat('es').format(faltan)}.</p>
        ) : null}
      </div>
    </div>
  );
}

const PLANES: Record<TipoPedido, { Icono: LucideIcon; tono: string; resumen: string; detalle: string }> = {
  rapido: {
    Icono: Zap,
    tono: 'bg-marca/[0.06] text-marca',
    resumen: 'Stock de ferreterías cercanas',
    detalle: 'Para tener precio hoy y recibir lo que ya está en bodega.',
  },
  calzada: {
    Icono: Truck,
    tono: 'bg-acento-fondo text-acento-texto',
    resumen: 'A pedido, con distribuidores',
    detalle: 'Para calzar el producto, la cantidad y el plazo exactos, y mejorar el precio.',
  },
};

type Resultado = { estado: 'enviada' } | { estado: 'error'; error: string };

/** Las filas se comparten entre las dos tarjetas (subgrid): todo queda a la misma altura, con la lista abierta o cerrada. */
function Plan({
  plan,
  enviando,
  resultado,
  abierto,
  alternar,
}: {
  plan: PlanEnvio;
  enviando: boolean;
  resultado: Resultado | undefined;
  abierto: boolean;
  alternar: () => void;
}) {
  const { Icono, tono, resumen, detalle } = PLANES[plan.tipo];
  const lista = plan.proveedores
    .filter((p) => p.precioLista)
    .sort((a, b) => b.precioLista!.cubiertos - a.precioLista!.cubiertos || a.precioLista!.total - b.precioLista!.total)[0];
  return (
    <article className={`${TARJETA} row-span-3 grid grid-rows-subgrid p-5 sm:p-6`}>
      <div>
        <div className="flex items-start justify-between gap-3">
          <span className={`flex h-14 w-14 items-center justify-center rounded-full ${tono}`}>
            <Icono size={26} aria-hidden />
          </span>
          {enviando ? (
            <LoaderCircle size={20} className="animate-spin text-tenue" aria-label="Enviando" />
          ) : resultado?.estado === 'enviada' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CircleCheck size={14} aria-hidden /> Enviado
            </span>
          ) : null}
        </div>
        <h3 className="mt-4 text-lg font-bold text-marca">{TIPOS_PEDIDO[plan.tipo]}</h3>
        <p className="text-sm font-medium text-texto">{resumen}</p>
        <p className="mt-2 text-sm text-tenue">{detalle}</p>
      </div>
      <div className="space-y-3">
        <p className="flex w-fit items-center gap-1.5 rounded-full bg-suave px-3 py-1 text-xs font-medium text-texto">
          <Clock size={14} className="text-acento-texto" aria-hidden />
          Responden en {plan.horas} h hábiles
        </p>
        <p className="text-sm">
          {lista ? (
            <>
              Desde <strong>{pesos(lista.precioLista!.total)}</strong>{' '}
              <span className="text-tenue">
                según lista, por {lista.precioLista!.cubiertos} de {lista.precioLista!.pedidos} materiales
              </span>
            </>
          ) : (
            <span className="text-tenue">El precio llega con cada cotización</span>
          )}
        </p>
      </div>
      <div className="border-t border-borde pt-2 text-sm">
        <button
          type="button"
          aria-expanded={abierto}
          onClick={alternar}
          className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-semibold text-marca"
        >
          Se lo pido a {contar(plan.proveedores.length, 'proveedor', 'proveedores')}
          <ChevronDown size={16} className={`transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {abierto ? (
          <ul className="space-y-1.5 pb-1">
            {plan.proveedores.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{p.nombre.replace(/\s*\(Demo\)$/, '')}</span>
                <span className="shrink-0 text-tenue">
                  {p.km !== null ? `${p.km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km` : p.comuna}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {resultado?.estado === 'error' ? (
          <div className="mt-3">
            <Aviso error={resultado.error} />
          </div>
        ) : null}
      </div>
    </article>
  );
}

/** Para reconocer lo que ya se pidió antes. */
const firma = (x: { nombre: string; unidad: string }) => `${x.nombre}|${x.unidad}`;

/** Lo que falta pedir: si ya está todo pedido, se vuelve a pedir completo. */
function porPedir(obra: VistaObra, vista: VistaCotizaciones) {
  const listas = vista.partidas.filter((p) => !p.impedimento);
  const items = vista.cotizaciones.filter((c) => c.estado === 'enviada').flatMap((c) => c.items);
  const pedidos = new Set(items.map(firma));
  const partidas = new Set(items.flatMap((i) => i.partida ?? []));
  const nuevos = {
    materiales: obra.lista.filter((l) => !pedidos.has(firma(l))),
    partidas: listas.filter((p) => !partidas.has(p.partida)),
  };
  const hay = nuevos.materiales.length + nuevos.partidas.length > 0;
  return { hay, ...(hay ? nuevos : { materiales: obra.lista, partidas: listas }) };
}

export const clavePedir = (obra: string) => ['pedir', obra];

/** El agente recomienda las dos formas de pedir. "Empezar" es la aprobación: ahí salen ambas. */
function Recomendado({
  obra,
  vista,
  volver,
  alEnviar,
  empezarYa,
  alEmpezar,
  verOfertas,
}: {
  obra: VistaObra;
  vista: VistaCotizaciones;
  volver: () => void;
  alEnviar: () => void;
  /** La persona escribió «empieza» con esto a la vista: es lo mismo que apretar el botón. */
  empezarYa: boolean;
  alEmpezar: () => void;
  verOfertas: () => void;
}) {
  const cache = useQueryClient();
  const { pedido: p } = obra;
  // Se fija al entrar: al enviar cambia lo que ya está pedido.
  const [{ materiales, partidas }] = useState(() => porPedir(obra, vista));
  const [ids, setIds] = useState(() => ({ rapido: crypto.randomUUID(), calzada: crypto.randomUUID() }));
  const [resultados, setResultados] = useState<Partial<Record<TipoPedido, Resultado>>>({});
  // Las dos listas se abren juntas para compararlas.
  const [abierto, setAbierto] = useState(false);
  const [sinElegir, setSinElegir] = useState(false);
  const raras = [...materiales, ...partidas.flatMap((x) => x.items)].flatMap((m) => {
    const motivo = cantidadRara(m);
    return motivo ? [`${m.nombre}: ${motivo}`] : [];
  });
  const sinAprobar = vista.partidas.filter((x) => x.impedimento).length;
  const total = materiales.length + partidas.length;
  const punto = puntoDeDireccion(p.calle);

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['envio', obra.id, p.comuna, p.despacho, p.calle, p.pago, obra.lista.map((m) => `${m.clave}:${m.cantidad}`).join()],
    queryFn: () =>
      api.recomendarEnvio({ comuna: p.comuna!, despacho: p.despacho, obra: obra.id, pago: p.pago!, punto }),
    staleTime: 5 * 60_000,
  });
  const afuera = useAfuera(data?.afuera);
  const planes = data?.afuera ? (afuera.plan ? [afuera.plan] : []) : (data?.planes ?? []);

  const enviarPlan = async ({ tipo, horas, proveedores }: PlanEnvio): Promise<Resultado> => {
    const r = PedirCotizacion.safeParse({
      id: ids[tipo],
      partidas: partidas.map(({ partida, huella }) => ({ partida, huella })),
      materiales: materiales.map(({ clave, cantidad }) => ({ clave, cantidad })),
      proveedores: proveedores.filter((x) => !x.correo).map((x) => x.id),
      nuevos: proveedores.flatMap((x) => (x.correo ? [{ id: x.id, correo: x.correo, ...(x.propio ? { nombre: x.nombre } : {}) }] : [])),
      direccion: p.despacho ? `${p.calle}, ${p.comuna}` : null,
      fecha: p.fecha,
      horas,
      notas: data?.afuera ? notaAfuera(p.comuna!) : null,
      pago: p.pago,
      tipo,
    });
    if (!r.success) return { estado: 'error', error: r.error.issues[0]?.message ?? 'Revisa los datos.' };
    try {
      const c: Cotizacion = await api.pedirCotizacion(obra.id, r.data);
      if (c.estado !== 'error') return { estado: 'enviada' };
      // Quedó registrada como fallida: otro intento es otra solicitud.
      setIds((v) => ({ ...v, [tipo]: crypto.randomUUID() }));
      return { estado: 'error', error: c.error ?? 'No se pudo enviar.' };
    } catch (e) {
      return { estado: 'error', error: e instanceof Error ? e.message : 'No se pudo enviar.' };
    }
  };

  const pendientes = planes.filter((x) => resultados[x.tipo]?.estado !== 'enviada');
  const empezar = useMutation({
    mutationKey: clavePedir(obra.id),
    onMutate: alEnviar,
    // Van a la vez y por separado: si una falla, la otra sale igual.
    mutationFn: (planes: PlanEnvio[]) =>
      Promise.all(
        planes.map(async (x) => {
          const r = await enviarPlan(x);
          setResultados((v) => ({ ...v, [x.tipo]: r }));
          return r;
        }),
      ),
    onSuccess: async (r) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: claveCotizaciones(obra.id) }),
        cache.invalidateQueries({ queryKey: ['obra', obra.id] }),
        cache.invalidateQueries({ queryKey: ['obras'] }),
      ]);
      if (r.every((x) => x.estado === 'enviada')) verOfertas();
    },
  });

  // Una orden vale una vez: se apaga antes de enviar, y también si no hay a quién pedirle.
  useEffect(() => {
    if (!empezarYa || !(data || error)) return;
    alEmpezar();
    if (data && pendientes.length && total && !empezar.isPending) empezar.mutate(pendientes);
    else if (data?.afuera && !planes.length) setSinElegir(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empezarYa, data, error]);

  const regresar = (
    <button
      type="button"
      onClick={volver}
      disabled={empezar.isPending}
      className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-tenue hover:text-marca disabled:opacity-60"
    >
      <ArrowLeft size={16} aria-hidden /> Cambiar los datos
    </button>
  );

  if (error) {
    return (
      <div className="space-y-4">
        {regresar}
        <Aviso error={error} />
        <Boton estilo="borde" cargando={isFetching} onClick={() => void refetch()}>
          Intentar de nuevo
        </Boton>
      </div>
    );
  }
  if (!data) {
    return (
      <div role="status" className={`${TARJETA} flex flex-col items-center px-6 py-16 text-center`}>
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-marca text-acento">
          <Mascota clara animo="piensa" className="h-11 w-11" />
        </span>
        <p className="mt-5 text-lg font-bold text-marca">Preparando tu pedido</p>
        <p className="mt-1 max-w-sm text-sm text-tenue">
          Busco quién llega a {p.comuna}, comparo precios de lista y reviso quién acepta tu forma de pago.
        </p>
      </div>
    );
  }
  if (!data.planes.length && !data.afuera) {
    return (
      <div className="space-y-4">
        {regresar}
        <p className={`${TARJETA} p-8 text-center text-sm text-tenue`}>
          No encontré proveedores que lleguen a {data.comuna}. Prueba con otra ubicación o con retiro en tienda.
        </p>
      </div>
    );
  }

  const ambos = data.planes.length === 2;
  const destinatarios = pendientes.reduce((s, x) => s + x.proveedores.length, 0);
  const reales = pendientes.reduce((s, x) => s + x.proveedores.filter((y) => !y.practica).length, 0);
  const fallaron = Object.values(resultados).some((r) => r.estado === 'error');
  const salioAlguno = Object.values(resultados).some((r) => r.estado === 'enviada');
  return (
    <div className="space-y-4">
      {regresar}
      <Titulo
        titulo={
          data.afuera
            ? `No tengo proveedores que lleguen a ${data.comuna}, pero encontré a quién preguntarle`
            : ambos
              ? 'Te recomiendo pedir por las dos vías'
              : 'Te recomiendo este pedido'
        }
      >
        {data.afuera
          ? 'Son los más cercanos con correo. Revisa a quién le pido antes de empezar.'
          : ambos
          ? 'Mando las dos solicitudes a la vez, comparo lo que respondan y te digo cuál conviene.'
          : 'Para tu ubicación y forma de pago solo hay proveedores de este tipo.'}
      </Titulo>

      {data.afuera ? (
        <>
          <PanelAfuera
            comuna={data.comuna}
            despacho={p.despacho}
            afuera={data.afuera}
            seleccion={afuera}
            fijo={empezar.isPending || resultados.calzada?.estado === 'enviada'}
          />
          <Aviso error={resultados.calzada?.estado === 'error' ? resultados.calzada.error : null} />
        </>
      ) : null}
      <div className="grid gap-4 @2xl:grid-cols-2">
        {data.planes.map((x) => (
          <Plan
            key={x.tipo}
            plan={x}
            enviando={empezar.isPending && resultados[x.tipo]?.estado !== 'enviada'}
            resultado={resultados[x.tipo]}
            abierto={abierto}
            alternar={() => setAbierto(!abierto)}
          />
        ))}
      </div>

      <section className={`${TARJETA} flex flex-col gap-4 p-5 @lg:flex-row @lg:items-center @lg:justify-between`}>
        <div className="min-w-0">
          <p className="text-lg font-bold text-marca">{fallaron ? 'Algo no salió' : '¿Empezamos?'}</p>
          <p className="text-sm text-tenue">
            {data.afuera && !planes.length
              ? 'Marca o agrega al menos un proveedor para poder pedir.'
              : fallaron
              ? 'Puedes intentar de nuevo lo que falló: lo que ya salió no se repite.'
              : `Pido ${contar(total, 'material', 'materiales')} a ${contar(destinatarios, 'proveedor', 'proveedores')}, ${
                  p.despacho ? `con despacho en ${p.comuna}` : data.afuera ? `para ${p.comuna}` : 'con retiro en tienda'
                }, ${p.fecha ? `para el ${dia(p.fecha)}` : 'lo antes posible'}. No se compra nada sin tu aprobación.`}
          </p>
          {sinElegir && !planes.length ? (
            <p role="alert" className="mt-1 text-sm font-semibold text-red-700">
              Todavía no envié nada: no hay ningún proveedor marcado.
            </p>
          ) : null}
          {reales ? (
            <p className="mt-1 text-sm text-acento-texto">
              {contar(reales, 'es una empresa real que recibirá', 'son empresas reales que recibirán')} tu solicitud.
            </p>
          ) : null}
          {raras.length ? (
            <div className="mt-2 rounded-lg bg-acento-fondo p-3 text-sm">
              <p className="font-semibold">Revisa estas cantidades antes de enviar</p>
              <ul className="list-disc pl-5">
                {raras.slice(0, 5).map((r) => (
                  <li key={r} className="break-words">
                    {r}
                  </li>
                ))}
              </ul>
              {raras.length > 5 ? <p>Y {raras.length - 5} más.</p> : null}
            </div>
          ) : null}
          {sinAprobar ? (
            <p className="mt-1 text-sm text-acento-texto">
              {contar(sinAprobar, 'partida de la especificación no va', 'partidas de la especificación no van')}: falta
              revisarlas.
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {salioAlguno && !empezar.isPending ? (
            <Boton estilo="borde" className="min-h-12" onClick={verOfertas}>
              Ver respuestas
            </Boton>
          ) : null}
          <Boton
            className="min-h-12 flex-1 px-6"
            cargando={empezar.isPending}
            disabled={!pendientes.length || !total}
            onClick={() => empezar.mutate(pendientes)}
          >
            {empezar.isPending ? (
              'Enviando…'
            ) : (
              <>
                <Send size={17} aria-hidden />
                {fallaron ? 'Reintentar' : 'Sí, empezar'}
              </>
            )}
          </Boton>
        </div>
      </section>
    </div>
  );
}

/** Todo lo de la lista ya está pedido: se sigue en Ofertas, o se pide otra vez. */
function YaPedido({ vista, verOfertas, otra }: { vista: VistaCotizaciones; verOfertas: () => void; otra: () => void }) {
  const envio = ultimoEnvio(vista.cotizaciones);
  return (
    <section className={`${TARJETA} p-6`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
        <CircleCheck size={22} aria-hidden />
      </span>
      <h2 className="mt-3 text-xl font-bold text-marca">Tu pedido ya está en marcha</h2>
      <p className="mt-1 text-sm text-tenue">Comparo las ofertas apenas respondan.</p>
      <ul className="mt-5 space-y-2">
        {envio.map((c) => (
          <li key={c.id} className="rounded-xl border border-borde px-4 py-3 text-sm">
            <span className="block font-semibold">{c.tipo ? TIPOS_PEDIDO[c.tipo] : c.nombre}</span>
            <span className="block text-xs text-tenue">{c.proveedores.map((x) => x.nombre).join(', ')}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col gap-2 @lg:flex-row">
        <Boton className="min-h-12 flex-1" onClick={verOfertas}>
          Ver respuestas
        </Boton>
        <Boton estilo="borde" className="min-h-12" onClick={otra}>
          Pedir de nuevo
        </Boton>
      </div>
    </section>
  );
}

/** La recomendación tiene su propia dirección: se llega igual desde la conversación, al volver atrás o al recargar. */
export function PanelPedido({
  obra,
  recomendar,
  verRecomendacion,
  empezarYa,
  alEmpezar,
  verOfertas,
}: {
  obra: VistaObra;
  recomendar: boolean;
  empezarYa: boolean;
  alEmpezar: () => void;
  verRecomendacion: (ver: boolean) => void;
  verOfertas: () => void;
}) {
  const { data: vista, error } = useCotizaciones(obra.id);
  const completa = empresaCompleta(useUsuario().empresa);
  const [otra, setOtra] = useState(false);
  // Al enviar ya no queda nada por pedir, pero aquí se ve cómo salió cada solicitud.
  const [enviando, setEnviando] = useState(false);
  const aLaVista =
    recomendar && completa && !faltaEnPedido(obra.pedido).length && Boolean(vista && (otra || enviando || porPedir(obra, vista).hay));
  // Si la recomendación no está a la vista, la orden se olvida: nunca sale sola más tarde.
  useEffect(() => {
    if (empezarYa && vista && !aLaVista) alEmpezar();
  }, [empezarYa, vista, aLaVista, alEmpezar]);
  if (!vista) return error ? <Aviso error={error} /> : <Cargando />;
  if (!obra.lista.length && !vista.partidas.some((p) => !p.impedimento)) {
    return (
      <p className="rounded-xl border border-dashed border-borde bg-white p-10 text-center text-sm text-tenue">
        {vista.partidas.length
          ? 'Primero revisa y aprueba las cantidades de la especificación, o elige materiales.'
          : 'Primero dime qué materiales necesitas.'}
      </p>
    );
  }
  if (!otra && !enviando && !porPedir(obra, vista).hay) {
    return <YaPedido vista={vista} verOfertas={verOfertas} otra={() => (setOtra(true), verRecomendacion(false))} />;
  }
  // Si el agente borra un dato desde la conversación, se vuelve a preguntar.
  if (recomendar && completa && !faltaEnPedido(obra.pedido).length) {
    // Si cambia la lista, se recomienda de nuevo.
    const lista = obra.lista.map((l) => `${l.clave}:${l.cantidad}`).join();
    return (
      <Recomendado
        key={lista}
        obra={obra}
        vista={vista}
        volver={() => verRecomendacion(false)}
        alEnviar={() => setEnviando(true)}
        empezarYa={empezarYa}
        alEmpezar={alEmpezar}
        verOfertas={verOfertas}
      />
    );
  }
  return <Datos obra={obra} seguir={() => verRecomendacion(true)} />;
}
