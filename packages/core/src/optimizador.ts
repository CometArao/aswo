import { revisarRiesgos, type Condiciones } from './riesgos.ts';
import type { Alerta, Cotizacion, ItemCubicado } from './tipos.ts';

export const IVA = 0.19;
/** Con más proveedores la búsqueda exacta deja de ser instantánea. */
export const MAX_PROVEEDORES = 12;

export interface TarifaFlete {
  base: number;
  porKm: number;
}

export interface LineaCompra {
  fichaId: string;
  producto: string;
  envases: number;
  precioNeto: number;
  subtotal: number;
}

export interface CompraProveedor {
  proveedorId: string;
  proveedor: string;
  flete: number;
  plazoDias: number;
  lineas: LineaCompra[];
}

/** Todos los montos son netos, sin IVA, en pesos. */
export interface Plan {
  compras: CompraProveedor[];
  materiales: number;
  flete: number;
  total: number;
  faltantes: Array<{ fichaId: string; producto: string; envases: number }>;
}

export interface Resultado {
  plan: Plan;
  /** Mejor alternativa comprando todo en un solo lugar. null = nadie tiene todo. */
  unSoloProveedor: Plan | null;
  /** null cuando no hay contra qué comparar de forma justa. */
  ahorro: { monto: number; porcentaje: number } | null;
  alertas: Alerta[];
}

const envasesFaltantes = (p: Plan) => p.faltantes.reduce((s, f) => s + f.envases, 0);

function armarPlan(items: ItemCubicado[], grupo: Cotizacion[], tarifa: TarifaFlete): Plan {
  const compras = new Map<string, CompraProveedor>();
  const faltantes: Plan['faltantes'] = [];

  for (const item of items) {
    let pendiente = item.envases;
    const ofertas = grupo
      .flatMap((c) =>
        c.items
          .filter((o) => o.fichaId === item.fichaId && (!o.sustituto || o.sustituto.aprobado))
          .filter((o) => Number.isFinite(o.precioEnvase) && o.precioEnvase > 0)
          .filter((o) => o.envasesDisponibles >= 1)
          .map((o) => ({ c, o, neto: c.incluyeIva ? o.precioEnvase / (1 + IVA) : o.precioEnvase })),
      )
      .sort((a, b) => a.neto - b.neto || a.c.plazoDias - b.c.plazoDias);

    for (const { c, o, neto } of ofertas) {
      if (pendiente === 0) break;
      const envases = Math.min(pendiente, Math.floor(o.envasesDisponibles));
      const compra = compras.get(c.proveedorId) ?? {
        proveedorId: c.proveedorId,
        proveedor: c.proveedor,
        flete: c.flete ?? tarifa.base + tarifa.porKm * c.distanciaKm,
        plazoDias: c.plazoDias,
        lineas: [],
      };
      compra.lineas.push({
        fichaId: item.fichaId,
        producto: o.sustituto?.producto ?? item.producto,
        envases,
        precioNeto: neto,
        subtotal: envases * neto,
      });
      compras.set(c.proveedorId, compra);
      pendiente -= envases;
    }
    if (pendiente > 0) {
      faltantes.push({ fichaId: item.fichaId, producto: item.producto, envases: pendiente });
    }
  }

  const lista = [...compras.values()];
  const materiales = lista.flatMap((c) => c.lineas).reduce((s, l) => s + l.subtotal, 0);
  const flete = lista.reduce((s, c) => s + c.flete, 0);
  return { compras: lista, materiales, flete, total: materiales + flete, faltantes };
}

/**
 * Reparte los ítems al menor costo total, flete incluido.
 *
 * El flete se paga una vez por proveedor, así que elegir el precio más bajo de
 * cada ítem puede salir más caro. Se prueban todas las combinaciones de
 * proveedores; dentro de cada una, comprar cada ítem al más barato es óptimo.
 * El resultado es exacto, no una aproximación. Primero se minimiza lo que
 * falta y después el costo.
 */
export function optimizar(
  items: ItemCubicado[],
  cotizaciones: Cotizacion[],
  cond: Condiciones,
  tarifa: TarifaFlete,
): Resultado {
  if (cotizaciones.length > MAX_PROVEEDORES) {
    throw new RangeError(`Se comparan hasta ${MAX_PROVEEDORES} proveedores a la vez`);
  }
  const alertas: Alerta[] = [];
  const validas = cotizaciones.filter((c) => {
    const riesgos = revisarRiesgos(c, cond);
    alertas.push(...riesgos);
    return !riesgos.some((r) => r.nivel === 'bloquea');
  });

  let mejor = armarPlan(items, [], tarifa);
  let unico: Plan | null = null;
  for (let mascara = 1; mascara < 1 << validas.length; mascara += 1) {
    const grupo = validas.filter((_, i) => mascara & (1 << i));
    const plan = armarPlan(items, grupo, tarifa);
    const diferencia = envasesFaltantes(plan) - envasesFaltantes(mejor);
    if (diferencia < 0 || (diferencia === 0 && plan.total < mejor.total - 1e-6)) mejor = plan;
    if (grupo.length === 1 && envasesFaltantes(plan) === 0 && (!unico || plan.total < unico.total)) {
      unico = plan;
    }
  }

  for (const f of mejor.faltantes) {
    alertas.push({
      nivel: 'advierte',
      codigo: 'sin_oferta',
      mensaje: `Faltan ${f.envases} envases de ${f.producto}: nadie los ofreció.`,
    });
  }

  let ahorro: Resultado['ahorro'] = null;
  if (unico && unico.total > 0) {
    const monto = unico.total - mejor.total;
    ahorro = { monto, porcentaje: monto / unico.total };
  }
  return { plan: mejor, unSoloProveedor: unico, ahorro, alertas };
}
