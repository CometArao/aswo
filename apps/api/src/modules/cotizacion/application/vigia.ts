import { ultimoEnvio, type Panel } from '@aswo/contracts';
import { hoyEnChile } from '../../../shared/hoy.ts';
import { consejo, hechosDeCompra, hechosDeOfertas, type Hecho } from '../domain/novedades.ts';
import { evaluar } from '../domain/recomendar.ts';
import { conAlertaCuenta, sinPagosInformados, type Aswo, type CotizacionVigilada, type RepositorioCotizaciones } from './cotizaciones.ts';

type Avisar = (empresaId: string, obraId: string, aviso: { texto: string; panel: Panel }) => Promise<void>;

type Repo = Pick<RepositorioCotizaciones, 'abiertas' | 'anotarAvisos' | 'olvidarAvisos' | 'cuentas' | 'guardarCuenta'>;

const CADA_MS = 30_000;
/** Con una orden esperando que el proveedor la acepte o suba la factura, se mira seguido para avisar al tiro. */
const ESPERANDO_MS = 4_000;

/**
 * El agente trabajando sin que nadie tenga la app abierta: revisa los pedidos en curso y escribe
 * en la conversación cuando hay algo que decidir. Solo mira y avisa: no aprueba, compra ni paga.
 */
export class Vigia {
  readonly #repo: Repo;
  readonly #aswo: Pick<Aswo, 'comparar' | 'estadoOrden'>;
  readonly #avisar: Avisar;
  /** Confirma un pago en línea aunque la persona haya cerrado la página. */
  readonly #conciliar: (c: CotizacionVigilada) => Promise<void>;
  #reloj: NodeJS.Timeout | undefined;
  #detenido = true;

  constructor(
    repo: Repo,
    aswo: Pick<Aswo, 'comparar' | 'estadoOrden'>,
    avisar: Avisar,
    conciliar: (c: CotizacionVigilada) => Promise<void> = async () => {},
  ) {
    this.#conciliar = conciliar;
    this.#repo = repo;
    this.#aswo = aswo;
    this.#avisar = avisar;
  }

  partir(): void {
    this.#detenido = false;
    const ronda = async () => {
      const esperando = await this.revisar().catch((e: unknown) => {
        console.error('Vigía:', e instanceof Error ? e.message : e);
        return false;
      });
      if (!this.#detenido) this.#reloj = setTimeout(() => void ronda(), esperando ? ESPERANDO_MS : CADA_MS).unref();
    };
    this.#reloj = setTimeout(() => void ronda(), CADA_MS).unref();
  }

  detener(): void {
    this.#detenido = true;
    clearTimeout(this.#reloj);
  }

  /**
   * Una ronda. Va de a una obra para no llenar de consultas a ASWO. true si alguna orden espera
   * que el proveedor la acepte o suba la factura: entonces la próxima ronda va antes.
   */
  async revisar(): Promise<boolean> {
    const porObra = new Map<string, CotizacionVigilada[]>();
    for (const c of await this.#repo.abiertas()) porObra.set(c.obraId!, [...(porObra.get(c.obraId!) ?? []), c]);
    let esperando = false;
    for (const [obra, cotizaciones] of porObra) {
      try {
        if (await this.#revisarObra(obra, ultimoEnvio(cotizaciones))) esperando = true;
      } catch (e) {
        console.warn('Vigía: no se pudo revisar la obra', obra, e instanceof Error ? e.message : e);
      }
    }
    return esperando;
  }

  /** true si la orden de esa obra todavía espera la aceptación o la factura del proveedor. */
  async #revisarObra(obra: string, envio: CotizacionVigilada[]): Promise<boolean> {
    const hoy = hoyEnChile();
    const hechos: Hecho[] = [];
    let esperando = false;
    const comprada = envio.find((c) => c.compra);
    if (comprada?.compra?.enviada) {
      await this.#conciliar(comprada).catch((e: unknown) =>
        console.warn('Vigía: no se pudo confirmar el pago', comprada.id, e instanceof Error ? e.message : e),
      );
      const { compra } = comprada;
      const orden = await conAlertaCuenta(
        this.#repo,
        comprada.empresaId,
        compra,
        sinPagosInformados(await this.#aswo.estadoOrden(comprada.aswoId!), compra),
      );
      hechos.push(...hechosDeCompra({ ...comprada, compra }, orden, hoy, Date.now()));
      esperando = orden.estado === 'enviada' || (orden.estado === 'aceptada' && !orden.factura);
    }
    // Comprado todo, lo que respondan los demás ya no importa. Si faltó algo, sirve para completarlo.
    const buscando = comprada && !comprada.compra!.oferta.faltan.length ? [] : envio.filter((c) => !c.compra);
    const respuestas = [];
    for (const c of buscando) {
      const cuadro = await this.#aswo.comparar(c.aswoId!);
      respuestas.push({
        cotizacion: c,
        comparacion: evaluar(cuadro, c, hoy),
        avisados: c.avisos ?? [],
      });
    }
    hechos.push(...hechosDeOfertas(respuestas, hoy, Date.now()));

    const nuevos: Hecho[] = [];
    for (const c of envio) {
      const suyos = hechos.filter((h) => h.cotizacion === c.id && !c.avisos?.includes(h.clave));
      // Se anota antes de avisar: con dos servidores andando, avisa uno solo.
      const anotado = (suyos.length || !c.avisos) && (await this.#repo.anotarAvisos(c.id, suyos.map((h) => h.clave)));
      // De una cotización anterior a los avisos no se cuenta lo que ya pasó.
      if (anotado && c.avisos) nuevos.push(...suyos);
    }
    if (!nuevos.length) return esperando;
    const cierre = nuevos.some((h) => h.clave.startsWith('oferta:')) ? consejo(respuestas) : null;
    const texto = [...nuevos.map((h) => h.texto), ...(cierre ? [cierre] : [])].join('\n');
    try {
      await this.#avisar(envio[0]!.empresaId, obra, { texto, panel: nuevos.at(-1)!.panel });
    } catch (e) {
      // No llegó a la conversación: se intenta en la próxima ronda.
      for (const h of nuevos) await this.#repo.olvidarAvisos(h.cotizacion, [h.clave]);
      throw e;
    }
    return esperando;
  }
}
