import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, FileText, MessageCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Comparacion, Oferta, VistaCotizaciones } from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, numero, pesos } from '../../ui/formato';
import { Aviso, Boton, Cargando, Practica, TARJETA, Ventana } from '../../ui/piezas';
import { useUsuario } from '../cuentas/sesion';

type SolicitudVista = VistaCotizaciones['cotizaciones'][number];

/** null = cotizaciones directas, sin obra. */
export const claveCotizaciones = (obra: string | null) => ['cotizaciones', obra];

const cuando = (f: string) => new Date(f).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });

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

function Aprobacion({ obra, c, oferta, cerrar }: { obra: string | null; c: SolicitudVista; oferta: Oferta; cerrar: () => void }) {
  const cache = useQueryClient();
  const comprar = useMutation({
    mutationFn: () => api.comprar(c.id, { oferta: oferta.id, total: oferta.total }),
    onSuccess: async () => {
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
        </p>
        <Aviso error={comprar.error} />
        <Boton className="w-full" cargando={comprar.isPending} onClick={() => comprar.mutate()}>
          Aprobar compra
        </Boton>
      </div>
    </Ventana>
  );
}

/** Qué pasó con la orden en ASWO. */
function Seguimiento({ obra, c, visible }: { obra: string | null; c: SolicitudVista; visible: boolean }) {
  const cache = useQueryClient();
  const enviada = Boolean(c.compra?.enviada);
  const { data, error } = useQuery({
    queryKey: ['estado-orden', c.compra?.id],
    queryFn: () => api.estadoOrden(c.id),
    enabled: visible && enviada,
    refetchInterval: 60_000,
  });
  const reenviar = useMutation({
    mutationFn: () => api.reenviarOrden(c.id),
    onSuccess: () => cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
  });
  if (!enviada) {
    return (
      <div className="space-y-2 rounded-lg bg-acento-fondo p-3">
        <p>No sabemos si ASWO recibió la orden. Reenviarla no la duplica.</p>
        <Aviso error={reenviar.error} />
        <Boton estilo="borde" cargando={reenviar.isPending} onClick={() => reenviar.mutate()}>
          Reenviar orden
        </Boton>
      </div>
    );
  }
  if (!data) return <Aviso error={error} />;
  if (data.factura) return <p>El proveedor aceptó la orden y subió la factura {data.factura}.</p>;
  if (data.estado === 'aceptada') return <p>El proveedor aceptó la orden. Falta su factura.</p>;
  if (data.estado === 'rechazada') {
    return (
      <p className="break-words text-red-700">
        El proveedor rechazó la orden. Anúlala para elegir otra oferta.
        {data.motivo ? <span className="block">Motivo: {data.motivo}</span> : null}
      </p>
    );
  }
  if (data.estado === 'sin_orden') return <p className="text-acento-texto">Esta orden ya no está vigente en ASWO.</p>;
  return <p>Orden enviada. Falta que el proveedor la acepte.</p>;
}

function CompraAprobada({ obra, c, visible }: { obra: string | null; c: SolicitudVista; visible: boolean }) {
  const cache = useQueryClient();
  const [anulando, setAnulando] = useState(false);
  const anular = useMutation({
    mutationFn: () => api.anularCompra(c.id),
    onSuccess: () => cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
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
      <Seguimiento obra={obra} c={c} visible={visible} />
      {c.impedimento ? <p className="text-acento-texto">Después de aprobar hubo cambios. {c.impedimento}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Link
          to={obra ? `/obras/${obra}/orden/${c.id}` : `/cotizaciones/${c.id}/orden`}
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
            <p>ASWO le avisa al proveedor que la orden quedó sin efecto. Después puedes elegir otra oferta.</p>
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

export function Solicitud({ obra, c, abierta }: { obra: string | null; c: SolicitudVista; abierta: boolean }) {
  const empresa = useUsuario().empresa.nombre;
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
        <span className="font-semibold break-words">{obra ? c.proveedores.map((p) => p.nombre).join(', ') : c.nombre}</span>
        {obra ? null : (
          <span className="block text-sm break-words">{c.proveedores.map((p) => p.nombre).join(', ')}</span>
        )}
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
            <CompraAprobada obra={obra} c={c} visible={vista} />
            {!c.compra && c.impedimento && data?.ofertas.length ? (
              <p className="rounded-lg bg-acento-fondo p-3 text-sm">
                <strong>Todavía no se puede comprar.</strong> {c.impedimento}
              </p>
            ) : null}
            <Aviso error={error} />
            {data ? <Cuadro c={data} elegir={c.compra || c.impedimento ? null : setElegida} /> : error ? null : <Cargando texto="Consultando respuestas…" />}
            <Enlaces c={c} empresa={empresa} />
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
