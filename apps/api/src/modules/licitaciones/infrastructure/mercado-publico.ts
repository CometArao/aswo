import { codigoLicitacion, enlaceFicha, type AdjuntoLicitacion, type VistaLicitacion } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { esCompraAgil, leerAdjuntos, leerCompraAgil } from '../domain/compra-agil.ts';
import { leerFichaPortal, type FichaPortal } from '../domain/ficha-portal.ts';
import { combinarLicitacion, leerOcds, urlFicha } from '../domain/ocds.ts';

const OCDS = 'https://api.mercadopublico.cl/APISOCDS/OCDS/tender';
const COMPRA_AGIL = 'https://api2.mercadopublico.cl/v2/compra-agil';
/** Los adjuntos de una Compra Ágil: el buscador público los lista y entrega sin verificación ni clave. */
const ADJUNTOS_CA = 'https://servicios-compra-agil.mercadopublico.cl/v1/adjuntos-compra-agil';
const MAX_ADJUNTO = 35 * 1024 * 1024;
const FICHA_QS = 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=';
const ESPERA_MS = 25_000;
const VIGENCIA_MS = 30 * 60_000;
const MAX_CACHE = 200;
const MAX_HTML = 3 * 1024 * 1024;
const NAVEGADOR = 'Mozilla/5.0 (compatible; ASWO/1.0; +https://obras.aswo.cl)';

/**
 * Lee licitaciones de Mercado Público: la API OCDS (pública, sin clave) y la ficha pública
 * de la licitación, que trae el detalle de cada ítem, plazos, criterios y documentos.
 * Las Compras Ágiles no están en esa API: van por la suya, que pide un ticket.
 * Solo lectura. Lo leído se guarda media hora para no repetir consultas al portal.
 */
export class MercadoPublico {
  readonly #buscar: typeof fetch;
  readonly #ticket: string | undefined;
  readonly #cache = new Map<string, { hasta: number; vista: VistaLicitacion }>();

  constructor(buscar: typeof fetch = fetch, ticket?: string) {
    this.#buscar = buscar;
    this.#ticket = ticket?.trim() || undefined;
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

    if (esCompraAgil(codigo)) return this.#guardar(codigo, await this.#compraAgil(codigo));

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
    return this.#guardar(codigo, vista);
  }

  #guardar(codigo: string, vista: VistaLicitacion): VistaLicitacion {
    if (this.#cache.size >= MAX_CACHE) this.#cache.delete(this.#cache.keys().next().value!);
    this.#cache.set(codigo, { hasta: Date.now() + VIGENCIA_MS, vista });
    return vista;
  }

  async #compraAgil(codigo: string): Promise<VistaLicitacion> {
    if (!this.#ticket) {
      throw new ErrorNegocio('servicio_externo', `${codigo} es una Compra Ágil. Para traerla falta configurar MP_TICKET en el servidor.`);
    }
    let r: Response;
    let datos: unknown;
    try {
      r = await this.#buscar(`${COMPRA_AGIL}/${encodeURIComponent(codigo)}`, {
        headers: { accept: 'application/json', ticket: this.#ticket },
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      datos = await r.json().catch(() => null);
    } catch {
      throw new ErrorNegocio('servicio_externo', 'Mercado Público no respondió. Intenta de nuevo en un rato.');
    }
    if (r.status === 404) throw new ErrorNegocio('no_existe', `No encontré la Compra Ágil ${codigo} en Mercado Público. Revisa el código.`);
    if (r.status === 401 || r.status === 403) throw new ErrorNegocio('servicio_externo', 'Mercado Público rechazó el ticket del servidor (MP_TICKET).');
    const vista = r.ok ? leerCompraAgil(codigo, datos, new Date().toISOString()) : null;
    if (!vista) throw new ErrorNegocio('servicio_externo', 'Mercado Público no pudo entregar esa Compra Ágil. Intenta de nuevo en un rato.');
    return vista;
  }

  /** La especificación técnica, el itemizado y los planos de una Compra Ágil, con el lugar de la obra donde va cada uno. */
  async adjuntosCompraAgil(entrada: string): Promise<AdjuntoLicitacion[]> {
    const codigo = codigoLicitacion(entrada);
    if (!codigo || !esCompraAgil(codigo)) throw new ErrorNegocio('invalido', 'Solo las Compras Ágiles dejan bajar sus adjuntos directo.');
    let datos: unknown;
    try {
      const r = await this.#buscar(`${ADJUNTOS_CA}/listar/${encodeURIComponent(codigo)}`, {
        headers: { accept: 'application/json', 'user-agent': NAVEGADOR },
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (r.status === 404) return [];
      datos = r.ok ? await r.json().catch(() => null) : null;
    } catch {
      throw new ErrorNegocio('servicio_externo', 'Mercado Público no respondió. Intenta de nuevo en un rato.');
    }
    const adjuntos = leerAdjuntos(datos);
    if (!adjuntos) throw new ErrorNegocio('servicio_externo', 'Mercado Público no entregó los adjuntos. Intenta de nuevo en un rato.');
    // Solo la especificación técnica, el itemizado y los planos: lo demás no arma la lista.
    return adjuntos.filter((a) => a.destino !== 'otro');
  }

  /** Baja un adjunto de la Compra Ágil: solo especificación, itemizado o planos publicados para ese código. */
  async descargarAdjunto(entrada: string, id: string): Promise<{ nombre: string; tipo: string; datos: Uint8Array }> {
    const adjunto = (await this.adjuntosCompraAgil(entrada)).find((a) => a.id.toLowerCase() === id.toLowerCase());
    if (!adjunto) throw new ErrorNegocio('no_existe', 'Ese archivo no está publicado en la Compra Ágil.');
    let r: Response;
    let datos: Uint8Array;
    try {
      r = await this.#buscar(`${ADJUNTOS_CA}/descargar/${encodeURIComponent(adjunto.id)}`, {
        headers: { 'user-agent': NAVEGADOR },
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      });
      if (Number(r.headers.get('content-length') ?? 0) > MAX_ADJUNTO) throw new RangeError('grande');
      datos = new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (e instanceof RangeError) throw new ErrorNegocio('invalido', `${adjunto.nombre} pesa más de 35 MB: bájalo desde el portal.`);
      throw new ErrorNegocio('servicio_externo', 'Mercado Público no respondió. Intenta de nuevo en un rato.');
    }
    if (!r.ok || !datos.length) throw new ErrorNegocio('servicio_externo', `Mercado Público no entregó ${adjunto.nombre}.`);
    if (datos.length > MAX_ADJUNTO) throw new ErrorNegocio('invalido', `${adjunto.nombre} pesa más de 35 MB: bájalo desde el portal.`);
    return { nombre: adjunto.nombre, tipo: r.headers.get('content-type') || 'application/octet-stream', datos };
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
