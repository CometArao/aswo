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
  /** Extraer datos no necesita razonar: sin esto el modelo piensa antes de cada respuesta. */
  directo?: boolean;
  esperaMs?: number;
}

/** Puerto: cualquier proveedor de IA sirve si devuelve el texto de la respuesta. */
export interface ModeloIA {
  completar<T>(solicitud: Solicitud<T>): Promise<string>;
}

/** Falla de la IA. El mensaje se puede mostrar: no incluye claves ni respuestas internas. */
export class ErrorIA extends Error {}
