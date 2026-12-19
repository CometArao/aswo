import type { Alerta, CapaId, Especificacion, FichaTecnica, Fuente, ItemCubicado } from './tipos.ts';

/** El sistema se abre siempre en estas etapas, en orden de ejecución. */
export const CAPAS_AISLACION_TERMICA: ReadonlyArray<{ id: CapaId; nombre: string }> = [
  { id: 'adhesivo_fijacion', nombre: 'Adhesivo de fijación' },
  { id: 'aislante', nombre: 'Plancha aislante' },
  { id: 'malla', nombre: 'Malla de refuerzo' },
  { id: 'adhesivo_base', nombre: 'Adhesivo sobre la malla' },
  { id: 'terminacion', nombre: 'Terminación de grano' },
];

/** Se usa solo si la ficha no trae margen, y siempre deja una alerta. */
export const MARGEN_SUPUESTO = 0.1;

const num = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const positivo = (n: number) => Number.isFinite(n) && n > 0;
/** Evita que 22,000000001 se transforme en 23 sacos por el punto flotante. */
const haciaArriba = (n: number) => Math.ceil(n - 1e-9);

export interface Cubicacion {
  items: ItemCubicado[];
  alertas: Alerta[];
  /** false = falta un dato y no se debe cotizar todavía. */
  completa: boolean;
}

export function cubicar(
  esp: Especificacion,
  fichas: FichaTecnica[],
  /** Correcciones del contratista, por id de ficha. */
  margenes: Record<string, number> = {},
): Cubicacion {
  const alertas: Alerta[] = [];
  const superficie = esp.superficieM2;
  if (superficie === null || !positivo(superficie)) {
    alertas.push({
      nivel: 'bloquea',
      codigo: 'falta_superficie',
      mensaje: '¿Cuántos metros cuadrados se van a aislar?',
    });
    return { items: [], alertas, completa: false };
  }

  const porFicha = new Map<string, { ficha: FichaTecnica; capas: CapaId[]; fuentes: Fuente[] }>();

  for (const { id, nombre } of CAPAS_AISLACION_TERMICA) {
    const capa = esp.capas.find((c) => c.capa === id);
    if (!capa) {
      alertas.push({
        nivel: 'bloquea',
        codigo: 'falta_capa',
        mensaje: `La especificación no menciona «${nombre}». ¿Va incluida?`,
      });
      continue;
    }
    const candidatas = fichas.filter((f) => f.capas.includes(id));
    // Entre varias fichas se prefiere la que cumple el espesor pedido.
    const ficha = candidatas.find((f) => f.espesorMm === capa.espesorMm) ?? candidatas[0];
    if (!ficha) {
      alertas.push({
        nivel: 'bloquea',
        codigo: 'falta_ficha',
        mensaje: `No hay ficha técnica para «${nombre}».`,
      });
      continue;
    }
    if (!positivo(ficha.rendimientoPorM2) || !positivo(ficha.contenidoEnvase)) {
      alertas.push({
        nivel: 'bloquea',
        codigo: 'ficha_invalida',
        mensaje: `La ficha de ${ficha.producto} no trae un rendimiento o envase utilizable.`,
      });
      continue;
    }
    if (capa.espesorMm !== undefined && capa.espesorMm !== ficha.espesorMm) {
      const trae =
        ficha.espesorMm === undefined
          ? 'la ficha no lo informa'
          : `la ficha trae ${num(ficha.espesorMm)} mm`;
      alertas.push({
        nivel: 'bloquea',
        codigo: 'espesor_distinto',
        mensaje: `${nombre}: la especificación pide ${num(capa.espesorMm)} mm y ${trae}.`,
      });
    }
    const grupo = porFicha.get(ficha.id) ?? { ficha, capas: [], fuentes: [] };
    grupo.capas.push(id);
    grupo.fuentes.push(capa.fuente);
    porFicha.set(ficha.id, grupo);
  }

  const items = [...porFicha.values()].map(({ ficha, capas, fuentes }): ItemCubicado => {
    const corregido = margenes[ficha.id];
    if (corregido !== undefined && !(Number.isFinite(corregido) && corregido >= 0)) {
      throw new RangeError(`Margen inválido para ${ficha.producto}`);
    }
    const margen = corregido ?? ficha.margen ?? MARGEN_SUPUESTO;
    const citas: Fuente[] = [...fuentes, { tipo: 'ficha', detalle: ficha.fuente }];
    if (corregido !== undefined) {
      citas.push({ tipo: 'usuario', detalle: 'Margen corregido por el contratista' });
    } else if (ficha.margen === null) {
      const porcentaje = num(MARGEN_SUPUESTO * 100);
      citas.push({ tipo: 'supuesto', detalle: `Margen de ${porcentaje} % por defecto` });
      alertas.push({
        nivel: 'advierte',
        codigo: 'margen_supuesto',
        mensaje: `La ficha de ${ficha.producto} no informa margen: se usó ${porcentaje} %. Revísalo.`,
      });
    }
    // Un producto que sirve para dos capas (el adhesivo) se compra junto:
    // redondear cada capa por separado haría comprar sacos de más.
    const cantidadPlano = superficie * ficha.rendimientoPorM2 * capas.length;
    const cantidadConMargen = cantidadPlano * (1 + margen);
    const envases = haciaArriba(cantidadConMargen / ficha.contenidoEnvase);
    const veces = capas.length > 1 ? ` × ${capas.length} capas` : '';
    const motivo = corregido === undefined && ficha.motivoMargen ? ` (${ficha.motivoMargen})` : '';
    return {
      fichaId: ficha.id,
      producto: ficha.producto,
      capas,
      unidad: ficha.unidad,
      envase: ficha.envase,
      cantidadPlano,
      margen,
      cantidadConMargen,
      envasesPlano: haciaArriba(cantidadPlano / ficha.contenidoEnvase),
      envases,
      explicacion:
        `${num(superficie)} m² × ${num(ficha.rendimientoPorM2)} ${ficha.unidad}/m²${veces} + ` +
        `${num(margen * 100)} %${motivo} = ${num(cantidadConMargen)} ${ficha.unidad} → ` +
        `${num(envases)} × ${ficha.envase}`,
      fuentes: citas,
    };
  });

  return { items, alertas, completa: !alertas.some((a) => a.nivel === 'bloquea') };
}

/** Material de cualquier partida. Los datos los entrega la persona o la ficha técnica. */
export interface Consumo {
  /** Unidad en que se gasta: kg, m², un. */
  unidad: string;
  /** Cuánto se gasta por cada unidad de la partida, en una capa. */
  rendimiento: number;
  capas: number;
  /** 0,1 = 10 % de pérdidas. */
  perdidas: number;
  /** Cómo se vende: saco, plancha, rollo. */
  envase: string;
  contenidoEnvase: number;
}

export interface ConsumoCubicado {
  cantidad: number;
  envases: number;
  explicacion: string;
}

const preciso = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 4 });

export function cubicarConsumo(base: { cantidad: number; unidad: string }, c: Consumo): ConsumoCubicado {
  if (![base.cantidad, c.rendimiento, c.capas, c.contenidoEnvase].every(positivo) || !(c.perdidas >= 0)) {
    throw new RangeError('Las cantidades deben ser mayores que cero.');
  }
  const cantidad = base.cantidad * c.rendimiento * c.capas * (1 + c.perdidas);
  const envases = haciaArriba(cantidad / c.contenidoEnvase);
  const capas = c.capas > 1 ? ` × ${preciso(c.capas)} capas` : '';
  const perdidas = c.perdidas ? ` + ${preciso(c.perdidas * 100)} % de pérdidas` : '';
  return {
    cantidad,
    envases,
    explicacion:
      `${preciso(base.cantidad)} ${base.unidad} × ${preciso(c.rendimiento)} ${c.unidad}/${base.unidad}` +
      `${capas}${perdidas} = ${num(cantidad)} ${c.unidad}`,
  };
}
