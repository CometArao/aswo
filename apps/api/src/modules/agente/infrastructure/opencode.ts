import { z } from 'zod';
import { ErrorIA, type ModeloIA, type Solicitud } from '../application/modelo-ia.ts';

export interface ConfigOpenCode {
  clave: string | undefined;
  url?: string | undefined;
  modelo?: string | undefined;
  buscar?: typeof fetch;
}

const Respuesta = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }),
      }),
    )
    .min(1),
});

const ESPERA_MS = 180_000;

/** Fallas pasajeras: se espera un momento y se intenta una vez más. */
const PASAJERAS = new Set([429, 502, 503, 504]);
const PAUSA_MS = 1500;

/** DeepSeek razona por defecto, y en nivel alto. Otros modelos no conocen esta opción. */
export const sinRazonar = (modelo: string) => (/deepseek/i.test(modelo) ? { thinking: { type: 'disabled' } } : {});

const MOTIVOS: Record<number, string> = {
  401: 'La clave de OpenCode no es válida.',
  402: 'La cuenta de OpenCode no tiene saldo o plan activo.',
  403: 'La cuenta de OpenCode no tiene acceso a este modelo.',
  404: 'El modelo configurado no existe en OpenCode.',
  429: 'Se alcanzó el límite de uso de OpenCode. Intenta más tarde.',
};

/** Adaptador de OpenCode Go, por su API compatible con OpenAI. */
export class OpenCode implements ModeloIA {
  readonly #config: ConfigOpenCode;

  constructor(config: ConfigOpenCode) {
    this.#config = config;
  }

  async completar<T>(s: Solicitud<T>): Promise<string> {
    const { clave, buscar = fetch } = this.#config;
    if (!clave) throw new ErrorIA('Falta configurar OPENCODE_API_KEY en el servidor.');
    const url = this.#config.url || 'https://opencode.ai/inference/go/openai/v1';

    const modelo = this.#config.modelo || 'deepseek-v4.1-flash';
    const llamar = () =>
      buscar(`${url}/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${clave}`,
          'content-type': 'application/json',
          // OpenCode pide que cada cliente se identifique y mantenga su sesión.
          'user-agent': 'aswo-agente-abastecimiento/0.1',
          'x-opencode-session': s.sesion,
        },
        body: JSON.stringify({
          model: modelo,
          ...(s.directo ? sinRazonar(modelo) : {}),
          temperature: 0,
          messages: [
            { role: 'system', content: s.instrucciones },
            ...s.turnos.map((t) => ({ role: t.rol === 'persona' ? 'user' : 'assistant', content: t.texto })),
          ],
          response_format: {
            type: 'json_schema',
            json_schema: { name: s.nombre, strict: true, schema: z.toJSONSchema(s.formato) },
          },
        }),
        signal: AbortSignal.timeout(s.esperaMs ?? ESPERA_MS),
      });

    let respuesta: Response;
    try {
      respuesta = await llamar();
      if (s.directo && PASAJERAS.has(respuesta.status)) {
        await new Promise((listo) => setTimeout(listo, PAUSA_MS));
        respuesta = await llamar();
      }
    } catch {
      throw new ErrorIA('No se pudo conectar con OpenCode.');
    }
    if (!respuesta.ok) {
      throw new ErrorIA(MOTIVOS[respuesta.status] ?? `OpenCode respondió con el error ${respuesta.status}.`);
    }
    const datos = Respuesta.safeParse(await respuesta.json().catch(() => null));
    const opcion = datos.data?.choices[0];
    if (opcion?.finish_reason === 'length') {
      throw new ErrorIA('La respuesta de la IA quedó cortada. El documento puede ser muy largo.');
    }
    if (!opcion?.message.content) throw new ErrorIA('OpenCode no devolvió contenido.');
    return opcion.message.content;
  }
}
