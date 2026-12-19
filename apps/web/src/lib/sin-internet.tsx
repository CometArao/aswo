import { CircleCheck, CircleX, CloudUpload, WifiOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Boton, Ventana } from '../ui/piezas';
import { cola, nombrar, usePendientes } from './pendientes';
import { ultimaConexion, useInternet } from './red';

const SI = [
  'Ver las compras que ya habías abierto en este equipo: lista, conversación, ofertas y órdenes.',
  'Agregar los materiales que ya te sugerí, cambiar cantidades y quitar los que no necesitas.',
  'Completar la ubicación, la fecha y la forma de pago del pedido.',
  'Escribirle al agente: tu mensaje queda en espera y te responde al volver.',
  'Subir el PDF de la especificación: lo separo en partidas aquí mismo, si no es un escaneo.',
  'Empezar una compra nueva: se crea cuando vuelva internet.',
];
const NO = [
  'Que el agente responda o recomiende materiales.',
  'Buscar en el catálogo o cruzar una lista de Excel con sus precios.',
  'Sacar materiales y cantidades del PDF, leer escaneos y medir planos.',
  'Pedir a proveedores, recibir ofertas nuevas, aprobar, pagar o cancelar.',
];

const hora = (ms: number) =>
  new Date(ms).toLocaleString('es-CL', {
    ...(new Date(ms).toDateString() === new Date().toDateString() ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  });
const enEspera = (n: number) => (n === 1 ? '1 cosa en espera' : `${n} cosas en espera`);

function QueSePuede({ cerrar }: { cerrar: () => void }) {
  const items = usePendientes().items.filter((x) => x.tipo !== 'revisar');
  const ultima = ultimaConexion();
  return (
    <Ventana titulo="Trabajar sin internet" cerrar={cerrar}>
      <div className="space-y-5 text-sm">
        <p>
          Lo que hagas se guarda en este equipo y se envía solo cuando vuelva la señal.
          {ultima ? ` Última conexión: ${hora(ultima)}.` : ''}
        </p>
        <section className="space-y-2">
          <h3 className="font-bold">Puedes</h3>
          <ul className="space-y-2">
            {SI.map((t) => (
              <li key={t} className="flex gap-2">
                <CircleCheck size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </section>
        <section className="space-y-2">
          <h3 className="font-bold">Necesita internet</h3>
          <ul className="space-y-2">
            {NO.map((t) => (
              <li key={t} className="flex gap-2">
                <CircleX size={17} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <p className="text-tenue">
            Pedir, aprobar, pagar y cancelar no quedan en espera: los haces tú cuando vuelva la señal.
          </p>
        </section>
        {items.length ? (
          <section className="space-y-2">
            <h3 className="font-bold">En espera</h3>
            <ul className="list-disc space-y-1 pl-5">
              {items.map((x) => (
                <li key={x.id} className="break-words">
                  {nombrar(x)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <Boton className="w-full" onClick={cerrar}>
          Entendido
        </Boton>
      </div>
    </Ventana>
  );
}

const FRANJA =
  'flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-center text-sm font-semibold print:hidden';

/** Siempre a la vista cuando se corta internet, y cuenta cómo sale lo que quedó en espera. */
export function AvisoSinConexion() {
  const internet = useInternet();
  const { items, fallas } = usePendientes();
  const [abierta, setAbierta] = useState(false);
  const [volvio, setVolvio] = useState(false);
  const estuvoSin = useRef(!internet);
  const faltan = items.filter((x) => x.tipo !== 'revisar').length;

  useEffect(() => {
    if (!internet) {
      estuvoSin.current = true;
      setVolvio(false);
      return;
    }
    if (!estuvoSin.current || faltan) return;
    estuvoSin.current = false;
    setVolvio(true);
  }, [internet, faltan]);
  useEffect(() => {
    if (!volvio) return;
    const t = setTimeout(() => setVolvio(false), 5_000);
    return () => clearTimeout(t);
  }, [volvio]);

  return (
    <>
      <div role="status" className="shrink-0">
        {!internet ? (
          <div className={`${FRANJA} bg-acento text-marca`}>
            <span className="inline-flex items-center gap-2">
              <WifiOff size={16} className="shrink-0" aria-hidden />
              <span>
                Estás sin internet. Puedes seguir: lo que hagas se envía cuando vuelva
                {faltan ? ` (${enEspera(faltan)})` : ''}.
              </span>
            </span>
            <button type="button" onClick={() => setAbierta(true)} className="min-h-8 underline underline-offset-2">
              Qué puedo hacer
            </button>
          </div>
        ) : faltan ? (
          <div className={`${FRANJA} bg-acento-fondo text-acento-texto`}>
            <CloudUpload size={16} className="shrink-0" aria-hidden />
            Hay internet. Enviando lo que dejaste: {enEspera(faltan)}.
          </div>
        ) : volvio ? (
          <div className={`${FRANJA} bg-emerald-50 text-emerald-800`}>
            <CircleCheck size={16} className="shrink-0" aria-hidden />
            Volvió internet y todo está al día.
          </div>
        ) : null}
      </div>
      {fallas.length ? (
        <div role="alert" className="flex shrink-0 items-start gap-2 bg-red-50 px-3 py-2 text-sm text-red-700 print:hidden">
          <ul className="min-w-0 flex-1 space-y-1">
            {fallas.map((f, i) => (
              <li key={i} className="break-words">
                {f}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={cola.olvidarFallas}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
      {abierta ? <QueSePuede cerrar={() => setAbierta(false)} /> : null}
    </>
  );
}
