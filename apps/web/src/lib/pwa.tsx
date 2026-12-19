import { Download, Share, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Boton, Ventana } from '../ui/piezas';

interface EventoInstalacion extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const oyentes = new Set<() => void>();
let eventoPendiente: EventoInstalacion | null = null;
let instaladaAhora =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

const avisar = () => {
  for (const fn of oyentes) fn();
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    eventoPendiente = e as EventoInstalacion;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    eventoPendiente = null;
    instaladaAhora = true;
    avisar();
  });
  window.matchMedia('(display-mode: standalone)').addEventListener('change', (e) => {
    if (e.matches) {
      eventoPendiente = null;
      instaladaAhora = true;
      avisar();
    }
  });
}

/** Safari en iPhone o iPad no dispara beforeinstallprompt; se instala desde Compartir. */
const esIosSafari = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
};

export function useInstalacionPwa() {
  const [, actualizar] = useState(0);
  useEffect(() => {
    const fn = () => actualizar((n) => n + 1);
    oyentes.add(fn);
    return () => {
      oyentes.delete(fn);
    };
  }, []);

  const modo = instaladaAhora ? null : eventoPendiente ? ('nativo' as const) : esIosSafari() ? ('ios' as const) : null;

  const instalar = async () => {
    const evento = eventoPendiente;
    if (!evento) return false;
    await evento.prompt();
    const { outcome } = await evento.userChoice;
    eventoPendiente = null;
    if (outcome === 'accepted') instaladaAhora = true;
    avisar();
    return outcome === 'accepted';
  };

  return { modo, instalar };
}

/** Botón para instalar la PWA en Android, iOS, tablet o PC. Se oculta si ya corre instalada. */
export function BotonInstalar({ compacto = false }: { compacto?: boolean }) {
  const { modo, instalar } = useInstalacionPwa();
  const [guiaIos, setGuiaIos] = useState(false);

  if (!modo) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (modo === 'nativo' ? void instalar() : setGuiaIos(true))}
        aria-label="Instalar aplicación"
        title="Instalar aplicación"
        className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-acento font-semibold text-marca transition-colors hover:bg-acento-claro ${
          compacto ? 'px-2.5 text-xs sm:px-3 sm:text-sm' : 'px-3 text-sm'
        }`}
      >
        <Download size={16} aria-hidden />
        <span>{compacto ? 'Instalar' : 'Instalar app'}</span>
      </button>

      {guiaIos ? (
        <Ventana titulo="Instalar ASWO Obras" cerrar={() => setGuiaIos(false)}>
          <div className="space-y-4 text-sm text-texto">
            <p>Úsala a pantalla completa desde tu pantalla de inicio, como una app:</p>
            <ol className="list-decimal space-y-2.5 pl-5">
              <li>
                Toca el botón{' '}
                <span className="inline-flex items-center gap-1 rounded bg-suave px-1.5 py-0.5 font-semibold text-marca">
                  <Share size={14} aria-hidden /> Compartir
                </span>{' '}
                en la barra de Safari.
              </li>
              <li>
                Elige <strong>Agregar a inicio</strong> y confirma con <strong>Agregar</strong>.
              </li>
            </ol>
            <Boton className="w-full" onClick={() => setGuiaIos(false)}>
              Entendido
            </Boton>
          </div>
        </Ventana>
      ) : null}
    </>
  );
}

/** Avisa sin estorbar cuando el celular o la tablet pierden señal en obra. */
export function AvisoSinConexion() {
  const [sinRed, setSinRed] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));
  useEffect(() => {
    const enLinea = () => setSinRed(false);
    const sinLinea = () => setSinRed(true);
    window.addEventListener('online', enLinea);
    window.addEventListener('offline', sinLinea);
    return () => {
      window.removeEventListener('online', enLinea);
      window.removeEventListener('offline', sinLinea);
    };
  }, []);

  if (!sinRed) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-acento-fondo px-3 py-1.5 text-center text-xs font-semibold text-acento-texto print:hidden"
    >
      <WifiOff size={14} className="shrink-0" aria-hidden />
      <span>Sin conexión a internet. Cuando vuelva la señal podrás seguir enviando.</span>
    </div>
  );
}
