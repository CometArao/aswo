import { ErrorNegocio } from '../../../shared/error-negocio.ts';

const MAXIMO = 8;
const VENTANA_MS = 15 * 60_000;

/** Frena a quien prueba contraseñas. Vive en memoria: alcanza para un solo servidor. */
export class Intentos {
  readonly #fallos = new Map<string, { veces: number; hasta: number }>();

  revisar(quien: string, ahora = Date.now()): void {
    const f = this.#fallos.get(quien);
    if (f && f.hasta > ahora && f.veces >= MAXIMO) {
      throw new ErrorNegocio('demasiados_intentos', 'Demasiados intentos. Espera 15 minutos.');
    }
  }

  /** Se anota antes de comprobar la clave, para que no sirva probar muchas a la vez. */
  anotar(quien: string, ahora = Date.now()): void {
    if (this.#fallos.size > 10_000) {
      for (const [k, f] of this.#fallos) if (f.hasta <= ahora) this.#fallos.delete(k);
    }
    const f = this.#fallos.get(quien);
    if (f && f.hasta > ahora) f.veces++;
    else this.#fallos.set(quien, { veces: 1, hasta: ahora + VENTANA_MS });
  }

  olvidar(quien: string): void {
    this.#fallos.delete(quien);
  }
}
