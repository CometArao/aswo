import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Clock, LoaderCircle, MessageCircle, RefreshCw, Sparkles, Truck, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { TIPOS_PEDIDO, type Comparacion, type Oferta } from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, numero, pesos } from '../../ui/formato';
import { Aviso, Boton, Cargando, CASILLA, Practica, TARJETA, Ventana } from '../../ui/piezas';
import { useUsuario } from '../cuentas/sesion';
import { claveCotizaciones, useComparacion, type SolicitudVista } from '../obras/flujo';
import { TarjetaCompra } from './compra';
import { activarAvisos } from '../../lib/avisos';

export const cuando = (f: string) => new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });

/** 9 1234 5678 → 56912345678. null si no es un número chileno. */
const paraWhatsApp = (telefono: string | null | undefined) => {
  const n = telefono?.replace(/\D/g, '').replace(/^(00)?56/, '') ?? '';
  return /^9\d{8}$/.test(n) ? `56${n}` : null;
};

/** Los proveedores nuevos no conocen ASWO: un aviso propio ayuda a que respondan. Sale del WhatsApp de la persona. */
function Enlaces({ c, empresa }: { c: SolicitudVista; empresa: string }) {
  const nuevos = c.compra ? [] : c.proveedores.filter((p) => p.enlace);
  if (!nuevos.length) return null;
  return (
    <div className="space-y-2 rounded-lg border border-borde p-3 text-sm">
      <p className="font-semibold">Proveedores nuevos</p>
      <p className="text-tenue">ASWO ya les escribió por correo. Si quieres, avísales también tú.</p>
      <ul className="space-y-2">
        {nuevos.map((p) => {
          const texto = `Hola ${p.nombre}. Somos ${empresa} y te pedimos una cotización para ${c.nombre}. Puedes responderla aquí: ${p.enlace}`;
          const numeroWa = paraWhatsApp(p.telefono);
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words">{p.nombre}</span>
              <a
                // Sin celular conocido, WhatsApp pregunta a quién enviarlo.
                href={`https://wa.me/${numeroWa ?? ''}?text=${encodeURIComponent(texto)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borde px-3 font-semibold hover:bg-suave"
              >
                <MessageCircle size={16} aria-hidden />
                {numeroWa ? 'Avisar por WhatsApp' : 'Compartir por WhatsApp'}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "lun 21 dic, 13:00": más corto que una fecha completa. */
const plazo = (f: string) =>
  new Date(f).toLocaleString('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** ASWO o internet no responden, pero hay algo que mostrar: se dice de cuándo es. */
export const SinActualizar = ({ desde }: { desde: number }) => (
  <p role="status" className="rounded-lg bg-acento-fondo p-3 text-sm">
    No pude actualizar. Esto es lo último que supe, del {cuando(new Date(desde).toISOString())}. Sigo intentando.
  </p>
);

const sinDemo = (nombre: string) => nombre.replace(/\s*\(Demo\)$/, '');

const iniciales = (nombre: string) =>
  sinDemo(nombre)
    .split(/\s+/)
    .filter((p) => !/^(de|del|la|las|los|el|y|demo|ferreter[ií]a|materiales)$/i.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || sinDemo(nombre)[0]!.toUpperCase();

/** Una fila por proveedor, como en la PWA: quién falta se ve de un vistazo, sin repetir el plazo. */
function Espera({ pendientes, noCotizan }: { pendientes: Comparacion['pendientes']; noCotizan: string[] }) {
  if (!pendientes.length && !noCotizan.length) return null;
  const mismoPlazo = new Set(pendientes.map((p) => p.vence)).size < 2;
  return (
    <ul className="divide-y divide-borde">
      {pendientes.map((p, n) => (
        <li key={n} className="flex items-center gap-3 py-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-suave text-xs font-bold text-marca">
            {iniciales(p.proveedor)}
            <LoaderCircle
              size={44}
              strokeWidth={1.25}
              className="absolute -inset-0.5 animate-spin text-acento motion-reduce:animate-none"
              aria-hidden
            />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold break-words">{sinDemo(p.proveedor)}</p>
            <p className="text-xs text-tenue">
              {p.vista ? 'Ya abrió tu solicitud' : 'Aún no la abre'}
              {mismoPlazo ? '' : ` · hasta el ${plazo(p.vence)}`}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-acento-fondo px-2.5 py-1 text-[11px] font-semibold text-acento-texto">
            {p.vista ? 'Preparando precio' : 'Esperando'}
          </span>
        </li>
      ))}
      {noCotizan.map((nombre) => (
        <li key={nombre} className="flex items-center gap-3 py-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-suave text-xs font-bold text-tenue">
            {iniciales(nombre)}
          </span>
          <p className="min-w-0 flex-1 text-sm break-words text-tenue">{sinDemo(nombre)}</p>
          <span className="shrink-0 rounded-full bg-suave px-2.5 py-1 text-[11px] font-semibold text-tenue">No cotizó</span>
        </li>
      ))}
    </ul>
  );
}

/** Cuántos respondieron y hasta cuándo se espera. */
function Avance({ c, total }: { c: Comparacion; total: number }) {
  const respondieron = Math.max(0, total - c.pendientes.length);
  const ultimo = c.pendientes.map((p) => p.vence).sort().at(-1);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p className="font-semibold" aria-live="polite">
          {respondieron} de {total} {total === 1 ? 'respondió' : 'respondieron'}
        </p>
        {ultimo ? (
          <p className="flex items-center gap-1.5 text-xs text-tenue">
            <Clock size={14} className="text-acento-texto" aria-hidden /> Plazo hasta el {plazo(ultimo)}
          </p>
        ) : null}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-suave" aria-hidden>
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
          style={{ width: `${(respondieron / Math.max(1, total)) * 100}%` }}
        />
      </div>
    </div>
  );
}

function Aprobacion({ obra, c, oferta, cerrar }: { obra: string | null; c: SolicitudVista; oferta: Oferta; cerrar: () => void }) {
  const cache = useQueryClient();
  const [revisada, setRevisada] = useState(false);
  const comprar = useMutation({
    mutationFn: () => api.comprar(c.id, { oferta: oferta.id, total: oferta.total, revisada }),
    onSuccess: async () => {
      void cache.invalidateQueries({ queryKey: ['obra', obra] });
      await cache.invalidateQueries({ queryKey: claveCotizaciones(obra) });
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
          Queda registrada a tu nombre. ASWO le envía la orden de compra al proveedor para que la acepte.
          {oferta.faltan.length
            ? ' Los demás pedidos siguen abiertos para completar lo que falta.'
            : ' Como tiene todos los materiales, cancelo los demás pedidos de este envío y les aviso.'}
        </p>
        {oferta.sospecha ? (
          <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
            <p>
              <strong>El precio puede ser un error.</strong> {oferta.proveedor} {oferta.sospecha}.
            </p>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
              <input type="checkbox" className={CASILLA} checked={revisada} onChange={(e) => setRevisada(e.target.checked)} />
              Ya confirmé el precio con el proveedor
            </label>
          </div>
        ) : null}
        <Aviso error={comprar.error} />
        <Boton
          className="w-full"
          disabled={Boolean(oferta.sospecha) && !revisada}
          cargando={comprar.isPending}
          onClick={() => {
            // Con el mismo toque se piden los avisos: así llega al tiro cuando acepte y suba la factura.
            void activarAvisos();
            comprar.mutate();
          }}
        >
          Aprobar compra
        </Boton>
      </div>
    </Ventana>
  );
}

function Cuadro({ c, elegir }: { c: Comparacion; elegir: ((o: Oferta) => void) | null }) {
  const nombreDe = new Map(c.ofertas.map((o) => [o.id, o.proveedor]));
  const r = c.recomendacion;
  return (
    <div className="space-y-4">
      {r ? (
        <div className="space-y-2 rounded-lg border border-acento bg-acento-fondo p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <Sparkles size={16} className="shrink-0" aria-hidden />
            <span className="min-w-0 break-words">El agente recomienda {nombreDe.get(r.oferta)}</span>
          </p>
          <p>{r.motivos.join(' ')}</p>
          {r.avisos.length ? (
            <ul className="list-disc space-y-1 pl-5">
              {r.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {c.ahorro ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Entre la oferta completa más barata y la más cara hay <strong>{pesos(c.ahorro)}</strong> de diferencia.
        </p>
      ) : null}
      {c.ofertas.length ? (
        <ul className="grid gap-3 @lg:grid-cols-2">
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
              {o.sospecha ? (
                <p className="rounded-lg bg-red-50 p-2 break-words text-red-800">
                  <strong>Puede ser un error:</strong> {o.sospecha}. Confírmalo antes de aprobar.
                </p>
              ) : null}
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
      {!c.ofertas.length && !c.pendientes.length ? (
        <p className="text-sm text-tenue">Ningún proveedor cotizó.</p>
      ) : null}
    </div>
  );
}

function Cancelar({ obra, c, cerrar }: { obra: string | null; c: SolicitudVista; cerrar: () => void }) {
  const cache = useQueryClient();
  const cancelar = useMutation({
    mutationFn: () => api.cancelarSolicitud(c.id),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
        cache.invalidateQueries({ queryKey: ['obra', obra] }),
        cache.invalidateQueries({ queryKey: ['obras'] }),
      ]);
      cerrar();
    },
  });
  return (
    <Ventana titulo="Cancelar pedido" cerrar={cerrar}>
      <div className="space-y-4 text-sm">
        <p>
          ASWO le avisa a {c.proveedores.length === 1 ? 'la ferretería' : `las ${c.proveedores.length} ferreterías`} que
          ya no responda{c.proveedores.length === 1 ? '' : 'n'}
          {c.compra ? ' y la orden de compra queda sin efecto' : ''}. No se puede deshacer, pero tus materiales siguen en
          la obra para pedirlos de nuevo.
        </p>
        <Aviso error={cancelar.error} />
        <Boton className="w-full" cargando={cancelar.isPending} onClick={() => cancelar.mutate()}>
          Cancelar pedido
        </Boton>
      </div>
    </Ventana>
  );
}

export function Solicitud({ obra, c, abierta }: { obra: string | null; c: SolicitudVista; abierta: boolean }) {
  const empresa = useUsuario().empresa.nombre;
  const [elegida, setElegida] = useState<Oferta | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [vista, setVista] = useState(abierta);
  const cancelable = !c.compra?.pagos.length && !c.compra?.recibida;
  const { data, error, isFetching, refetch, dataUpdatedAt } = useComparacion(c, vista);
  const Icono = c.tipo === 'rapido' ? Zap : Truck;
  const conocidos = new Set(data ? [...data.ofertas, ...data.pendientes].map((x) => x.proveedor) : []);
  const noCotizan = data && !c.compra ? c.proveedores.map((p) => p.nombre).filter((n) => !conocidos.has(n)) : [];
  return (
    <details open={vista} onToggle={(e) => setVista(e.currentTarget.open)} className={`${TARJETA} group`}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 p-4 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${c.tipo === 'rapido' ? 'bg-marca/[0.06] text-marca' : 'bg-acento-fondo text-acento-texto'}`}
        >
          <Icono size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-bold break-words text-marca">{obra && c.tipo ? TIPOS_PEDIDO[c.tipo] : c.nombre}</span>
          {c.estado === 'cancelada' ? <span className="block text-sm font-semibold text-red-700">Cancelado</span> : null}
          <span className="block text-xs text-tenue">
            {c.items.length === 1 ? '1 material' : `${c.items.length} materiales`} a{' '}
            {c.proveedores.length === 1 ? c.proveedores[0]!.nombre : `${c.proveedores.length} proveedores`}, por {c.creadaPor} el{' '}
            {cuando(c.creada)}
            {!obra && c.tipo ? ` · ${TIPOS_PEDIDO[c.tipo]}` : ''}
          </span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-tenue transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-4 border-t border-borde p-4 sm:p-5">
        {c.estado === 'error' ? <Aviso error={c.error} /> : null}
        {c.estado === 'enviando' ? <p className="text-sm text-tenue">Enviando a ASWO…</p> : null}
        {c.cancelada ? (
          <p className="text-sm text-tenue">
            Lo canceló {c.cancelada.por} el {cuando(c.cancelada.fecha)}. Los proveedores ya no pueden responder.
          </p>
        ) : null}
        {c.estado === 'enviada' ? (
          <>
            {c.compra && obra ? (
              <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                Compraste a <strong>{c.compra.oferta.proveedor}</strong> por {pesos(c.compra.oferta.total)}.{' '}
                <Link to="?ver=compra" className="font-semibold underline underline-offset-2">
                  Ver la compra
                </Link>
              </p>
            ) : null}
            {c.compra && !obra ? <TarjetaCompra obra={obra} c={c} /> : null}
            {!c.compra && c.impedimento ? (
              <p className="rounded-lg bg-acento-fondo p-3 text-sm">
                <strong>Todavía no se puede comprar.</strong> {c.impedimento}
              </p>
            ) : null}
            {error && data ? <SinActualizar desde={dataUpdatedAt} /> : <Aviso error={error} />}
            {data ? (
              <>
                {c.compra ? null : <Avance c={data} total={c.proveedores.length} />}
                <Cuadro
                  // Ya se compró: no se recomienda ni se espera a nadie más.
                  c={c.compra ? { ...data, recomendacion: null, ahorro: null } : data}
                  elegir={c.compra || c.impedimento ? null : setElegida}
                />
                {c.compra ? null : <Espera pendientes={data.pendientes} noCotizan={noCotizan} />}
              </>
            ) : error ? null : (
              <Cargando texto="Consultando respuestas…" />
            )}
            <Enlaces c={c} empresa={empresa} />
            <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-4">
              <p className="mr-auto text-xs text-tenue">
                {!c.compra && data?.pendientes.length ? 'Reviso las respuestas cada 30 segundos.' : null}
              </p>
              {c.compra ? null : (
                <Boton estilo="borde" disabled={isFetching} onClick={() => void refetch()}>
                  <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} aria-hidden />
                  Actualizar
                </Boton>
              )}
              {cancelable ? (
                <Boton estilo="borde" onClick={() => setCancelando(true)}>
                  Cancelar pedido
                </Boton>
              ) : null}
            </div>
            {cancelando ? <Cancelar obra={obra} c={c} cerrar={() => setCancelando(false)} /> : null}
            {elegida ? <Aprobacion obra={obra} c={c} oferta={elegida} cerrar={() => setElegida(null)} /> : null}
          </>
        ) : null}
      </div>
    </details>
  );
}
