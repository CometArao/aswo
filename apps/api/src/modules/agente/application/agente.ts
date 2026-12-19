import { LecturaIA, RespuestaIA, type Avance, type Ficha } from '@aswo/contracts';
import { REGLAS_CONVERSACION, REGLAS_LECTURA } from '../domain/reglas.ts';
import { revisarRespuesta } from '../domain/revisar-respuesta.ts';
import type { ModeloIA, Turno } from './modelo-ia.ts';
import { pedirJson } from './pedir-json.ts';

const documento = (paginas: string[]) =>
  paginas.length === 0
    ? '<documento>La obra no tiene documento.</documento>'
    : `<documento>\n${paginas.map((p, i) => `[Página ${i + 1}]\n${p}`).join('\n\n')}\n</documento>`;

/** Turnos que se recuerdan; la ficha ya resume lo anterior. */
const MEMORIA = 12;

export class Agente {
  readonly #ia: ModeloIA;

  constructor(ia: ModeloIA) {
    this.#ia = ia;
  }

  leer(sesion: string, paginas: string[]): Promise<LecturaIA> {
    return pedirJson(this.#ia, {
      sesion,
      nombre: 'lectura',
      instrucciones: REGLAS_LECTURA,
      turnos: [{ rol: 'persona', texto: documento(paginas) }],
      formato: LecturaIA,
    });
  }

  conversar(
    sesion: string,
    obra: { paginas: string[]; ficha: Ficha; avance: Avance; turnos: Turno[] },
  ): Promise<RespuestaIA> {
    const contexto = [
      documento(obra.paginas),
      `<ficha>\n${JSON.stringify(obra.ficha)}\n</ficha>`,
      `<pendientes>\n${JSON.stringify(obra.avance)}\n</pendientes>`,
    ].join('\n\n');
    const mensajesPersona = obra.turnos.filter((t) => t.rol === 'persona').map((t) => t.texto);
    return pedirJson(
      this.#ia,
      {
        sesion,
        nombre: 'respuesta',
        instrucciones: REGLAS_CONVERSACION,
        turnos: [{ rol: 'persona', texto: contexto }, ...obra.turnos.slice(-MEMORIA)],
        formato: RespuestaIA,
      },
      (r) => revisarRespuesta(r, { paginas: obra.paginas, ficha: obra.ficha, mensajesPersona }),
    );
  }
}
