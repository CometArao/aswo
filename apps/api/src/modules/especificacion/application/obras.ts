import { randomUUID } from 'node:crypto';
import type { Avance, Decision, Ficha, Propuesta } from '@aswo/contracts';
import type { Agente } from '../../agente/application/agente.ts';
import type { Turno } from '../../agente/application/modelo-ia.ts';
import { armarFicha, confirmar, evaluar } from '../domain/ficha.ts';

export interface Obra {
  id: string;
  paginas: string[];
  ficha: Ficha;
  descartes: string[];
  turnos: Turno[];
  propuestas: Propuesta[];
}

/** Puerto: hoy en memoria, después en Postgres. */
export interface RepositorioObras {
  buscar(id: string): Promise<Obra | null>;
  guardar(obra: Obra): Promise<void>;
}

export interface VistaFicha {
  id: string;
  ficha: Ficha;
  avance: Avance;
  propuestas: Propuesta[];
  /** Datos que la IA informó y no se pudieron comprobar. */
  descartes: string[];
}

type CodigoError = 'no_existe' | 'invalido' | 'ya_respondida';

/** Regla de negocio incumplida; `codigo` lo traduce la capa HTTP. */
export class ErrorObra extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
  }
}

type LeerPdf = (archivo: Uint8Array) => Promise<string[]>;

const ESTADO_DE = { aceptar: 'aceptada', rechazar: 'rechazada', pedir_cambios: 'con_cambios' } as const;

export class Obras {
  readonly #repo: RepositorioObras;
  readonly #agente: Agente;
  readonly #leerPdf: LeerPdf;

  constructor(repo: RepositorioObras, agente: Agente, leerPdf: LeerPdf) {
    this.#repo = repo;
    this.#agente = agente;
    this.#leerPdf = leerPdf;
  }

  async crear(archivo: Uint8Array): Promise<VistaFicha> {
    const paginas = await this.#leerPdf(archivo).catch(() => {
      throw new ErrorObra('invalido', 'No se pudo abrir el PDF.');
    });
    if (!paginas.some((p) => p.trim())) {
      throw new ErrorObra('invalido', 'El PDF no tiene texto; puede ser un documento escaneado.');
    }
    const id = randomUUID();
    const { ficha, descartes } = armarFicha(paginas, await this.#agente.leer(id, paginas));
    const obra: Obra = { id, paginas, ficha, descartes, turnos: [], propuestas: [] };
    await this.#repo.guardar(obra);
    return this.#vista(obra);
  }

  async ver(id: string): Promise<VistaFicha> {
    return this.#vista(await this.#obtener(id));
  }

  async conversar(id: string, mensaje: string) {
    const obra = await this.#obtener(id);
    const pregunta: Turno = { rol: 'persona', texto: mensaje };
    const r = await this.#agente.conversar(id, {
      paginas: obra.paginas,
      ficha: obra.ficha,
      avance: evaluar(obra.ficha),
      turnos: [...obra.turnos, pregunta],
    });
    const propuesta: Propuesta | null = r.propuesta
      ? { id: randomUUID(), ...r.propuesta, estado: 'pendiente', comentario: null }
      : null;
    // Se vuelve a leer: mientras la IA respondía pudo aceptarse otra propuesta.
    const actual = await this.#obtener(id);
    await this.#repo.guardar({
      ...actual,
      turnos: [...actual.turnos, pregunta, { rol: 'agente', texto: JSON.stringify(r) }],
      propuestas: propuesta ? [...actual.propuestas, propuesta] : actual.propuestas,
    });
    return { tipo: r.tipo, mensaje: r.mensaje, citas: r.citas, propuesta };
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async responder(id: string, propuestaId: string, d: Decision): Promise<VistaFicha> {
    const obra = await this.#obtener(id);
    const p = obra.propuestas.find((x) => x.id === propuestaId);
    if (!p) throw new ErrorObra('no_existe', 'La propuesta no existe.');
    if (p.estado !== 'pendiente') throw new ErrorObra('ya_respondida', 'Esta propuesta ya fue respondida.');

    const estado = ESTADO_DE[d.decision];
    const comentario = d.decision === 'pedir_cambios' ? d.comentario : null;
    const nueva: Obra = {
      ...obra,
      ficha:
        d.decision === 'aceptar'
          ? confirmar(obra.ficha, p.partida, p.campo, { valor: p.valor, unidad: p.unidad }, new Date().toISOString())
          : obra.ficha,
      propuestas: obra.propuestas.map((x) => (x.id === p.id ? { ...x, estado, comentario } : x)),
      turnos: [
        ...obra.turnos,
        { rol: 'persona', texto: `Propuesta para ${p.campo}: ${estado}.${comentario ? ` Pido: ${comentario}` : ''}` },
      ],
    };
    await this.#repo.guardar(nueva);
    return this.#vista(nueva);
  }

  async #obtener(id: string): Promise<Obra> {
    const obra = await this.#repo.buscar(id);
    if (!obra) throw new ErrorObra('no_existe', 'La obra no existe.');
    return obra;
  }

  #vista({ id, ficha, propuestas, descartes }: Obra): VistaFicha {
    return { id, ficha, avance: evaluar(ficha), propuestas, descartes };
  }
}
