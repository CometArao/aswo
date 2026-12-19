import type { Ficha } from '@aswo/contracts';

/** Lo que una buena lectura debe sacar de un documento conocido. */
export interface Esperado {
  documento: string;
  /** Partidas que no llevan compra: no deben quedar en la ficha. */
  sinCompra: string[];
  /** Partidas que sí llevan compra: deben quedar en la ficha. */
  conCompra: string[];
  /** Cantidad exacta que dice el documento. */
  cantidades: Record<string, number>;
  /** Expresión que debe aparecer en los materiales de la partida (sin tildes ni mayúsculas). */
  materiales: Record<string, string>;
}

export interface Puntaje {
  nombre: string;
  aciertos: number;
  total: number;
  fallas: string[];
}

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Compara la ficha que salió de la lectura con las respuestas esperadas. */
export function puntuarLectura(ficha: Ficha, e: Esperado): { puntajes: Puntaje[]; total: number } {
  const partida = new Map(ficha.partidas.map((p) => [p.codigo, p]));
  const valor = (codigo: string, campo: 'cantidad' | 'materiales') => {
    const d = partida.get(codigo)?.datos[campo];
    if (!d || d.estado === 'falta') return null;
    return d.estado === 'conflicto' ? d.alternativas.map((a) => a.valor) : [d.valor];
  };
  const contar = (nombre: string, casos: Array<[string, boolean, string]>): Puntaje => ({
    nombre,
    aciertos: casos.filter(([, ok]) => ok).length,
    total: casos.length,
    fallas: casos.filter(([, ok]) => !ok).map(([c, , motivo]) => `${c}: ${motivo}`),
  });
  const puntajes = [
    contar(
      'Partidas con compra que quedaron',
      e.conCompra.map((c) => [c, partida.has(c), 'no quedó en la ficha']),
    ),
    contar(
      'Partidas sin compra que se descartaron',
      e.sinCompra.map((c) => [c, !partida.has(c), 'quedó como compra']),
    ),
    contar(
      'Cantidades del documento',
      Object.entries(e.cantidades).map(([c, n]) => {
        const v = valor(c, 'cantidad');
        return [c, Boolean(v?.includes(n)), v ? `leyó ${v.join(' / ')}, esperaba ${n}` : `sin cantidad, esperaba ${n}`];
      }),
    ),
    contar(
      'Materiales clave',
      Object.entries(e.materiales).map(([c, re]) => {
        const v = valor(c, 'materiales');
        const texto = simple((v ?? []).join(' '));
        return [c, new RegExp(re).test(texto), v ? `«${String(v.join(' / ')).slice(0, 80)}» no tiene /${re}/` : 'sin materiales'];
      }),
    ),
  ];
  const total = puntajes.reduce((s, p) => s + (p.total ? p.aciertos / p.total : 1), 0) / puntajes.length;
  return { puntajes, total };
}
