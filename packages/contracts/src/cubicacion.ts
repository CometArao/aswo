import { z } from 'zod';
import { ProductoNuevo } from './catalogo.ts';

const numero = z.number('Escribe un número.').positive('Debe ser mayor que cero.').max(1e9);
const corto = z.string().trim().min(1, 'Completa todos los datos.').max(40);

/** Producto del catálogo que la persona eligió, con el precio de ese momento. */
export const Referencia = ProductoNuevo.pick({ tienda: true, nombre: true, precio: true, precioAl: true, url: true });
export type Referencia = z.infer<typeof Referencia>;

/** Material que consume una partida. */
export const Material = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre del material.').max(200),
  unidad: corto,
  rendimiento: numero,
  capas: numero.int('Las capas deben ser un número entero.').max(50),
  /** 0,1 = 10 %. */
  perdidas: z.number('Escribe un número.').min(0).max(1, 'Las pérdidas no pueden superar 100 %.'),
  envase: corto,
  contenidoEnvase: numero,
  referencia: Referencia.nullish(),
});
export type Material = z.infer<typeof Material>;

/** Se guarda la lista completa de una partida. */
export const MaterialesPartida = z.object({ partida: z.string(), materiales: z.array(Material).max(60) });
export type MaterialesPartida = z.infer<typeof MaterialesPartida>;

export const AprobarCubicacion = z.object({
  partida: z.string(),
  /** Lo que la persona tenía a la vista: si cambió, no se aprueba. */
  huella: z.string(),
});
export type AprobarCubicacion = z.infer<typeof AprobarCubicacion>;

export interface MaterialCubicado extends Material {
  cantidad: number;
  envases: number;
  explicacion: string;
}

export interface Cubicacion {
  partida: string;
  materiales: Material[];
  /** null mientras falte una cantidad con número y unidad. */
  resultado: MaterialCubicado[] | null;
  /** Por qué todavía no se puede aprobar; null = se puede. */
  impedimento: string | null;
  /** Se pierde sola si cambian la cantidad o los materiales. */
  aprobada: { por: string; fecha: string } | null;
  huella: string;
}
