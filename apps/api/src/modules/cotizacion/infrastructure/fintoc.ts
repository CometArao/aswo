import { z } from 'zod';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import type { EstadoCobro, Pasarela } from '../application/cotizaciones.ts';

const ESPERA_MS = 15_000;

const Sesion = z.object({
  id: z.string().min(1),
  mode: z.string().optional(),
  status: z.string().optional(),
  redirect_url: z.url().nullish(),
  payment_resource: z
    .object({ payment_intent: z.object({ status: z.string().nullish() }).nullish() })
    .nullish()
    .catch(null),
});

/**
 * Página de pago de Fintoc, la misma API que usa ASWO. Solo con clave de prueba: el dinero de un
 * pago real llegaría a la cuenta de la clave y no a la del proveedor.
 */
export class Fintoc implements Pasarela {
  readonly #clave: string;
  readonly #url: string;

  private constructor(clave: string, url: string) {
    this.#clave = clave;
    this.#url = url;
  }

  /** undefined = sin pago en línea. */
  static desde({ clave, url }: { clave: string | undefined; url?: string | undefined }): Fintoc | undefined {
    if (!clave) return undefined;
    if (!clave.startsWith('sk_test_')) {
      console.warn('Fintoc: solo se aceptan claves de prueba (sk_test_). El pago en línea queda apagado.');
      return undefined;
    }
    return new Fintoc(clave, (url || 'https://api.fintoc.com').replace(/\/+$/, ''));
  }

  async crear(c: { monto: number; compra: string; vuelta: string }): Promise<{ id: string; url: string }> {
    const s = await this.#pedir('POST', '/v2/checkout_sessions', {
      amount: c.monto,
      currency: 'CLP',
      success_url: c.vuelta,
      cancel_url: c.vuelta,
      metadata: { compra: c.compra },
    });
    if (!s.redirect_url || (s.mode && s.mode !== 'test')) throw fallo();
    return { id: s.id, url: s.redirect_url };
  }

  /** Que la página termine no basta: manda el estado del pago. */
  async estado(id: string): Promise<EstadoCobro> {
    const s = await this.#pedir('GET', `/v2/checkout_sessions/${encodeURIComponent(id)}`);
    const pago = s.payment_resource?.payment_intent?.status;
    if (pago === 'succeeded') return 'pagado';
    return pago === 'failed' || pago === 'rejected' || s.status === 'expired' ? 'fallido' : 'pendiente';
  }

  async #pedir(metodo: 'GET' | 'POST', ruta: string, cuerpo?: object) {
    try {
      const r = await fetch(this.#url + ruta, {
        method: metodo,
        headers: { authorization: this.#clave, 'content-type': 'application/json' },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!r.ok) throw new Error(`estado ${r.status}`);
      return Sesion.parse(await r.json());
    } catch (e) {
      console.warn('Fintoc:', metodo, e instanceof Error ? e.message.slice(0, 200) : e);
      throw fallo();
    }
  }
}

const fallo = () => new ErrorNegocio('servicio_externo', 'Fintoc no respondió. Intenta de nuevo o paga por transferencia.');
