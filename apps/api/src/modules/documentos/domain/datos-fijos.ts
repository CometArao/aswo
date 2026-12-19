import type { LecturaIA } from '@aswo/contracts';
import type { PartidaChunk } from './chunker.ts';
import { citar, type Linea } from './lineas.ts';

type DatoPartida = LecturaIA['partidas'][number]['datos'][number];

const EQUIVALENTE = /\b(o|y\/o)\s+(su\s+)?(equivalente|similar|superior)\b|equivalente t[eé]cnico/i;
const RESPALDO = /\b(certificad[oa]s?|ficha t[eé]cnica|memoria de c[aá]lculo|ensayos?|prototipo)\b/i;
const SUMINISTRA = /contratista\s+(deber[aá]\s+)?(proveer|suministrar)([aá])?\b/i;

/** Quién pone los materiales suele decirse una vez para toda la obra. */
export function suministroGeneral(lineas: Linea[]): DatoPartida | null {
  const i = lineas.findIndex((l) => SUMINISTRA.test(l.texto));
  const cita = i < 0 ? null : citar(lineas, i, '');
  return cita && /material/i.test(cita.cita)
    ? { campo: 'quien_suministra', valor: 'Contratista', unidad: null, ...cita }
    : null;
}

/** Datos que se reconocen por su redacción: no hace falta pedírselos a la IA. */
export function datosFijos(p: PartidaChunk, lineas: Linea[]): DatoPartida[] {
  const buscar = (campo: DatoPartida['campo'], patron: RegExp, valor: (linea: string) => string): DatoPartida[] => {
    for (let i = p.desde; i <= p.hasta; i++) {
      const texto = lineas[i]?.texto ?? '';
      const cita = patron.test(texto) ? citar(lineas, i, '') : null;
      if (cita) return [{ campo, valor: valor(cita.cita), unidad: null, ...cita }];
    }
    return [];
  };
  return [
    ...buscar('variacion', EQUIVALENTE, () => 'Acepta un equivalente técnico'),
    ...buscar('respaldo', RESPALDO, (c) => c.slice(0, 300)),
  ];
}
