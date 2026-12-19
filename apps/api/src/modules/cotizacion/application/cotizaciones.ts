import type {
  Comparacion,
  Cotizacion,
  PedirCotizacion,
  Proveedor,
  Usuario,
  VistaCotizaciones,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import type { Obras } from '../../especificacion/application/obras.ts';
import { cotizables } from '../domain/cotizables.ts';

const MAX_ITEMS = 300;

export type Solicitud = Omit<PedirCotizacion, 'id' | 'partidas'> & Pick<Cotizacion, 'items'> & { obra: string };

/** ASWO no confirmó si recibió la solicitud: repetirla podría enviarla dos veces. */
export class EnvioIncierto extends Error {}

/** Puerto hacia el backend de ASWO. */
export interface Aswo {
  proveedores(): Promise<Proveedor[]>;
  pedir(solicitud: Solicitud): Promise<string>;
  comparar(aswoId: string): Promise<Comparacion>;
}

export interface CotizacionGuardada extends Cotizacion {
  empresaId: string;
  obraId: string;
  aswoId: string | null;
}

export interface RepositorioCotizaciones {
  /** false = ya existía. */
  crear(c: CotizacionGuardada): Promise<boolean>;
  terminar(id: string, fin: { aswoId: string } | { error: string }): Promise<void>;
  listar(empresaId: string, obraId: string): Promise<CotizacionGuardada[]>;
  buscar(empresaId: string, id: string): Promise<CotizacionGuardada | null>;
  /** Cierra los envíos que quedaron a medias al apagar el servidor. */
  cortarEnvios(motivo: string): Promise<void>;
}

export const INCIERTO = 'No sabemos si ASWO recibió la solicitud. Revísalo en ASWO antes de enviar otra.';

export class Cotizaciones {
  readonly #repo: RepositorioCotizaciones;
  readonly #aswo: Aswo;
  readonly #obras: Pick<Obras, 'ver'>;

  constructor(repo: RepositorioCotizaciones, aswo: Aswo, obras: Pick<Obras, 'ver'>) {
    this.#repo = repo;
    this.#aswo = aswo;
    this.#obras = obras;
  }

  proveedores(): Promise<Proveedor[]> {
    return this.#aswo.proveedores();
  }

  async listar(quien: Usuario, obraId: string): Promise<VistaCotizaciones> {
    const obra = await this.#obras.ver(quien, obraId);
    return {
      partidas: cotizables(obra),
      cotizaciones: (await this.#repo.listar(quien.empresa.id, obraId)).map(publica),
    };
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async pedir(quien: Usuario, obraId: string, p: PedirCotizacion): Promise<Cotizacion> {
    const obra = await this.#obras.ver(quien, obraId);
    const partidas = cotizables(obra);
    const items = p.partidas.flatMap(({ partida, huella }) => {
      const actual = partidas.find((x) => x.partida === partida);
      if (!actual) throw new ErrorNegocio('no_existe', `No existe la partida ${partida}.`);
      if (actual.impedimento) throw new ErrorNegocio('invalido', `${partida}: ${actual.impedimento}`);
      if (actual.huella !== huella) {
        throw new ErrorNegocio('ocupado', `La partida ${partida} cambió. Revísala antes de enviar.`);
      }
      return actual.items;
    });
    if (items.length > MAX_ITEMS) throw new ErrorNegocio('invalido', `Máximo ${MAX_ITEMS} materiales por solicitud.`);

    const disponibles = await this.#aswo.proveedores();
    const proveedores = p.proveedores.map((id) => {
      const x = disponibles.find((d) => d.id === id);
      if (!x) throw new ErrorNegocio('invalido', 'Un proveedor ya no está disponible. Actualiza la lista.');
      return { id, nombre: x.nombre, practica: x.practica };
    });

    const guardada: CotizacionGuardada = {
      id: p.id,
      empresaId: quien.empresa.id,
      obraId,
      aswoId: null,
      estado: 'enviando',
      error: null,
      creada: new Date().toISOString(),
      creadaPor: quien.nombre,
      items,
      proveedores,
    };
    // Se guarda antes de enviar: si algo se corta, queda registro del intento.
    if (!(await this.#repo.crear(guardada))) throw new ErrorNegocio('repetido', 'Esta solicitud ya se envió.');
    let aswoId: string;
    try {
      aswoId = await this.#aswo.pedir({ ...p, obra: obra.nombre, items });
    } catch (e) {
      const error = e instanceof ErrorNegocio ? e.message : INCIERTO;
      if (!(e instanceof ErrorNegocio || e instanceof EnvioIncierto)) console.error('Falló el envío', p.id, e);
      await this.#repo.terminar(p.id, { error });
      return publica({ ...guardada, estado: 'error', error });
    }
    await this.#repo.terminar(p.id, { aswoId });
    return publica({ ...guardada, estado: 'enviada', aswoId });
  }

  async comparar(quien: Usuario, id: string): Promise<Comparacion> {
    const c = await this.#repo.buscar(quien.empresa.id, id);
    if (!c) throw new ErrorNegocio('no_existe', 'La cotización no existe.');
    if (!c.aswoId) throw new ErrorNegocio('invalido', 'Esta solicitud no se envió.');
    return this.#aswo.comparar(c.aswoId);
  }
}

const publica = ({ empresaId: _e, obraId: _o, aswoId: _a, ...c }: CotizacionGuardada): Cotizacion => c;
