import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  CLAVES_OBRA,
  CLAVES_PARTIDA,
  NIVELES,
  type Alternativa,
  type Avance,
  type Campo,
  type CampoObra,
  type CampoPartida,
  type Dato,
  type Ficha,
  type LecturaIA,
  type Partida,
  type Pendiente,
  comunaEn,
} from '@aswo/contracts';
import { citaExiste, numerosEscritos } from './citas.ts';

type DatoIA = LecturaIA['obra'][number] | LecturaIA['partidas'][number]['datos'][number];

const vacios = <K extends string>(claves: readonly K[]) =>
  Object.fromEntries(claves.map((c) => [c, { estado: 'falta' }])) as Record<K, Dato>;

const iguales = (a: Alternativa, b: Alternativa) =>
  String(a.valor).trim().toLowerCase() === String(b.valor).trim().toLowerCase() &&
  (a.unidad ?? '').toLowerCase() === (b.unidad ?? '').toLowerCase();

/** Solo estos admiten un único valor. En los demás, varios valores se complementan. */
const UNICOS = new Set<string>(['obra', 'comuna', 'fecha_requerida', 'cantidad', 'base_cantidad', 'quien_suministra']);

const MAX_TEXTO = 1500;
const enTexto = ({ valor, unidad }: Alternativa) => `${valor}${unidad ? ` ${unidad}` : ''}`;

function sumar(actual: Alternativa, nuevo: Alternativa): Alternativa {
  const valor = `${enTexto(actual)}; ${enTexto(nuevo)}`;
  const { origen } = actual;
  if (valor.length > MAX_TEXTO || origen.tipo !== 'documento' || nuevo.origen.tipo !== 'documento') return actual;
  const { cita, pagina } = nuevo.origen;
  const citas = origen.cita.includes(cita) ? origen.cita : `${origen.cita} […] ${cita} (pág. ${pagina})`;
  return { valor, unidad: null, origen: { ...origen, cita: citas } };
}

function agregar(campo: string, actual: Dato, nuevo: Alternativa): Dato {
  if (actual.estado === 'falta') return { estado: 'leido', ...nuevo };
  if (actual.estado === 'leido' && !UNICOS.has(campo)) {
    const repetido = enTexto(actual).toLowerCase().includes(enTexto(nuevo).toLowerCase());
    return repetido ? actual : { estado: 'leido', ...sumar(actual, nuevo) };
  }
  const previas = actual.estado === 'conflicto' ? actual.alternativas : [actual];
  if (previas.some((p) => iguales(p, nuevo))) return actual;
  return {
    estado: 'conflicto',
    alternativas: [...previas, nuevo].map(({ valor, unidad, origen }) => ({ valor, unidad, origen })),
  };
}

export const fichaVacia = (): Ficha => ({ obra: vacios(CLAVES_OBRA), partidas: [] });

/**
 * Convierte la lectura de la IA en una ficha. Cada dato se comprueba contra el
 * documento: si la cita no existe o no contiene el número, se descarta y queda
 * como faltante. Dos valores distintos para lo mismo quedan en conflicto.
 */
export function armarFicha(paginas: string[], lectura: LecturaIA): { ficha: Ficha; descartes: string[] } {
  const descartes: string[] = [];
  const comprobar = (d: DatoIA, donde: string): Alternativa | null => {
    if (!citaExiste(paginas, d.pagina, d.cita)) {
      descartes.push(`${donde}: la cita no está en la página ${d.pagina}.`);
      return null;
    }
    if (typeof d.valor === 'number' && !numerosEscritos(d.cita).includes(d.valor)) {
      descartes.push(`${donde}: la cita no contiene el valor ${d.valor}.`);
      return null;
    }
    return {
      valor: d.valor,
      unidad: d.unidad,
      origen: { tipo: 'documento', pagina: d.pagina, cita: d.cita.trim() },
    };
  };

  const obra = vacios(CLAVES_OBRA);
  for (const d of lectura.obra) {
    const dato = comprobar(d, CAMPOS_OBRA[d.campo].nombre);
    if (!dato) continue;
    if (d.campo === 'comuna') {
      // "Alto del Carmen (aparece en la firma)" → Alto del Carmen. Si no nombra una comuna, no es un dato.
      const comuna = comunaEn(String(dato.valor));
      if (!comuna) {
        descartes.push(`Comuna: «${dato.valor}» no es una comuna.`);
        continue;
      }
      dato.valor = comuna;
    }
    obra[d.campo] = agregar(d.campo, obra[d.campo], dato);
  }

  const partidas = new Map<string, Partida>();
  for (const p of lectura.partidas) {
    const codigo = p.codigo.trim();
    if (!codigo) {
      descartes.push(`${p.nombre}: la partida no tiene código.`);
      continue;
    }
    const partida = partidas.get(codigo) ?? {
      codigo,
      nombre: p.nombre.trim(),
      tipo: p.tipo,
      datos: vacios(CLAVES_PARTIDA),
    };
    // Ante la duda se toma lo más exigente.
    if (p.tipo === 'por_disenar') partida.tipo = 'por_disenar';
    for (const d of p.datos) {
      const dato = comprobar(d, `${codigo}, ${CAMPOS_PARTIDA[d.campo].nombre}`);
      if (dato) partida.datos[d.campo] = agregar(d.campo, partida.datos[d.campo], dato);
    }
    partidas.set(codigo, partida);
  }
  return { ficha: { obra, partidas: [...partidas.values()] }, descartes };
}

const resuelto = (d: Dato) => d.estado === 'leido' || d.estado === 'confirmado';

/** Dice hasta dónde puede avanzar la obra. No usa porcentajes: un solo dato clave la detiene. */
export function evaluar(ficha: Ficha): Avance {
  const pendientes: Pendiente[] = [];
  const revisar = (partida: string | null, campo: CampoObra | CampoPartida, def: Campo, dato: Dato) => {
    if (resuelto(dato) || (def.opcional && dato.estado === 'falta')) return;
    const problema = dato.estado === 'conflicto' ? 'el documento da valores distintos' : 'falta este dato';
    pendientes.push({
      nivel: def.nivel,
      partida,
      campo,
      mensaje: `${partida ? `Partida ${partida}. ` : ''}${def.nombre}: ${problema}.`,
    });
  };

  if (!ficha.partidas.length) {
    pendientes.push({ nivel: 'cubicar', partida: null, campo: 'partidas', mensaje: 'No hay partidas.' });
  }
  for (const c of CLAVES_OBRA) revisar(null, c, CAMPOS_OBRA[c], ficha.obra[c]);
  for (const p of ficha.partidas) {
    if (p.tipo === 'por_disenar') {
      pendientes.push({
        nivel: 'cubicar',
        partida: p.codigo,
        campo: 'diseno',
        mensaje: `Partida ${p.codigo}. Falta aprobar el diseño: por ahora solo se puede estimar.`,
      });
    }
    for (const c of CLAVES_PARTIDA) revisar(p.codigo, c, CAMPOS_PARTIDA[c], p.datos[c]);
  }

  pendientes.sort((a, b) => NIVELES.indexOf(a.nivel) - NIVELES.indexOf(b.nivel));
  const freno = pendientes[0] ? NIVELES.indexOf(pendientes[0].nivel) : NIVELES.length;
  return { listaPara: NIVELES[freno - 1] ?? null, pendientes };
}

/** Busca un dato de la obra (partida = null) o de una partida. */
export function datoDe(ficha: Ficha, partida: string | null, campo: string): Dato | undefined {
  if (partida === null) return Object.hasOwn(ficha.obra, campo) ? ficha.obra[campo as CampoObra] : undefined;
  const datos = ficha.partidas.find((p) => p.codigo === partida)?.datos;
  return datos && Object.hasOwn(datos, campo) ? datos[campo as CampoPartida] : undefined;
}

/** Guarda un valor aceptado por una persona. Devuelve otra ficha, sin tocar la original. */
export function confirmar(
  ficha: Ficha,
  partida: string | null,
  campo: string,
  valor: { valor: string | number; unidad: string | null },
  fecha: string,
): Ficha {
  if (!datoDe(ficha, partida, campo)) throw new RangeError(`No existe el dato ${campo}.`);
  const copia = structuredClone(ficha);
  const dato: Dato = { estado: 'confirmado', ...valor, origen: { tipo: 'persona', fecha } };
  if (partida === null) copia.obra[campo as CampoObra] = dato;
  else copia.partidas.find((p) => p.codigo === partida)!.datos[campo as CampoPartida] = dato;
  return copia;
}

/** Suma una partida escrita por una persona. */
export function sumarPartida(ficha: Ficha, codigo: string, nombre: string): Ficha {
  if (ficha.partidas.some((p) => p.codigo === codigo)) throw new RangeError(`Ya existe la partida ${codigo}.`);
  return { ...ficha, partidas: [...ficha.partidas, { codigo, nombre, tipo: 'definida', datos: vacios(CLAVES_PARTIDA) }] };
}

/** Una persona informa que el diseño fue aprobado: la partida ya se puede cubicar. */
export function aprobarDiseno(ficha: Ficha, codigo: string): Ficha {
  if (!ficha.partidas.some((p) => p.codigo === codigo)) throw new RangeError(`No existe la partida ${codigo}.`);
  return {
    ...ficha,
    partidas: ficha.partidas.map((p) => (p.codigo === codigo ? { ...p, tipo: 'definida' } : p)),
  };
}

/** Al leer de nuevo el documento se conserva lo que ya confirmó una persona. */
export function conservarConfirmados(anterior: Ficha, leida: Ficha): Ficha {
  const unir = <K extends string>(antes: Record<K, Dato>, ahora: Record<K, Dato>): Record<K, Dato> => {
    const r = { ...ahora };
    for (const k of Object.keys(antes) as K[]) if (antes[k].estado === 'confirmado') r[k] = antes[k];
    return r;
  };
  const previas = new Map(anterior.partidas.map((p) => [p.codigo, p]));
  const codigos = new Set(leida.partidas.map((p) => p.codigo));
  /** Escrita o confirmada por una persona. Las que solo venían de la lectura anterior se reemplazan. */
  const esDePersona = (p: Partida) => {
    const estados = Object.values(p.datos).map((d) => d.estado);
    return estados.includes('confirmado') || estados.every((e) => e === 'falta');
  };
  return {
    obra: unir(anterior.obra, leida.obra),
    partidas: [
      ...leida.partidas.map((p) => {
        const antes = previas.get(p.codigo);
        return antes ? { ...p, datos: unir(antes.datos, p.datos) } : p;
      }),
      ...anterior.partidas.filter((p) => !codigos.has(p.codigo) && esDePersona(p)),
    ],
  };
}
