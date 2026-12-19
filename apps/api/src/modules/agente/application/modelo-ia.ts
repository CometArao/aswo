import type { ZodType } from 'zod';

export interface Turno {
  rol: 'persona' | 'agente';
  texto: string;
}

export interface Solicitud<T> {
  /** Agrupa las llamadas de una misma obra. */
  sesion: string;
  nombre: string;
  instrucciones: string;
  turnos: Turno[];
  formato: ZodType<T>;
}

/** Puerto: cualquier proveedor de IA sirve si devuelve el texto de la respuesta. */
export interface ModeloIA {
  completar<T>(solicitud: Solicitud<T>): Promise<string>;
}

/** Falla de la IA. El mensaje se puede mostrar: no incluye claves ni respuestas internas. */
export class ErrorIA extends Error {}
