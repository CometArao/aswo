import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, ExternalLink, FileText, Upload } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { faltaParaRecibir, MAX_INTENTOS_RETIRO, numeroOrden, type EstadoOrden } from '@aswo/contracts';
import { api } from '../../lib/api';
import { activarAvisos, avisosPosibles } from '../../lib/avisos';
import { dia, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, CASILLA, TARJETA, Ventana } from '../../ui/piezas';
import { claveCotizaciones, useOrden, type SolicitudVista } from '../obras/flujo';
import { cuando, SinActualizar } from './solicitud';

const NOMBRE_PAGO = { anticipo: 'Anticipo', saldo: 'Saldo', total: 'Total' } as const;

function Etapa({ titulo, hecha, children }: { titulo: string; hecha: boolean; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
          hecha ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-borde bg-white'
        }`}
      >
        {hecha ? <Check size={14} aria-label="Listo" /> : null}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <h4 className="font-semibold">{titulo}</h4>
        {children}
      </div>
    </li>
  );
}

/** La persona paga desde su banco. Aquí solo queda el registro y el comprobante. */
function Pagar({ c, orden, listo }: { c: SolicitudVista; orden: EstadoOrden; listo: () => Promise<unknown> }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [llamo, setLlamo] = useState(false);
  const { tipo, monto } = orden.porPagar!;
  const pagar = useMutation({ mutationFn: () => api.pagar(c.id, monto, archivo), onSettled: listo });
  const enLinea = useMutation({
    mutationFn: () => api.pagarEnLinea(c.id, monto),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: listo,
  });
  const credito = c.pago === 'credito';
  return (
    <form
      className="space-y-3 rounded-lg bg-acento-fondo p-3"
      onSubmit={(e) => {
        e.preventDefault();
        pagar.mutate();
      }}
    >
      <p>
        {NOMBRE_PAGO[tipo]} por pagar: <strong className="text-base">{pesos(monto)}</strong>
      </p>
      {credito ? (
        <p>Es una compra a crédito: confírmala ahora y paga en el plazo que acordaste con el proveedor.</p>
      ) : (
        <>
          {orden.enLinea ? (
            <div className="space-y-2 rounded-lg border border-borde bg-white p-3">
              <p>
                {orden.enLinea === 'abierto'
                  ? 'Tienes un pago abierto en Fintoc. Al terminarlo, queda registrado aquí solo.'
                  : 'Paga con Fintoc y el comprobante le llega solo al proveedor.'}{' '}
                <strong>Modo de prueba: no se mueve dinero.</strong>
              </p>
              <Aviso error={enLinea.error} />
              <Boton
                type="button"
                cargando={enLinea.isPending || enLinea.isSuccess}
                onClick={() => enLinea.mutate()}
                className="w-full sm:w-auto"
              >
                <ExternalLink size={16} aria-hidden />
                {orden.enLinea === 'abierto' ? 'Seguir en Fintoc' : 'Pagar con Fintoc (prueba)'}
              </Boton>
            </div>
          ) : null}
          {orden.enLinea ? <p className="font-semibold">O paga por transferencia:</p> : null}
          {orden.alertaCuenta ? (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              <p className="break-words">
                <strong>Revisa la cuenta antes de transferir.</strong> {orden.alertaCuenta} Llama a{' '}
                {c.compra!.oferta.proveedor} a un número que ya conozcas, no al que venga en un correo.
              </p>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                <input type="checkbox" className={CASILLA} checked={llamo} onChange={(e) => setLlamo(e.target.checked)} />
                Ya lo confirmé por teléfono
              </label>
            </div>
          ) : null}
          {orden.banco.length ? (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 min-[400px]:grid-cols-[auto_1fr]">
              {orden.banco.map((b) => (
                <div key={b.nombre} className="contents">
                  <dt className="text-tenue">{b.nombre}</dt>
                  <dd className="min-w-0 font-semibold break-words select-all">{b.valor}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>El proveedor todavía no informa su cuenta. Pídesela antes de pagar.</p>
          )}
          <p>Transfiere desde tu banco y adjunta el comprobante. Esta aplicación no mueve dinero.</p>
          <label className="relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-borde bg-white px-3 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-acento">
            <Upload size={16} className="shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{archivo?.name ?? 'Elegir comprobante'}</span>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              required
              className="sr-only"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            />
          </label>
        </>
      )}
      <Aviso error={pagar.error} />
      <Boton
        type="submit"
        cargando={pagar.isPending}
        disabled={!credito && Boolean(orden.alertaCuenta) && !llamo}
        className="w-full sm:w-auto"
      >
        {credito ? 'Confirmar la compra a crédito' : 'Registrar el pago'}
      </Boton>
    </form>
  );
}

/** A crédito no hay nada que pagar aquí: con la factura, ASWO la da por autorizada. */
export const aCredito = (c: Pick<SolicitudVista, 'pago'>, orden: EstadoOrden | undefined) =>
  c.pago === 'credito' && Boolean(orden?.factura) && !orden?.porPagar;

function Recibir({ c, listo }: { c: SolicitudVista; listo: () => Promise<unknown> }) {
  const recibir = useMutation({ mutationFn: (nota: string | null) => api.recibir(c.id, nota), onSuccess: listo });
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        recibir.mutate(String(new FormData(e.currentTarget).get('nota')).trim() || null);
      }}
    >
      <input
        name="nota"
        maxLength={500}
        aria-label="Nota de la recepción"
        placeholder={c.direccion ? '¿Llegó todo bien? (opcional)' : '¿Estaba todo bien? (opcional)'}
        className={`${CAJA} h-11`}
      />
      <Aviso error={recibir.error} />
      <Boton type="submit" estilo="marca" cargando={recibir.isPending} className="w-full sm:w-auto">
        {c.direccion ? 'Confirmar que llegó' : 'Confirmar que lo retiré'}
      </Boton>
    </form>
  );
}

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });

/** La persona elige el día y muestra el código. La ferretería lo ingresa en su enlace y la compra se cierra sola. */
function Retirar({ c, listo }: { c: SolicitudVista; listo: () => Promise<unknown> }) {
  const retiro = c.compra!.retiro;
  const bloqueado = Boolean(retiro && retiro.intentos >= MAX_INTENTOS_RETIRO);
  const [cambiando, setCambiando] = useState(false);
  const programar = useMutation({
    mutationFn: (fecha: string) => api.programarRetiro(c.id, fecha),
    onSuccess: async () => {
      await listo();
      setCambiando(false);
    },
  });
  // La ferretería valida desde su página: aquí se pregunta seguido para mostrarlo al tiro.
  const cache = useQueryClient();
  const espera = Boolean(retiro);
  useEffect(() => {
    if (!espera) return;
    const reloj = setInterval(() => void cache.invalidateQueries({ queryKey: ['cotizaciones'] }), 10_000);
    return () => clearInterval(reloj);
  }, [cache, espera]);
  return (
    <div className="space-y-3">
      {retiro && !bloqueado && !cambiando ? (
        <div className="space-y-2 rounded-lg bg-acento-fondo p-4">
          <p>
            Retiras el <strong>{dia(retiro.fecha)}</strong> en {c.compra!.oferta.proveedor}. Muestra este código cuando te
            entreguen los materiales:
          </p>
          <p className="text-3xl font-bold tracking-[0.25em] tabular-nums select-all">{retiro.codigo}</p>
          <p className="text-tenue">La ferretería lo ingresa en su enlace y la compra se cierra sola. No lo entregues antes.</p>
          <Boton estilo="borde" onClick={() => setCambiando(true)}>
            Cambiar el día
          </Boton>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            programar.mutate(String(new FormData(e.currentTarget).get('fecha')));
          }}
        >
          {bloqueado ? (
            <p className="text-acento-texto">La ferretería probó demasiados códigos equivocados. Genera uno nuevo.</p>
          ) : null}
          <Campo
            etiqueta="¿Qué día lo retiras?"
            name="fecha"
            type="date"
            required
            min={hoy()}
            defaultValue={retiro && retiro.fecha >= hoy() ? retiro.fecha : hoy()}
          />
          <Aviso error={programar.error} />
          <Boton type="submit" estilo="marca" cargando={programar.isPending} className="w-full sm:w-auto">
            {retiro && !bloqueado ? 'Guardar el día' : 'Obtener código de retiro'}
          </Boton>
        </form>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2.5 text-tenue">¿Ya lo retiraste y la ferretería no ingresó el código?</summary>
        <Recibir c={c} listo={listo} />
      </details>
    </div>
  );
}

/** Desde la orden de compra hasta que el pedido llega. */
export function TarjetaCompra({ obra, c }: { obra: string | null; c: SolicitudVista }) {
  const cache = useQueryClient();
  const { compra } = c;
  const { data: orden, error, dataUpdatedAt } = useOrden(c);
  const [anulando, setAnulando] = useState(false);
  const [permiso, setPermiso] = useState(() => (avisosPosibles() ? Notification.permission : 'denied'));
  const actualizar = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: claveCotizaciones(obra) }),
      cache.invalidateQueries({ queryKey: ['estado-orden', compra?.id] }),
      cache.invalidateQueries({ queryKey: ['obra', obra] }),
      cache.invalidateQueries({ queryKey: ['obras'] }),
    ]);
  const reenviar = useMutation({ mutationFn: () => api.reenviarOrden(c.id), onSuccess: actualizar });
  const anular = useMutation({ mutationFn: () => api.anularCompra(c.id), onSuccess: actualizar });
  if (!compra) return null;

  const { oferta, recibida } = compra;
  // El pago en línea se confirma al consultar la orden: ahí viene antes que en la lista.
  const pagos = orden?.pagos ?? compra.pagos;
  const pagada = !orden?.porPagar && (pagos.some((p) => p.tipo !== 'anticipo') || (orden?.pagado ?? 0) >= oferta.total);
  const aceptada = orden?.estado === 'aceptada' || Boolean(orden?.factura);
  const porRecibir = orden ? faltaParaRecibir(c.pago, orden, pagos) : null;
  return (
    <section className={`${TARJETA} space-y-4 p-4 text-sm`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold break-words">{oferta.proveedor}</h3>
          <p>
            <strong className="text-lg">{pesos(oferta.total)}</strong> <span className="text-tenue">IVA incluido</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to={obra ? `/obras/${obra}/orden/${c.id}` : `/cotizaciones/${c.id}/orden`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-marca px-4 font-semibold text-white hover:bg-marca-claro"
          >
            <FileText size={16} aria-hidden />
            Ver orden
          </Link>
          {orden?.factura || pagos.length || recibida ? null : (
            <Boton estilo="borde" onClick={() => setAnulando(true)}>
              Anular
            </Boton>
          )}
        </div>
      </div>
      {permiso === 'default' && !compra.recibida ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-acento-fondo p-3">
          <p className="min-w-0 flex-1">Te aviso en este equipo apenas el proveedor acepte la orden o suba la factura.</p>
          <Boton estilo="borde" onClick={() => void activarAvisos().then(() => setPermiso(Notification.permission))}>
            <Bell size={16} aria-hidden /> Activar avisos
          </Boton>
        </div>
      ) : null}
      {c.impedimento ? <p className="text-acento-texto">Después de aprobar hubo cambios. {c.impedimento}</p> : null}
      {error && orden ? <SinActualizar desde={dataUpdatedAt} /> : <Aviso error={error} />}
      {compra.respaldo && !recibida ? (
        <p className="rounded-lg bg-suave p-3 break-words">
          <strong>Plan B:</strong> {compra.respaldo.proveedor} por {pesos(compra.respaldo.total)}.{' '}
          {orden?.factura
            ? 'Ya hay factura: si algo falla, habla primero con tu proveedor.'
            : compra.respaldo.disponible
              ? 'Si este proveedor falla, anula la compra y elige esa oferta.'
              : 'Si este proveedor falla, anula la compra y pídele de nuevo.'}
        </p>
      ) : null}

      <ol className="space-y-5">
        <Etapa titulo={`Orden de compra N.º ${numeroOrden(compra.id)}`} hecha={Boolean(compra.enviada)}>
          <p className="text-tenue">
            Aprobada por {compra.aprobadaPor}, {cuando(compra.fecha)}
          </p>
          {compra.enviada ? null : (
            <div className="space-y-2 rounded-lg bg-acento-fondo p-3">
              <p>No sabemos si ASWO recibió la orden. Reenviarla no la duplica.</p>
              <Aviso error={reenviar.error} />
              <Boton estilo="borde" cargando={reenviar.isPending} onClick={() => reenviar.mutate()}>
                Reenviar orden
              </Boton>
            </div>
          )}
        </Etapa>
        <Etapa titulo="El proveedor acepta la orden" hecha={aceptada}>
          {orden?.estado === 'rechazada' ? (
            <p className="break-words text-red-700">
              La rechazó{orden.motivo ? `: ${orden.motivo}` : ''}. Anúlala para elegir otra oferta.
            </p>
          ) : orden?.estado === 'sin_orden' ? (
            <p className="text-acento-texto">Esta orden ya no está vigente en ASWO.</p>
          ) : compra.enviada && !aceptada ? (
            orden ? <p className="text-tenue">Esperando su respuesta.</p> : error ? null : <Cargando texto="Consultando…" />
          ) : null}
        </Etapa>
        <Etapa titulo={orden?.factura ? `Factura ${orden.factura}` : 'Factura del proveedor'} hecha={Boolean(orden?.factura)} />
        <Etapa titulo={c.pago === 'credito' ? 'Pago a crédito' : 'Pago'} hecha={pagada || aCredito(c, orden)}>
          {aCredito(c, orden) && !pagada ? (
            <p>
              No tienes que pagar ahora. Le pagas {pesos(oferta.total)} a {oferta.proveedor} directamente, en el plazo que
              acordaron.
            </p>
          ) : null}
          {pagos.map((p) => (
            <p key={p.tipo} className="text-tenue">
              {NOMBRE_PAGO[p.tipo]} de {pesos(p.monto)}
              {p.medio === 'fintoc_prueba' ? ' con Fintoc, en modo de prueba' : ''}, registrado por {p.por} el {cuando(p.fecha)}.
              {p.avisado ? ' El proveedor recibió el aviso.' : ' Envíale el comprobante al proveedor.'}
            </p>
          ))}
          {orden?.pagado ? <p className="text-tenue">El proveedor confirmó {pesos(orden.pagado)}.</p> : null}
          {orden?.porPagar ? <Pagar key={orden.porPagar.tipo} c={c} orden={orden} listo={actualizar} /> : null}
          {orden && !orden.factura && !pagos.length ? <p className="text-tenue">{c.pago === 'credito' ? 'Es a crédito: queda autorizado con la factura.' : 'Se paga cuando llegue la factura.'}</p> : null}
        </Etapa>
        <Etapa titulo={c.direccion ? 'Entrega' : 'Retiro en tienda'} hecha={Boolean(recibida)}>
          {c.direccion ? <p className="break-words text-tenue">{c.direccion}</p> : null}
          {orden?.entrega?.map((h) => (
            <p key={`${h.nombre}${h.fecha}`}>
              {h.nombre}, <span className="text-tenue">{cuando(h.fecha)}</span>
              {h.nota ? <span className="block break-words text-tenue">{h.nota}</span> : null}
            </p>
          ))}
          {recibida ? (
            <p className="break-words text-tenue">
              {c.direccion ? 'Recibido por' : 'Retiro confirmado por'} {recibida.por}, {cuando(recibida.fecha)}.{recibida.nota ? ` ${recibida.nota}` : ''}
            </p>
          ) : !orden || !aceptada ? null : porRecibir ? (
            <p className="text-tenue">{porRecibir}</p>
          ) : (
            c.direccion ? <Recibir c={c} listo={actualizar} /> : <Retirar c={c} listo={actualizar} />
          )}
        </Etapa>
      </ol>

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
    </section>
  );
}
