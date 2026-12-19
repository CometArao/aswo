import { codigoLicitacion, enlaceFicha, type VistaLicitacion } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { leerFichaPortal, type FichaPortal } from '../domain/ficha-portal.ts';
import { combinarLicitacion, leerOcds, urlFicha } from '../domain/ocds.ts';

const OCDS = 'https://api.mercadopublico.cl/APISOCDS/OCDS/tender';
const FICHA_QS = 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=';
const ESPERA_MS = 25_000;
const VIGENCIA_MS = 30 * 60_000;
const MAX_CACHE = 200;
const MAX_HTML = 3 * 1024 * 1024;
const NAVEGADOR = 'Mozilla/5.0 (compatible; ASWO/1.0; +https://obras.aswo.cl)';

/**
 * Lee licitaciones de Mercado Público: la API OCDS (pública, sin clave) y la ficha pública
 * de la licitación, que trae el detalle de cada ítem, plazos, criterios y documentos.
 * Solo lectura. Lo leído se guarda media hora para no repetir consultas al portal.
 */
export class MercadoPublico {
  readonly #buscar: typeof fetch;
  readonly #cache = new Map<string, { hasta: number; vista: VistaLicitacion }>();

  constructor(buscar: typeof fetch = fetch) {
    this.#buscar = buscar;
  }

  /** Acepta el código, un enlace que lo contenga o el enlace «?qs=…» de la ficha. */
  async licitacion(entrada: string): Promise<VistaLicitacion> {
    let codigo = codigoLicitacion(entrada);
    let ficha: FichaPortal | null = null;
    if (!codigo) {
      const qs = enlaceFicha(entrada);
      if (!qs) throw new ErrorNegocio('invalido', 'Pega un código como 1393093-128-LE26, o el enlace de la licitación en Mercado Público.');
      ficha = await this.#ficha(`${FICHA_QS}${encodeURIComponent(qs)}`);
      codigo = ficha?.codigo ? codigoLicitacion(ficha.codigo) : null;
      if (!codigo) throw new ErrorNegocio('no_existe', 'No pude abrir esa licitación en Mercado Público. Prueba pegando su código, como 1393093-128-LE26.');
    }
    const guardada = this.#cache.get(codigo);
    if (guardada && guardada.hasta > Date.now()) return guardada.vista;

    const [api, leida] = await Promise.all([this.#api(codigo), ficha ? Promise.resolve(ficha) : this.#ficha(urlFicha(codigo))]);
    const ahora = new Date().toISOString();
    const vista = combinarLicitacion(codigo, api.vista, leida, ahora);
    if (!vista) {
      if (api.caido && !leida) throw new ErrorNegocio('servicio_externo', 'Mercado Público no respondió. Intenta de nuevo en un rato.');
      throw new ErrorNegocio(
        'no_existe',
        `No encontré la licitación ${codigo} en Mercado Público. Revisa el código; las recién publicadas pueden tardar un día en aparecer.`,
      );
    }
    if (this.#cache.size >= MAX_CACHE) this.#cache.delete(this.#cache.keys().next().value!);
    this.#cache.set(codigo, { hasta: Date.now() + VIGENCIA_MS, vista });
    return vista;
  }

  async #api(codigo: string): Promise<{ vista: VistaLicitacion | null; caido: boolean }> {
    try {
      const r = await this.#buscar(`${OCDS}/${encodeURIComponent(codigo)}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (r.status === 404) return { vista: null, caido: false };
      if (!r.ok) return { vista: null, caido: true };
      return { vista: leerOcds(codigo, await r.json().catch(() => null), new Date().toISOString()), caido: false };
    } catch {
      return { vista: null, caido: true };
    }
  }

  /** La ficha pública es un complemento: si no responde, queda lo de la API. */
  async #ficha(url: string): Promise<FichaPortal | null> {
    try {
      const r = await this.#buscar(url, {
        headers: { accept: 'text/html', 'user-agent': NAVEGADOR },
        redirect: 'follow',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!r.ok) return null;
      // Solo se sigue dentro del portal.
      if (r.url && !/^https:\/\/www\.mercadopublico\.cl\//.test(r.url)) return null;
      const html = (await r.text()).slice(0, MAX_HTML);
      const ficha = leerFichaPortal(html);
      return ficha.nombre ? ficha : null;
    } catch {
      return null;
    }
  }
}
