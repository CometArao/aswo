import {
  Check,
  Clock,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Sparkles,
  Store,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import {
  MODALIDADES_FERRETERIA,
  type ModalidadFerreteria,
  type OrigenEnvio,
} from '@aswo/contracts';
import { Practica } from '../../ui/piezas';

export interface PuntoFerreteria {
  id: string;
  nombre: string;
  origenDatos: 'registrado' | 'nuevo';
  comuna: string | null;
  direccion: string | null;
  lat: number;
  lon: number;
  km: number;
  modalidad: ModalidadFerreteria;
  tiempoEstimado: string | null;
  rubros: string[];
  zonas: string[];
  despacha: boolean;
  practica: boolean;
  mejorOpcion: boolean;
  motivo: string;
  correo: string | null;
  telefono: string | null;
  elegido: boolean;
  seleccionable: boolean;
}

const COLOR_MODALIDAD: Record<ModalidadFerreteria, string> = {
  inmediata: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80',
  a_pedido: 'bg-indigo-50 text-indigo-800 ring-indigo-200/80',
  ambas: 'bg-sky-50 text-sky-800 ring-sky-200/80',
};

const PIN_MODALIDAD: Record<ModalidadFerreteria, string> = {
  inmediata: 'bg-emerald-600 text-white ring-emerald-200',
  a_pedido: 'bg-indigo-600 text-white ring-indigo-200',
  ambas: 'bg-marca text-white ring-sky-200',
};

export function InsigniaModalidad({ modalidad }: { modalidad: ModalidadFerreteria }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${COLOR_MODALIDAD[modalidad]}`}
    >
      {modalidad === 'inmediata' ? (
        <Zap size={11} aria-hidden />
      ) : modalidad === 'a_pedido' ? (
        <Truck size={11} aria-hidden />
      ) : (
        <Sparkles size={11} aria-hidden />
      )}
      {MODALIDADES_FERRETERIA[modalidad]}
    </span>
  );
}

export const textoKm = (km: number) =>
  km < 1 ? `${Math.max(100, Math.round(km * 1000))} m` : `${km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;

/** Proyecta lat/lon a porcentajes (0..100) dentro del mapa centrado en `origen`. */
function proyectar(origen: OrigenEnvio, puntos: PuntoFerreteria[]) {
  const cosLat = Math.cos((origen.lat * Math.PI) / 180);
  const deltas = puntos.map((p) => ({
    dx: (p.lon - origen.lon) * 111.32 * cosLat,
    dy: -(p.lat - origen.lat) * 111.32,
  }));
  const maxKm = Math.max(4, ...deltas.map((d) => Math.hypot(d.dx, d.dy)));
  // Radio visual ligeramente mayor que el punto más lejano para dejar margen limpio a los bordes.
  const radioVisual = maxKm * 1.24;
  const anillos = [0.33, 0.66, 1].map((f) => ({
    pct: f * 44,
    km: Math.max(1, Math.round(radioVisual * f * 0.88)),
  }));

  const posicion = (p: PuntoFerreteria, idx: number) => {
    const d = deltas[idx]!;
    const x = 50 + (d.dx / radioVisual) * 42;
    const y = 50 + (d.dy / radioVisual) * 42;
    return {
      x: Math.min(92, Math.max(8, x)),
      y: Math.min(89, Math.max(11, y)),
    };
  };

  return { anillos, posicion };
}

/**
 * Mapa/radar interactivo animado con coordenadas reales, anillos de distancia,
 * rutas trazadas hacia cada ferretería seleccionada y ficha completa al tocar un pin.
 */
export function MapaFerreterias({
  origen,
  puntos,
  cargando,
  buscandoGps,
  usarGps,
  alternar,
}: {
  origen: OrigenEnvio;
  puntos: PuntoFerreteria[];
  cargando: boolean;
  buscandoGps: boolean;
  usarGps: () => void;
  alternar: (p: PuntoFerreteria) => void;
}) {
  const [filtro, setFiltro] = useState<'todas' | 'inmediata' | 'a_pedido'>('todas');
  const [activoId, setActivoId] = useState<string | null>(null);

  const visibles = puntos.filter((p) => {
    if (filtro === 'todas') return true;
    return p.modalidad === 'ambas' || p.modalidad === filtro;
  });

  const { anillos, posicion } = proyectar(origen, visibles);
  const activo = visibles.find((p) => p.id === activoId) ?? visibles.find((p) => p.mejorOpcion) ?? visibles[0] ?? null;

  const conteo = {
    todas: puntos.length,
    inmediata: puntos.filter((p) => p.modalidad === 'inmediata' || p.modalidad === 'ambas').length,
    a_pedido: puntos.filter((p) => p.modalidad === 'a_pedido' || p.modalidad === 'ambas').length,
  };

  return (
    <div className="anim-entrar overflow-hidden rounded-2xl border border-borde bg-white shadow-xs">
      {/* Cabecera del radar + filtros + botón GPS */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde/80 bg-suave/70 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-marca text-acento shadow-2xs">
            <MapPin size={16} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-marca">
              Cobertura desde {origen.nombre}
            </p>
            <p className="truncate text-xs text-tenue">
              {visibles.length} {visibles.length === 1 ? 'ferretería ubicada' : 'ferreterías ubicadas'} · toca un pin para ver distancia y detalle
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={usarGps}
          disabled={buscandoGps}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-borde bg-white px-3 text-xs font-semibold text-marca shadow-2xs transition-all hover:border-marca/40 hover:bg-suave active:scale-[0.98] disabled:opacity-60"
        >
          <LocateFixed size={14} className={buscandoGps ? 'animate-spin' : ''} aria-hidden />
          {buscandoGps ? 'Ubicando…' : origen.gps ? 'GPS activo' : 'Usar mi ubicación'}
        </button>
      </div>

      {/* Filtros de modalidad */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-borde/60 bg-white px-3.5 py-2 text-xs">
        {(
          [
            ['todas', `Todas (${conteo.todas})`],
            ['inmediata', `Entrega inmediata (${conteo.inmediata})`],
            ['a_pedido', `A pedido (${conteo.a_pedido})`],
          ] as const
        ).map(([clave, etiqueta]) => (
          <button
            key={clave}
            type="button"
            onClick={() => setFiltro(clave)}
            className={`min-h-8 rounded-full px-3 font-semibold transition-all active:scale-[0.98] ${
              filtro === clave
                ? 'bg-marca text-white shadow-2xs'
                : 'bg-suave text-tenue hover:bg-borde/60 hover:text-marca'
            }`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {/* Lienzo interactivo del mapa/radar */}
      <div className="relative h-72 w-full overflow-hidden bg-[radial-gradient(circle_at_center,#ffffff_0%,#eef3fb_65%,#e2eaf7_100%)] sm:h-80">
        {/* Cuadrícula cartográfica sutil */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(10,27,56,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(10,27,56,0.06) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* Puntos cardinales discretos */}
        <span aria-hidden className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded bg-white/75 px-1.5 text-[10px] font-bold text-tenue">
          N
        </span>
        <span aria-hidden className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-white/75 px-1.5 text-[10px] font-bold text-tenue">
          S
        </span>
        <span aria-hidden className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded bg-white/75 px-1.5 text-[10px] font-bold text-tenue">
          E
        </span>
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 rounded bg-white/75 px-1.5 text-[10px] font-bold text-tenue">
          O
        </span>

        {/* Barrido radar suave */}
        <div
          aria-hidden
          className={`pointer-events-none absolute top-1/2 left-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-500 ${
            cargando ? 'opacity-90' : 'opacity-35'
          }`}
        >
          <div
            className="anim-radar-giro h-full w-full rounded-full"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(245,166,35,0.22) 0deg, rgba(245,166,35,0.02) 70deg, transparent 110deg)',
            }}
          />
        </div>

        {/* SVG de anillos de distancia y rutas animadas */}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
          {anillos.map((a) => (
            <circle
              key={a.km}
              cx="50"
              cy="50"
              r={a.pct}
              fill="none"
              stroke="rgba(10, 27, 56, 0.12)"
              strokeWidth="0.35"
              strokeDasharray="1.4 1.4"
            />
          ))}
          {visibles.map((p, i) => {
            const { x, y } = posicion(p, i);
            const esActivo = activo?.id === p.id;
            if (!p.elegido && !esActivo) return null;
            return (
              <line
                key={`${p.id}-${origen.lat}-${origen.lon}`}
                x1="50"
                y1="50"
                x2={x}
                y2={y}
                stroke={esActivo ? '#f5a623' : '#0a1b38'}
                strokeOpacity={esActivo ? 0.95 : 0.4}
                strokeWidth={esActivo ? 0.75 : 0.45}
                className="anim-ruta"
                style={{ animationDelay: `${i * 55}ms` }}
              />
            );
          })}
        </svg>

        {/* Etiquetas de radio en km sobre los anillos */}
        {anillos.map((a) => (
          <span
            key={a.km}
            aria-hidden
            style={{ top: `${50 - a.pct}%` }}
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-tenue shadow-2xs"
          >
            {a.km} km
          </span>
        ))}

        {/* Etiqueta de distancia sobre la línea del proveedor activo */}
        {activo
          ? (() => {
              const idx = visibles.findIndex((p) => p.id === activo.id);
              if (idx < 0) return null;
              const { x, y } = posicion(activo, idx);
              return (
                <span
                  key={`dist-${activo.id}`}
                  aria-hidden
                  style={{ left: `${(50 + x) / 2}%`, top: `${(50 + y) / 2}%` }}
                  className="anim-escala pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-marca px-2 py-0.5 text-[10px] font-bold text-white shadow-sm ring-2 ring-white"
                >
                  {textoKm(activo.km)}
                </span>
              );
            })()
          : null}

        {/* Pin central: Tu obra */}
        <div
          style={{ left: '50%', top: '50%' }}
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
        >
          <span className="anim-radar-onda absolute top-1/2 left-1/2 h-8 w-8 rounded-full bg-acento/45" />
          <span
            className="anim-radar-onda absolute top-1/2 left-1/2 h-8 w-8 rounded-full bg-acento/30"
            style={{ animationDelay: '1.3s' }}
          />
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-acento text-marca shadow-md ring-3 ring-white">
            <Navigation size={15} className="fill-marca" aria-hidden />
          </span>
          <span className="absolute top-9 left-1/2 -translate-x-1/2 rounded-full bg-marca px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white shadow-xs">
            Tu obra
          </span>
        </div>

        {/* Pines de cada ferretería */}
        {visibles.map((p, i) => {
          const { x, y } = posicion(p, i);
          const esActivo = activo?.id === p.id;
          return (
            <button
              key={`${p.id}-${filtro}-${origen.comuna}`}
              type="button"
              onClick={() => setActivoId(p.id)}
              onMouseEnter={() => setActivoId(p.id)}
              aria-label={`${p.nombre}, a ${textoKm(p.km)}`}
              style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 45}ms` }}
              className={`anim-pin group absolute z-20 -translate-x-1/2 -translate-y-1/2 focus:z-30 ${
                esActivo ? 'z-30' : ''
              }`}
            >
              <span
                className={`relative flex h-8 w-8 items-center justify-center rounded-full shadow-md ring-2 transition-transform duration-150 group-hover:scale-110 ${
                  esActivo
                    ? 'scale-115 bg-marca text-acento ring-acento'
                    : p.elegido
                      ? PIN_MODALIDAD[p.modalidad]
                      : 'bg-white text-tenue ring-borde'
                }`}
              >
                <Store size={14} aria-hidden />
                {p.mejorOpcion ? (
                  <span
                    title="Mejor opción"
                    className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-acento text-marca ring-1 ring-white"
                  >
                    <Sparkles size={9} aria-hidden />
                  </span>
                ) : null}
              </span>
              <span
                className={`mt-1 hidden rounded-md px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap shadow-2xs transition-opacity sm:block ${
                  esActivo
                    ? 'bg-marca text-white opacity-100'
                    : 'bg-white/90 text-marca opacity-85 group-hover:opacity-100'
                }`}
              >
                {textoKm(p.km)}
              </span>
            </button>
          );
        })}

        {/* Leyenda inferior izquierda */}
        <div className="pointer-events-none absolute bottom-2 left-2.5 flex flex-wrap gap-1.5 text-[10px] font-semibold">
          <span className="flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-emerald-800 shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-emerald-600" /> Inmediata
          </span>
          <span className="flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-indigo-800 shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-indigo-600" /> A pedido
          </span>
          <span className="flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-marca shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-marca" /> Ambas
          </span>
        </div>
      </div>

      {/* Ficha detallada del proveedor enfocado en el mapa */}
      {activo ? (
        <div key={activo.id} className="anim-escala border-t border-borde bg-white p-3.5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="font-bold text-marca">{activo.nombre}</h4>
                {activo.mejorOpcion ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-acento-fondo px-2 py-0.5 text-[11px] font-bold text-acento-texto">
                    <Sparkles size={11} aria-hidden />
                    Mejor opción
                  </span>
                ) : null}
                <InsigniaModalidad modalidad={activo.modalidad} />
                {activo.practica ? <Practica /> : null}
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tenue">
                <span className="inline-flex items-center gap-1 font-semibold text-marca">
                  <MapPin size={12} aria-hidden /> A {textoKm(activo.km)}
                </span>
                {activo.tiempoEstimado ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} aria-hidden /> {activo.tiempoEstimado}
                  </span>
                ) : null}
                {activo.direccion || activo.comuna ? (
                  <span>{[activo.direccion, !activo.direccion?.includes(activo.comuna ?? '') ? activo.comuna : null].filter(Boolean).join(', ')}</span>
                ) : null}
              </p>
              {activo.rubros.length ? (
                <p className="text-xs text-tenue">{activo.rubros.join(' · ')}</p>
              ) : null}
              {activo.telefono || activo.correo ? (
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-tenue">
                  {activo.telefono ? (
                    <span className="inline-flex items-center gap-1">
                      <Phone size={11} aria-hidden /> {activo.telefono}
                    </span>
                  ) : null}
                  {activo.correo ? <span>{activo.correo}</span> : null}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${activo.lat},${activo.lon}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-borde bg-white px-2.5 text-xs font-semibold text-texto hover:bg-suave hover:text-marca"
              >
                <ExternalLink size={13} aria-hidden />
                Maps
              </a>
              {activo.seleccionable ? (
                <button
                  type="button"
                  onClick={() => alternar(activo)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all active:scale-[0.98] ${
                    activo.elegido
                      ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-red-50 hover:text-red-700 hover:ring-red-200'
                      : 'bg-marca text-white hover:bg-marca-claro'
                  }`}
                >
                  {activo.elegido ? (
                    <>
                      <Check size={14} aria-hidden /> Seleccionada
                    </>
                  ) : (
                    'Incluir en envío'
                  )}
                </button>
              ) : (
                <span className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-suave px-2.5 text-xs text-tenue">
                  <X size={13} aria-hidden /> Solo referencia en modo prueba
                </span>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
