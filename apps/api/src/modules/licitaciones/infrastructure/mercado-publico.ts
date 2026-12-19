import { codigoLicitacion, type VistaLicitacion } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { leerOcds } from '../domain/ocds.ts';

const OCDS = 'https://api.mercadopublico.cl/APISOCDS/OCDS/tender';
const ESPERA_MS = 25_000;
const VIGENCIA_MS = 30 * 60_000;
const MAX_CACHE = 200;

/**
 * Lee licitaciones de la API OCDS de Mercado Público (pública, sin clave). Solo lectura.
 * Las respuestas se guardan media hora para no repetir consultas al portal.
 */
export class MercadoPublico {
  readonly #buscar: typeof fetch;
  readonly #cache = new Map<string, { hasta: number; vista: VistaLicitacion }>();

  constructor(buscar: typeof fetch = fetch) {
    this.#buscar = buscar;
  }

  async licitacion(entrada: string): Promise<VistaLicitacion> {
    const codigo = codigoLicitacion(entrada);
    if (!codigo) throw new ErrorNegocio('invalido', 'Ese no parece un código de licitación. Debe ser como 1393093-128-LE26.');
    const guardada = this.#cache.get(codigo);
    if (guardada && guardada.hasta > Date.now()) return guardada.vista;

    let respuesta: Response;
    try {
      respuesta = await this.#buscar(`${OCDS}/${encodeURIComponent(codigo)}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch {
      throw new ErrorNegocio('servicio_externo', 'Mercado Público no respondió. Intenta de nuevo en un rato.');
    }
    if (respuesta.status === 404) throw this.#noEsta(codigo);
    if (!respuesta.ok) throw new ErrorNegocio('servicio_externo', `Mercado Público respondió con un error (${respuesta.status}).`);
    const cuerpo: unknown = await respuesta.json().catch(() => null);
    const vista = leerOcds(codigo, cuerpo, new Date().toISOString());
    if (!vista) throw this.#noEsta(codigo);

    if (this.#cache.size >= MAX_CACHE) this.#cache.delete(this.#cache.keys().next().value!);
    this.#cache.set(codigo, { hasta: Date.now() + VIGENCIA_MS, vista });
    return vista;
  }

  #noEsta(codigo: string) {
    return new ErrorNegocio(
      'no_existe',
      `No encontré la licitación ${codigo} en Mercado Público. Revisa el código; las recién publicadas pueden tardar un día en aparecer.`,
    );
  }
}
