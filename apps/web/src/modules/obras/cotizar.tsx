import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, FileText, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  PedirCotizacion,
  type Comparacion,
  type Oferta,
  type PartidaCotizable,
  type Proveedor,
  type VistaCotizaciones,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, Ventana } from '../../ui/piezas';
import { numero } from './numeros';
import { useObra } from './usar-obra';

type SolicitudVista = VistaCotizaciones['cotizaciones'][number];

const TARJETA = 'rounded-xl border border-borde bg-white';
const CASILLA = 'h-5 w-5 shrink-0 accent-marca';
const cuando = (f: string) => new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });

const alternar = (s: Set<string>, v: string) => {
  const n = new Set(s);
  if (!n.delete(v)) n.add(v);
  return n;
};

function Practica() {
  return <span className="rounded bg-suave px-1.5 py-0.5 text-xs font-semibold text-tenue">De práctica</span>;
}

function Partidas({
  partidas,
  elegidas,
  alternar,
}: {
  partidas: PartidaCotizable[];
  elegidas?: Set<string>;
  alternar?: (partida: string) => void;
}) {
  return partidas.map((p) => (
    <label
      key={p.partida}
      className={`flex items-start gap-3 rounded-lg border border-borde p-3 text-sm ${p.impedimento ? 'bg-suave' : ''}`}
    >
      <input
        type="checkbox"
        className={`${CASILLA} mt-0.5`}
        disabled={p.impedimento !== null || !alternar}
        checked={!p.impedimento && (elegidas?.has(p.partida) ?? false)}
        onChange={() => alternar?.(p.partida)}
      />
      <span className="min-w-0 break-words">
        <span className="font-semibold">
          {p.partida} · {p.nombre}
        </span>
        {p.impedimento ? (
          <span className="block text-acento-texto">{p.impedimento}</span>
        ) : (
          p.items.map((i, n) => (
            <span key={n} className="block text-tenue">
              {numero(i.cantidad)} × {i.unidad}, {i.nombre}
            </span>
          ))
        )}
      </span>
    </label>
  ));
}

function Formulario({
  obra,
  partidas,
  proveedores,
  enviada,
}: {
  obra: string;
  partidas: PartidaCotizable[];
  proveedores: Proveedor[];
  enviada: () => void;
}) {
  const cache = useQueryClient();
  const [id] = useState(() => crypto.randomUUID());
  const listas = partidas.filter((p) => !p.impedimento);
  const [elegidas, setElegidas] = useState(() => new Set(listas.map((p) => p.partida)));
  const [destinos, setDestinos] = useState(new Set<string>());
  const [despacho, setDespacho] = useState(true);
  const [problema, setProblema] = useState<string | null>(null);
  const pedir = useMutation({
    mutationFn: (p: PedirCotizacion) => api.pedirCotizacion(obra, p),
    onSuccess: enviada,
    // También si falla: la solicitud pudo quedar registrada.
    onSettled: () => cache.invalidateQueries({ queryKey: ['cotizaciones', obra] }),
  });
  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const r = PedirCotizacion.safeParse({
      id,
      partidas: listas.filter((p) => elegidas.has(p.partida)).map(({ partida, huella }) => ({ partida, huella })),
      proveedores: [...destinos],
      direccion: despacho ? f.direccion : null,
      fecha: f.fecha || null,
      horas: Number(f.horas),
      notas: f.notas || null,
    });
    if (r.success) pedir.mutate(r.data);
    setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
  };

  return (
    <form onSubmit={alEnviar} className={`${TARJETA} space-y-5 p-4`}>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-bold">Qué cotizar</legend>
        <Partidas partidas={partidas} elegidas={elegidas} alternar={(p) => setElegidas(alternar(elegidas, p))} />
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-bold">A quién</legend>
        {proveedores.length ? null : <p className="text-sm text-tenue">No hay proveedores disponibles en ASWO.</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {proveedores.map((p) => (
            <label key={p.id} className="flex items-start gap-3 rounded-lg border border-borde p-3 text-sm">
              <input
                type="checkbox"
                className={`${CASILLA} mt-0.5`}
                checked={destinos.has(p.id)}
                onChange={() => setDestinos(alternar(destinos, p.id))}
              />
              <span className="min-w-0 break-words">
                <span className="font-semibold">{p.nombre}</span> {p.practica ? <Practica /> : null}
                <span className="block text-xs text-tenue">{p.rubros.join(', ')}</span>
                <span className="block text-xs text-tenue">
                  {p.zonas.length ? `Despacha a ${p.zonas.join(', ')}` : 'No informa dónde despacha'}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-bold">Entrega</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className={CASILLA}
            checked={despacho}
            onChange={(e) => setDespacho(e.target.checked)}
          />
          Con despacho a la obra
        </label>
        {despacho ? <Campo etiqueta="Dirección de entrega" name="direccion" maxLength={300} required /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Fecha requerida (opcional)" name="fecha" type="date" />
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Plazo para responder</span>
            <select name="horas" defaultValue="24" className={`${CAJA} h-12 font-normal`}>
              <option value="4">4 horas hábiles</option>
              <option value="24">24 horas hábiles</option>
              <option value="48">48 horas hábiles</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Notas (opcional)</span>
          <textarea name="notas" rows={3} maxLength={2000} className={`${CAJA} py-2.5 font-normal`} />
        </label>
      </fieldset>

      <Aviso error={problema ?? pedir.error} />
      <Boton type="submit" cargando={pedir.isPending} disabled={!elegidas.size || !destinos.size} className="w-full">
        <Send size={16} aria-hidden />
        {destinos.size > 1 ? `Enviar a ${destinos.size} proveedores` : 'Enviar solicitud'}
      </Boton>
    </form>
  );
}

function Aprobacion({ obra, c, oferta, cerrar }: { obra: string; c: SolicitudVista; oferta: Oferta; cerrar: () => void }) {
  const cache = useQueryClient();
  const comprar = useMutation({
    mutationFn: () => api.comprar(c.id, { oferta: oferta.id, total: oferta.total }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['cotizaciones', obra] });
      cerrar();
    },
    // Si la oferta cambió, que se vea la nueva.
    onError: () => cache.invalidateQueries({ queryKey: ['comparacion', c.id] }),
  });
  return (
    <Ventana titulo="Aprobar compra" cerrar={cerrar}>
      <div className="space-y-4 text-sm">
        <p>
          <strong>{oferta.proveedor}</strong> por <strong>{pesos(oferta.total)}</strong>, IVA incluido.
        </p>
        {oferta.faltan.length ? (
          <p className="text-acento-texto">Tendrás que comprar aparte: {oferta.faltan.join(', ')}</p>
        ) : null}
        <p className="text-tenue">
          Queda registrada a tu nombre y se genera la orden. ASWO no le avisa al proveedor: la orden la envías tú.
        </p>
        <Aviso error={comprar.error} />
        <Boton className="w-full" cargando={comprar.isPending} onClick={() => comprar.mutate()}>
          Aprobar compra
        </Boton>
      </div>
    </Ventana>
  );
}

function CompraAprobada({ obra, c }: { obra: string; c: SolicitudVista }) {
  const cache = useQueryClient();
  const [anulando, setAnulando] = useState(false);
  const anular = useMutation({
    mutationFn: () => api.anularCompra(c.id),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['cotizaciones', obra] }),
  });
  if (!c.compra) return null;
  return (
    <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <p className="flex items-start gap-2 text-emerald-800">
        <CircleCheck size={18} className="mt-0.5 shrink-0" aria-hidden />
        <span>
          Compra aprobada a <strong>{c.compra.oferta.proveedor}</strong> por{' '}
          <strong>{pesos(c.compra.oferta.total)}</strong>. {c.compra.aprobadaPor}, {cuando(c.compra.fecha)}
        </span>
      </p>
      {c.impedimento ? <p className="text-acento-texto">Después de aprobar hubo cambios. {c.impedimento}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Link
          to={`/obras/${obra}/orden/${c.id}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-marca px-4 font-semibold text-white hover:bg-marca-claro"
        >
          <FileText size={16} aria-hidden />
          Ver orden
        </Link>
        <Boton estilo="borde" onClick={() => setAnulando(true)}>
          Anular
        </Boton>
      </div>
      {anulando ? (
        <Ventana titulo="Anular compra" cerrar={() => setAnulando(false)}>
          <div className="space-y-4">
            <p>Si ya le enviaste la orden al proveedor, avísale tú.</p>
            <Aviso error={anular.error} />
            <Boton className="w-full" cargando={anular.isPending} onClick={() => anular.mutate()}>
              Anular compra
            </Boton>
          </div>
        </Ventana>
      ) : null}
    </div>
  );
}

function Cuadro({ c, elegir }: { c: Comparacion; elegir: ((o: Oferta) => void) | null }) {
  const nombreDe = new Map(c.ofertas.map((o) => [o.id, o.proveedor]));
  return (
    <div className="space-y-4">
      {c.ahorro ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Entre la oferta completa más barata y la más cara hay <strong>{pesos(c.ahorro)}</strong> de diferencia.
        </p>
      ) : null}
      {c.ofertas.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {c.ofertas.map((o) => (
            <li key={o.id} className="space-y-1 rounded-lg border border-borde p-3 text-sm">
              <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                {o.proveedor} {o.practica ? <Practica /> : null}
                {o.id === c.masBarata ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800">Más barata</span>
                ) : null}
                {o.id === c.masRapida ? (
                  <span className="rounded bg-acento-fondo px-1.5 py-0.5 text-xs text-acento-texto">Más rápida</span>
                ) : null}
              </p>
              <p className="text-lg font-bold">{pesos(o.total)}</p>
              <p className="text-xs text-tenue">
                Neto {pesos(o.neto)} + IVA {pesos(o.iva)}
              </p>
              <p>
                {o.dias === null
                  ? 'Plazo sin informar'
                  : `Entrega estimada: ${o.dias === 1 ? '1 día' : `${o.dias} días`}`}
              </p>
              {o.anticipo ? <p>Anticipo de {numero(o.anticipo)} %</p> : null}
              {o.condiciones ? <p className="break-words">{o.condiciones}</p> : null}
              {o.faltan.length ? <p className="text-acento-texto">No tiene: {o.faltan.join(', ')}</p> : null}
              {!o.vigente ? (
                <p className="text-red-700">Oferta vencida</p>
              ) : o.validaHasta ? (
                <p className="text-xs text-tenue">Válida hasta el {dia(o.validaHasta)}</p>
              ) : null}
              {elegir && o.vigente ? (
                <Boton className="mt-2 w-full" onClick={() => elegir(o)} aria-label={`Elegir ${o.proveedor}`}>
                  Elegir
                </Boton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {c.ofertas.length ? (
        <details className="text-sm">
          <summary className="min-h-11 py-2 font-semibold">Precio neto por material</summary>
          <ul className="divide-y divide-borde">
            {c.items.map((i, n) => (
              <li key={n} className="py-2">
                <p className="font-semibold break-words">
                  {i.nombre} ({numero(i.cantidad)} {i.unidad})
                </p>
                {i.precios.map((p) => (
                  <p key={p.oferta} className="flex justify-between gap-3">
                    <span className="min-w-0 break-words">
                      {nombreDe.get(p.oferta)}
                      {p.alternativa ? <span className="text-tenue"> ofrece: {p.alternativa}</span> : null}
                    </span>
                    <span className="shrink-0">{p.precio === null ? 'No tiene' : pesos(p.precio)}</span>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {c.pendientes.length ? (
        <ul className="text-sm text-tenue">
          {c.pendientes.map((p, n) => (
            <li key={n}>
              {p.proveedor}: sin respuesta, plazo hasta {cuando(p.vence)}
            </li>
          ))}
        </ul>
      ) : null}
      {!c.ofertas.length && !c.pendientes.length ? (
        <p className="text-sm text-tenue">Ningún proveedor cotizó.</p>
      ) : null}
    </div>
  );
}

function Solicitud({ obra, c, abierta }: { obra: string; c: SolicitudVista; abierta: boolean }) {
  const [elegida, setElegida] = useState<Oferta | null>(null);
  const [vista, setVista] = useState(abierta);
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['comparacion', c.id],
    queryFn: () => api.comparar(c.id),
    enabled: vista && c.estado === 'enviada',
    refetchInterval: (q) => (q.state.data?.pendientes.length ? 30_000 : false),
  });
  return (
    <details open={vista} onToggle={(e) => setVista(e.currentTarget.open)} className={TARJETA}>
      <summary className="min-h-14 px-4 py-3">
        <span className="font-semibold">{c.proveedores.map((p) => p.nombre).join(', ')}</span>
        <span className="block text-xs text-tenue">
          {c.items.length === 1 ? '1 material' : `${c.items.length} materiales`}, por {c.creadaPor} el{' '}
          {cuando(c.creada)}
        </span>
      </summary>
      <div className="space-y-3 border-t border-borde p-4">
        {c.estado === 'error' ? <Aviso error={c.error} /> : null}
        {c.estado === 'enviando' ? <p className="text-sm text-tenue">Enviando a ASWO…</p> : null}
        {c.estado === 'enviada' ? (
          <>
            <CompraAprobada obra={obra} c={c} />
            {!c.compra && c.impedimento && data?.ofertas.length ? (
              <p className="rounded-lg bg-acento-fondo p-3 text-sm">
                <strong>Todavía no se puede comprar.</strong> {c.impedimento}
              </p>
            ) : null}
            <Aviso error={error} />
            {data ? <Cuadro c={data} elegir={c.compra || c.impedimento ? null : setElegida} /> : error ? null : <Cargando texto="Consultando respuestas…" />}
            <Boton estilo="borde" cargando={isFetching} onClick={() => void refetch()}>
              Actualizar
            </Boton>
            {elegida ? <Aprobacion obra={obra} c={c} oferta={elegida} cerrar={() => setElegida(null)} /> : null}
          </>
        ) : null}
      </div>
    </details>
  );
}

export function PaginaCotizar() {
  const { id = '' } = useParams();
  const { data: obra } = useObra(id);
  const { data, error, isPending } = useQuery({
    queryKey: ['cotizaciones', id],
    queryFn: () => api.cotizaciones(id),
  });
  const proveedores = useQuery({ queryKey: ['proveedores'], queryFn: api.proveedores, staleTime: 60_000 });
  /** Cambia en cada envío logrado para partir con un formulario limpio. */
  const [enviadas, setEnviadas] = useState(0);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      <div className="flex items-center gap-2">
        <Link
          to={`/obras/${id}`}
          aria-label="Volver a la obra"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white"
        >
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Cotizar</h1>
          <p className="truncate text-sm text-tenue">{obra?.nombre}</p>
        </div>
      </div>

      {data?.cotizaciones.length ? (
        <section className="space-y-3">
          <h2 className="font-bold">Solicitudes</h2>
          {data.cotizaciones.map((c, i) => (
            <Solicitud key={c.id} obra={id} c={c} abierta={i === 0} />
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-bold">Nueva solicitud</h2>
        <Aviso error={error ?? proveedores.error} />
        {isPending || proveedores.isPending ? <Cargando /> : null}
        {data && !data.partidas.length ? (
          <p className={`${TARJETA} p-6 text-center text-sm text-tenue`}>La obra todavía no tiene partidas.</p>
        ) : null}
        {data?.partidas.length && proveedores.data ? (
          <Formulario
            // Si cambia lo aprobado, las partidas elegidas dejan de valer.
            key={`${enviadas} ${data.partidas.map((p) => (p.impedimento ? '' : p.huella)).join()}`}
            obra={id}
            partidas={data.partidas}
            proveedores={proveedores.data}
            enviada={() => setEnviadas((n) => n + 1)}
          />
        ) : data?.partidas.length && proveedores.error ? (
          // Sin conexión con ASWO igual se ve qué falta para cotizar.
          <div className={`${TARJETA} space-y-2 p-4`}>
            <Partidas partidas={data.partidas} />
          </div>
        ) : null}
      </section>
    </main>
  );
}
