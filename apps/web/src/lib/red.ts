import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/**
 * Si hay internet de verdad. El navegador solo sabe si hay red: con wifi sin salida dice que sí,
 * por eso cuando algo falla se le pregunta al servidor.
 */
let enLinea = navigator.onLine;
let revisando: Promise<boolean> | null = null;
let espera: ReturnType<typeof setTimeout> | undefined;
const oyentes = new Set<() => void>();
const ULTIMA = 'ultima-conexion';
const CADA = 5_000;

export const hayInternet = () => enLinea;
/** Cuándo respondió el servidor por última vez. */
export const ultimaConexion = () => Number(localStorage.getItem(ULTIMA)) || null;
export const anotarConexion = () => {
  try {
    localStorage.setItem(ULTIMA, String(Date.now()));
  } catch {
    // Sin espacio o en modo privado: solo se pierde la hora que se muestra.
  }
};

export function alCambiarRed(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

function fijar(v: boolean) {
  clearTimeout(espera);
  // Sin internet se sigue probando solo: no todos los equipos avisan cuando vuelve.
  if (!v) espera = setTimeout(() => void revisarRed(), CADA);
  if (v === enLinea) return;
  enLinea = v;
  for (const f of oyentes) f();
  onlineManager.setOnline(v);
}

export function revisarRed(): Promise<boolean> {
  revisando ??= fetch('/api/salud', { cache: 'no-store', signal: AbortSignal.timeout(6_000) })
    .then(
      () => true,
      () => false,
    )
    .then((v) => {
      revisando = null;
      if (v) anotarConexion();
      fijar(v);
      return v;
    });
  return revisando;
}

// El estado lo decide este archivo: las consultas se repiten cuando vuelve la conexión de verdad.
onlineManager.setEventListener(() => undefined);
onlineManager.setOnline(enLinea);
window.addEventListener('offline', () => fijar(false));
window.addEventListener('online', () => void revisarRed());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !enLinea) void revisarRed();
});
if (!enLinea) espera = setTimeout(() => void revisarRed(), CADA);

export const useInternet = () => useSyncExternalStore(alCambiarRed, hayInternet);
