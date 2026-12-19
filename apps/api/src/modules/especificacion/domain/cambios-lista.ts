import { lineaDeProducto, type CambioHecho, type CambioLista, type LineaLista, type Producto } from '@aswo/contracts';

export interface CambioPedidoLista extends Omit<CambioLista, 'n'> {
  /** La línea que vio la IA. null = toda la lista. */
  clave: string | null;
  /** Solo al reemplazar. null = no está en el catálogo. */
  producto: Producto | null;
}

/** El número que usó la IA pasa a ser la línea: si la lista cambió mientras respondía, no se toca otra. */
export const claveDe = (lista: LineaLista[], { n }: CambioLista) => (n === null ? null : (lista[n - 1]?.clave ?? ''));

/** Aplica lo que pidió la persona. La cuenta la hace el código: la IA solo dice qué y cuánto. */
export function cambiarLista(
  lista: LineaLista[],
  cambios: CambioPedidoLista[],
): { lista: LineaLista[]; hechos: CambioHecho[]; sinCambiar: string[] } {
  let actual = lista;
  const sinCambiar: string[] = [];
  /** Reemplazada una línea, los cambios que siguen son para la nueva. */
  const ahora = new Map<string, string>();
  const poner = (clave: string, nueva: LineaLista | null) => {
    actual = actual.flatMap((l) => (l.clave === clave ? (nueva ?? []) : l));
  };
  for (const { clave, accion, cantidad, busqueda, producto } of cambios) {
    if (clave === null) {
      actual = [];
      continue;
    }
    const linea = actual.find((l) => l.clave === (ahora.get(clave) ?? clave));
    if (!linea) {
      sinCambiar.push('Uno de los materiales ya no estaba en tu lista.');
    } else if (accion === 'quitar') {
      poner(linea.clave, null);
    } else if (accion === 'reemplazar') {
      if (!producto) {
        sinCambiar.push(`No encontré «${busqueda}» en el catálogo: dejé ${linea.nombre}.`);
        continue;
      }
      const nueva = lineaDeProducto(producto, cantidad ?? linea.cantidad);
      ahora.set(clave, nueva.clave);
      const otra = nueva.clave === linea.clave ? undefined : actual.find((l) => l.clave === nueva.clave);
      if (otra) {
        // Ya estaba: se juntan en una sola línea.
        poner(linea.clave, null);
        poner(otra.clave, { ...otra, cantidad: otra.cantidad + nueva.cantidad });
      } else poner(linea.clave, nueva);
    } else {
      const c = cantidad ?? 0;
      const queda = accion === 'fijar' ? c : accion === 'sumar' ? linea.cantidad + c : linea.cantidad - c;
      // Sin restos de los decimales: 0,3 - 0,1 es 0,2.
      const redonda = Math.round(queda * 1000) / 1000;
      poner(linea.clave, redonda > 0 ? { ...linea, cantidad: redonda } : null);
    }
  }
  return { lista: actual, hechos: diferencias(lista, actual, ahora), sinCambiar };
}

/** Se compara el principio con el final: varios cambios al mismo material se cuentan una vez. */
function diferencias(antes: LineaLista[], despues: LineaLista[], reemplazos: Map<string, string>): CambioHecho[] {
  const existia = new Set(antes.map((l) => l.clave));
  return antes.flatMap((l) => {
    const sigue = despues.find((x) => x.clave === l.clave);
    const nueva = reemplazos.get(l.clave);
    const final = sigue ?? (nueva && !existia.has(nueva) ? despues.find((x) => x.clave === nueva) : undefined) ?? null;
    return final === l ? [] : [{ antes: l, despues: final }];
  });
}
