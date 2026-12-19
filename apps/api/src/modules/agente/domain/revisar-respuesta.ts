import type { Ficha, LineaLista, RespuestaIA } from '@aswo/contracts';
import { citaExiste, numerosDe } from '../../especificacion/domain/citas.ts';
import { datoDe } from '../../especificacion/domain/ficha.ts';

export interface Contexto {
  paginas: string[];
  ficha: Ficha;
  /** Materiales que la persona ya eligió. */
  lista: LineaLista[];
  /** Lo que la persona ha escrito en la conversación. */
  mensajesPersona: string[];
}

/** Acciones que el agente no puede hacer y por lo tanto no puede decir que hizo. */
const ACCION_FALSA =
  /(?<!\p{L})(?:(?:he|hemos)\s+(?:aprobado|comprado|pagado|enviado|cotizado|confirmado)|aprobé|compré|pagué|envié|coticé|confirmé|aprobamos|compramos|pagamos|enviamos)(?!\p{L})/iu;

/** Referencias a páginas: son citas, no datos de la obra. */
const PAGINAS = /(?<!\p{L})p[áa]g(?:ina)?s?\.?\s*\d+(?:\s*(?:,|y|a|-)\s*\d+)*/giu;

/** Revisa con código lo que las instrucciones piden. Lista vacía = se puede mostrar. */
export function revisarRespuesta(r: RespuestaIA, ctx: Contexto): string[] {
  const errores: string[] = [];

  for (const { pagina, cita } of r.citas) {
    if (!citaExiste(ctx.paginas, pagina, cita)) {
      errores.push(`La cita de la página ${pagina} no está en el documento.`);
    }
  }

  const textos = [
    r.mensaje,
    r.propuesta?.motivo ?? '',
    r.propuesta?.efecto ?? '',
    ...r.materiales.flatMap((m) => [m.nombre, m.busqueda, m.motivo]),
  ];
  if (textos.some((t) => ACCION_FALSA.test(t))) {
    errores.push('No puedes decir que aprobaste, compraste, pagaste, enviaste o confirmaste algo.');
  }

  const grupos = [ctx.ficha.obra, ...ctx.ficha.partidas.map((p) => p.datos)];
  const valores = grupos.flatMap((g) => Object.values(g)).flatMap((d) => ('valor' in d ? [d.valor] : []));
  const conocidos = new Set([
    ...valores.filter((v) => typeof v === 'number'),
    ...ctx.lista.map((l) => l.cantidad),
    ...[
      ...valores.filter((v) => typeof v === 'string'),
      ...ctx.ficha.partidas.map((p) => `${p.codigo} ${p.nombre}`),
      ...ctx.lista.map((l) => l.nombre),
      ...ctx.mensajesPersona,
      ...ctx.paginas,
    ].flatMap(numerosDe),
  ]);
  const valor = r.propuesta?.valor;
  const usados = [
    ...textos.map((t) => t.replace(PAGINAS, '')).flatMap(numerosDe),
    ...r.materiales.flatMap((m) => m.cantidad ?? []),
    ...(typeof valor === 'number' ? [valor] : numerosDe(valor ?? '')),
  ];
  const inventados = [...new Set(usados.filter((n) => !conocidos.has(n)))];
  if (inventados.length) errores.push(`Estos números no tienen respaldo: ${inventados.join(', ')}.`);

  if ((r.tipo === 'propuesta') !== (r.propuesta !== null)) {
    errores.push('"propuesta" debe venir solo cuando el tipo es "propuesta".');
  }
  if ((r.tipo === 'materiales') !== r.materiales.length > 0) {
    errores.push('"materiales" debe traer elementos solo cuando el tipo es "materiales".');
  }
  if (r.propuesta) {
    const actual = datoDe(ctx.ficha, r.propuesta.partida, r.propuesta.campo);
    if (!actual) errores.push(`El campo ${r.propuesta.campo} no existe en esa partida u obra.`);
    else if (r.propuesta.campo === 'materiales' && actual.estado === 'leido') {
      errores.push('El material especificado solo lo cambia arquitectura o ingeniería.');
    }
  }
  return errores;
}
