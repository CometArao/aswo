/**
 * Avisos del sistema (la notificación del teléfono o del computador) cuando el agente escribe solo:
 * el proveedor aceptó la orden, subió la factura, respondió una oferta. Llegan mientras la app esté
 * abierta, aunque sea en otra pestaña o minimizada.
 */

export const avisosPosibles = () => typeof window !== 'undefined' && 'Notification' in window;

export const avisosActivos = () => avisosPosibles() && Notification.permission === 'granted';

/** Se pide con un toque de la persona: el navegador no deja pedirlo solo. true si quedaron activos. */
export async function activarAvisos(): Promise<boolean> {
  if (!avisosPosibles()) return false;
  if (Notification.permission !== 'default') return Notification.permission === 'granted';
  return (await Notification.requestPermission().catch(() => 'denied')) === 'granted';
}

/** Muestra el aviso. Al tocarlo, vuelve a la app en esa compra. */
export async function avisar(titulo: string, texto: string, ruta: string, etiqueta: string): Promise<void> {
  if (!avisosActivos()) return;
  const opciones: NotificationOptions = { body: texto, tag: etiqueta, icon: '/logo-192.png', badge: '/logo-192.png' };
  try {
    const n = new Notification(titulo, opciones);
    n.onclick = () => {
      window.focus();
      if (location.pathname !== ruta) location.assign(ruta);
      n.close();
    };
  } catch {
    // En Android solo se puede desde el service worker.
    const registro = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await registro?.showNotification(titulo, { ...opciones, data: { ruta } }).catch(() => undefined);
  }
  navigator.vibrate?.([120, 60, 120]);
}
