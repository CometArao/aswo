import { z } from 'zod';
import { ErrorIA, type ModeloIA, type Solicitud } from './modelo-ia.ts';

const INTENTOS = 2;

function leer<T>(texto: string, formato: Solicitud<T>['formato']): { valor: T } | { errores: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(texto.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { errores: ['La respuesta no es un JSON válido.'] };
  }
  const r = formato.safeParse(json);
  return r.success ? { valor: r.data } : { errores: [z.prettifyError(r.error)] };
}

/**
 * Pide una respuesta, la valida y, si falla, devuelve los errores a la IA para
 * que corrija una vez. Nunca entrega una respuesta que no pasó la revisión.
 */
export async function pedirJson<T>(
  ia: ModeloIA,
  solicitud: Solicitud<T>,
  revisar: (valor: T) => string[] = () => [],
): Promise<T> {
  let turnos = solicitud.turnos;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    const texto = await ia.completar({ ...solicitud, turnos });
    const r = leer(texto, solicitud.formato);
    const errores = 'valor' in r ? revisar(r.valor) : r.errores;
    if ('valor' in r && !errores.length) return r.valor;
    turnos = [
      ...solicitud.turnos,
      { rol: 'agente', texto },
      {
        rol: 'persona',
        texto: `Revisión automática. Corrige y responde de nuevo solo con el JSON:\n${errores.join('\n')}`,
      },
    ];
  }
  throw new ErrorIA('La IA no entregó una respuesta confiable. Intenta de nuevo.');
}
