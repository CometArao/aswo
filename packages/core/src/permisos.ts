import type { Resultado } from './optimizador.ts';
import type { Alerta, Cotizacion, ItemCubicado } from './tipos.ts';

export type Rol = 'contratista' | 'constructora' | 'proveedor';
export type ModoCompra =
  | 'contratista_independiente'
  | 'contratista_con_red'
  | 'constructora_compra';
export type Accion =
  | 'corregir_cubicacion'
  | 'enviar_cotizaciones'
  | 'aprobar_compra'
  | 'responder_cotizacion';

/** Un mismo flujo: el tipo de contratista solo cambia quién compra. */
export const compradorDe = (modo: ModoCompra): Rol =>
  modo === 'constructora_compra' ? 'constructora' : 'contratista';

export function puede(rol: Rol, accion: Accion, modo: ModoCompra): boolean {
  if (accion === 'responder_cotizacion') return rol === 'proveedor';
  // El contratista conoce la obra: valida cantidades aunque no compre.
  if (accion === 'corregir_cubicacion') return rol === 'contratista';
  return rol === compradorDe(modo);
}

export interface Caso {
  obra: string;
  direccion: string;
  comuna: string;
  modo: ModoCompra;
  items: ItemCubicado[];
  alertasCubicacion: Alerta[];
  cotizaciones: Cotizacion[];
  resultado: Resultado | null;
}

export interface VistaObra {
  rol: 'contratista' | 'constructora';
  obra: string;
  direccion: string;
  items: ItemCubicado[];
  alertasCubicacion: Alerta[];
  /** null = este rol no compra y por eso no ve precios ni proveedores. */
  compra: { cotizaciones: Cotizacion[]; resultado: Resultado | null } | null;
}

export interface VistaProveedor {
  rol: 'proveedor';
  comuna: string;
  pedido: Array<{ fichaId: string; producto: string; envase: string; envases: number }>;
  miCotizacion: Cotizacion | null;
}

/**
 * Arma lo que puede ver cada parte. Debe correr en el servidor: la pantalla
 * recibe solo esto, nunca el caso completo.
 */
export function vistaObra(caso: Caso, rol: VistaObra['rol']): VistaObra {
  const compra =
    rol === compradorDe(caso.modo)
      ? { cotizaciones: caso.cotizaciones, resultado: caso.resultado }
      : null;
  return {
    rol,
    obra: caso.obra,
    direccion: caso.direccion,
    items: caso.items,
    alertasCubicacion: caso.alertasCubicacion,
    compra,
  };
}

export function vistaProveedor(caso: Caso, proveedorId: string): VistaProveedor {
  return {
    rol: 'proveedor',
    comuna: caso.comuna,
    pedido: caso.items.map(({ fichaId, producto, envase, envases }) => ({
      fichaId,
      producto,
      envase,
      envases,
    })),
    miCotizacion: caso.cotizaciones.find((c) => c.proveedorId === proveedorId) ?? null,
  };
}
