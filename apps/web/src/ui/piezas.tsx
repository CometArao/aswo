import { Eye, EyeOff, LoaderCircle, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

const ESTILOS = {
  principal: 'bg-acento text-marca shadow-xs hover:bg-acento-claro',
  marca: 'bg-marca text-white shadow-xs hover:bg-marca-claro',
  borde: 'border border-borde bg-white text-texto shadow-2xs hover:border-marca/30 hover:bg-suave',
} as const;

interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  estilo?: keyof typeof ESTILOS;
  cargando?: boolean;
}

export function Boton({ estilo = 'principal', cargando, disabled, className = '', children, ...resto }: BotonProps) {
  return (
    <button
      type="button"
      disabled={disabled || cargando}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 ${ESTILOS[estilo]} ${className}`}
      {...resto}
    >
      {cargando ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export const CAJA =
  'w-full rounded-xl border border-borde bg-suave/70 px-3 text-base text-marca outline-none transition-colors placeholder:text-tenue focus:border-marca focus:bg-white sm:text-sm';

export const TARJETA = 'rounded-2xl border border-borde/90 bg-white shadow-xs';
export const CASILLA = 'h-5 w-5 shrink-0 accent-marca';

/** Elegir una entre pocas vistas. */
export function Pestanas<T extends string>({
  nombre,
  opciones,
  valor,
  cambiar,
  className = '',
}: {
  nombre: string;
  opciones: Record<T, string>;
  valor: T;
  cambiar: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={nombre} className={`inline-flex gap-1 rounded-xl bg-borde/75 p-1 ${className}`}>
      {(Object.entries(opciones) as Array<[T, string]>).map(([clave, texto]) => (
        <button
          key={clave}
          type="button"
          aria-pressed={valor === clave}
          onClick={() => cambiar(clave)}
          className={`min-h-10 flex-1 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap transition-all sm:px-4 ${
            valor === clave ? 'bg-white text-marca shadow-xs ring-1 ring-black/5' : 'text-tenue hover:text-marca'
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

export function Practica() {
  return <span className="rounded bg-suave px-1.5 py-0.5 text-xs font-semibold text-tenue">De práctica</span>;
}

interface CampoProps extends InputHTMLAttributes<HTMLInputElement> {
  etiqueta: string;
  ayuda?: string;
}

export function Campo({ etiqueta, ayuda, type = 'text', className = '', ...resto }: CampoProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const esClave = type === 'password';
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-texto">
        {etiqueta}
      </label>
      <div className="relative">
        <input
          id={id}
          type={esClave && visible ? 'text' : type}
          aria-describedby={ayuda ? `${id}-ayuda` : undefined}
          className={`${CAJA} h-12 ${esClave ? 'pr-12' : ''}`}
          {...resto}
        />
        {esClave ? (
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-tenue"
          >
            {visible ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        ) : null}
      </div>
      {ayuda ? (
        <p id={`${id}-ayuda`} className="mt-1 text-xs text-tenue">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

export function Aviso({ error }: { error: Error | string | null | undefined }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
      {typeof error === 'string' ? error : error.message}
    </p>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-tenue">
      <LoaderCircle size={18} className="animate-spin" aria-hidden />
      {texto}
    </p>
  );
}

/** Silueta de una lista mientras llega: la pantalla no salta al cargar. */
export function Esqueleto({ filas, texto = 'Cargando…' }: { filas: number; texto?: string }) {
  return (
    <div role="status" className={`${TARJETA} divide-y divide-borde`}>
      <span className="sr-only">{texto}</span>
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} aria-hidden className="flex animate-pulse items-center gap-3 p-4">
          <span className="h-11 w-11 shrink-0 rounded-xl bg-borde" />
          <span className="flex-1 space-y-2">
            <span className={`block h-3.5 rounded bg-borde ${i % 2 ? 'w-1/2' : 'w-2/3'}`} />
            <span className="block h-3 w-1/4 rounded bg-borde/70" />
          </span>
          <span className="h-8 w-16 shrink-0 rounded-lg bg-borde/70" />
        </div>
      ))}
    </div>
  );
}

/** Ventana del navegador: trae el foco, Escape y el fondo bloqueado. */
export function Ventana({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialogo = ref.current;
    dialogo?.showModal();
    // Sin esto el foco parte en el botón de cerrar.
    dialogo?.querySelector<HTMLElement>('input, textarea')?.focus();
    return () => dialogo?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) cerrar();
      }}
      className="anim-escala m-auto flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-lg flex-col overflow-hidden rounded-2xl bg-white p-0 text-marca shadow-xl backdrop:bg-marca/60 sm:w-[calc(100%-2rem)]"
    >
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-borde px-5 py-4 sm:px-6">
        <h2 id={id} className="text-lg font-bold">
          {titulo}
        </h2>
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar"
          className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
        >
          <X size={20} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">{children}</div>
    </dialog>
  );
}
