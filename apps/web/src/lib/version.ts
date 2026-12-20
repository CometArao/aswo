import type { QueryClient } from '@tanstack/react-query';

const CADA = 5 * 60_000;

/**
 * Una pestaña abierta sigue con la versión que cargó aunque se publique otra. Se pregunta cada tanto
 * y, al volver a la lista de compras, se recarga con la nueva: ahí no hay nada a medio escribir.
 */
export function mantenerVersion(cache: QueryClient, rutas: { subscribe: (f: (s: { location: { pathname: string } }) => void) => unknown }) {
  if (!('serviceWorker' in navigator)) return;
  // Sin una versión anterior al mando, la primera instalación no es un cambio.
  let habia = Boolean(navigator.serviceWorker.controller);
  let nueva = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    nueva ||= habia;
    habia = true;
  });
  const preguntar = () => void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined);
  setInterval(preguntar, CADA);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') preguntar();
  });
  let antes = window.location.pathname;
  rutas.subscribe(({ location }) => {
    const llega = location.pathname === '/obras' && antes !== '/obras';
    antes = location.pathname;
    // Con algo guardándose, espera a la próxima vez.
    if (nueva && llega && navigator.onLine && !cache.isMutating()) window.location.reload();
  });
}
