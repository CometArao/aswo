import { z } from 'zod';
import { NOMBRE_TIENDA, TIENDAS, type Producto } from './catalogo.ts';

/** Tope de ASWO por solicitud. */
export const MAX_MATERIALES = 300;

/** Material elegido por una persona, del catálogo, escrito a mano o cargado de una planilla. */
export const MaterialElegido = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre del material.').max(200),
  unidad: z.string().trim().min(1, 'Falta la unidad de un material.').max(20, 'La unidad tiene máximo 20 letras.'),
  cantidad: z.number('Revisa las cantidades.').positive('Las cantidades deben ser mayores que cero.').max(1_000_000),
  nota: z.string().trim().max(1000),
});
export type MaterialElegido = z.infer<typeof MaterialElegido>;

/** Línea de la lista de una obra. Guardar dos veces la misma clave la reemplaza. */
export const LineaLista = MaterialElegido.extend({
  clave: z.string().regex(/^[\w-]{1,40}$/),
  /** Precio publicado por la tienda, con IVA. Solo de referencia. */
  referencia: z.number().nonnegative().nullable(),
  imagen: z.httpUrl().nullable().optional(),
  url: z.httpUrl().nullable().optional(),
  tienda: z.enum(TIENDAS).nullable().optional(),
  marca: z.string().trim().max(120).nullable().optional(),
  sku: z.string().trim().max(80).nullable().optional(),
});
export type LineaLista = z.infer<typeof LineaLista>;

/** Nombres de una lista cargada, para buscarlos todos juntos en el catálogo. */
export const CruzarNombres = z.object({ nombres: z.array(z.string().trim().min(2).max(200)).min(1).max(MAX_MATERIALES) });

/** Suma líneas a una lista: si el producto ya está, se suman las cantidades. */
export function sumarLineas(lista: LineaLista[], nuevas: LineaLista[]): LineaLista[] {
  const porClave = new Map(lista.map((l) => [l.clave, l]));
  for (const l of nuevas) {
    const ya = porClave.get(l.clave);
    porClave.set(l.clave, ya ? { ...ya, cantidad: ya.cantidad + l.cantidad } : l);
  }
  return [...porClave.values()];
}

export const LineasLista = z.object({
  lineas: z.array(LineaLista).min(1, 'No hay materiales que agregar.').max(MAX_MATERIALES, `Máximo ${MAX_MATERIALES} materiales.`),
});

/** Línea de la lista para un producto del catálogo. La misma clave lo reemplaza si ya estaba. */
export const lineaDeProducto = (p: Producto, cantidad = 1): LineaLista => ({
  clave: `p${p.id}`,
  nombre: p.nombre.slice(0, 200),
  unidad: p.unidad.slice(0, 20),
  cantidad,
  nota: [`Referencia: ${NOMBRE_TIENDA[p.tienda]}, código ${p.sku}`, p.marca && `marca ${p.marca}`]
    .filter(Boolean)
    .join(', ')
    .slice(0, 1000),
  referencia: p.precio,
  imagen: p.imagen,
  url: p.url,
  tienda: p.tienda,
  marca: p.marca,
  sku: p.sku,
});
