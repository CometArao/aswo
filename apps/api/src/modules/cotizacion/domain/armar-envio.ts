import {
  MAX_PROVEEDORES_ENVIO,
  MODALIDADES_FERRETERIA,
  type Ferreteria,
  type FerreteriaNueva,
  type ModalidadFerreteria,
  type PlanEnvio,
  type PropuestaEnvio,
  type Proveedor,
  type TipoPedido,
} from '@aswo/contracts';
import { km, type Punto } from './distancia.ts';
import {
  calzaConTipo,
  modalidadPublica,
  redondearKm,
  tiempoEstimado,
  ubicarProveedor,
  type FerreteriaDemo,
} from './ubicaciones-santiago.ts';

const NUEVOS_ELEGIDOS = 5;
const NUEVOS_VISIBLES = 12;
/** Cupo de ferreterías del reparto automático marcadas de entrada: el resto queda para la vitrina a pedido. */
const AUTOMATICAS_ELEGIDAS = 3;
export const RADIO_KM = 50;
/** Hasta aquí se supone que llega quien no informó su zona. Más lejos, hay que preguntarle. */
const CERCA_KM = 150;

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

type Registrado = PropuestaEnvio['registrados'][number];

/**
 * Por modalidad, zona de despacho y distancia. Quien no informó su zona se incluye.
 * Pedir crédito a quien no lo da o no llegar a su pedido mínimo baja un nivel; tener
 * precio de lista para más materiales desempata.
 */
export function elegirRegistrados(
  proveedores: Proveedor[],
  destino: {
    comuna: string;
    region: string;
    despacho: boolean;
    desde?: Punto;
    tipo?: TipoPedido;
    pago?: 'contado' | 'credito' | undefined;
    /** Total de referencia del pedido, con IVA. */
    estimado?: number | null;
  },
): Registrado[] {
  const zonas = [plano(destino.comuna), plano(destino.region)];
  const esRm = plano(destino.region).includes('metropolitana');
  const ubicados = destino.desde
    ? proveedores.map((p, idx) => ubicarProveedor(p, idx, destino.desde!, destino.despacho, esRm))
    : proveedores;

  const ajustar = (p: Proveedor, ev: { nivel: number; motivo: string; calza: boolean }) => {
    const notas: string[] = [];
    let nivel = ev.nivel;
    if (destino.pago === 'credito' && p.credito === false) {
      nivel += 1;
      notas.push('No ofrece crédito');
    }
    if (destino.estimado && p.minimo && destino.estimado < p.minimo) {
      nivel += 1;
      notas.push(`Pedido mínimo ${pesos(p.minimo)}`);
    }
    const precio = p.precioLista;
    const lista = precio ? [`Precio de lista ${pesos(precio.total)} (${precio.cubiertos} de ${precio.pedidos})`] : [];
    return { ...ev, nivel: Math.min(nivel, 3), motivo: [...lista, ev.motivo, ...notas].join(' · ') };
  };

  const informa = (p: Proveedor) =>
    p.zonas.map(plano).some((z) => zonas.some((x) => z.includes(x)) || z === 'todo chile' || z === 'nacional');
  /** Solo cuenta la distancia si no dijo dónde despacha. Sin distancia conocida, tampoco se supone que llega. */
  const lejos = (p: Proveedor) =>
    destino.desde !== undefined && !esRm && (p.km == null || p.km > CERCA_KM) && (!p.zonas.length || !destino.despacho) && !informa(p);

  const evaluar = (p: Proveedor): { nivel: number; motivo: string; calza: boolean } => {
    const mod = p.modalidad ?? 'ambas';
    const calza = calzaConTipo(mod, destino.tipo);
    const modTxt = MODALIDADES_FERRETERIA[mod];
    if (lejos(p)) {
      return { nivel: 3, motivo: p.km == null ? 'No informó si llega a tu zona' : `Está a ${Math.round(p.km)} km`, calza };
    }
    if (!destino.despacho) {
      return { nivel: calza ? 0 : 1, motivo: `Retiro en tienda · ${modTxt}`, calza };
    }
    if (!p.despacha) return { nivel: 3, motivo: 'No ofrece despacho', calza };
    if (!p.zonas.length) {
      return { nivel: calza ? 1 : 2, motivo: `${modTxt} · confirma despacho al cotizar`, calza };
    }
    return informa(p)
      ? { nivel: calza ? 0 : 1, motivo: `Despacha a ${destino.comuna} · ${modTxt}`, calza }
      : { nivel: 3, motivo: `Despacha a ${p.zonas.join(', ')}`, calza };
  };

  const ordenados = ubicados
    .map((p) => ({ p, ev: ajustar(p, evaluar(p)) }))
    .sort(
      (a, b) =>
        a.ev.nivel - b.ev.nivel ||
        (b.p.precioLista?.cubiertos ?? 0) - (a.p.precioLista?.cubiertos ?? 0) ||
        (a.p.precioLista?.total ?? 0) - (b.p.precioLista?.total ?? 0) ||
        (a.p.km ?? 9999) - (b.p.km ?? 9999) ||
        a.p.nombre.localeCompare(b.p.nombre, 'es'),
    );

  // Cupos por origen: ni depender de una sola fuente ni inundar a nadie.
  const cupo = MAX_PROVEEDORES_ENVIO - NUEVOS_ELEGIDOS;
  let automaticas = 0;
  let total = 0;
  return ordenados.map(({ p, ev }, i) => {
    const automatica = p.origen === 'automatica';
    const elegido = ev.nivel < 3 && total < cupo && (!automatica || automaticas < AUTOMATICAS_ELEGIDAS);
    if (elegido) {
      total += 1;
      if (automatica) automaticas += 1;
    }
    return { ...p, motivo: ev.motivo, mejorOpcion: ev.nivel <= 1 && ev.calza && i < 2, elegido, lejos: lejos(p) };
  });
}

type ConSucursales = Proveedor & { sucursales: Array<{ lat: number; lon: number; direccion: string | null }> };

/** La sucursal más cercana a la obra define la distancia y la dirección. */
export function sucursalCercana(p: ConSucursales, desde: Punto): Proveedor {
  const { sucursales, ...resto } = p;
  const cerca = [...sucursales].sort((a, b) => km(desde, a) - km(desde, b))[0];
  if (!cerca) return resto;
  return { ...resto, lat: cerca.lat, lon: cerca.lon, direccion: cerca.direccion ?? resto.direccion ?? null };
}

/** Lo que se encontró, en una frase. La arma el código: el agente la muestra sin cambiar números. */
export function resumirEnvio(
  registrados: Array<Proveedor & { elegido: boolean }>,
  nuevos: Array<Ferreteria & { elegido: boolean }>,
  comuna: string,
): string {
  const elegidos = registrados.filter((r) => r.elegido);
  const automaticas = elegidos.filter((r) => r.origen === 'automatica');
  const aPedido = elegidos.length - automaticas.length;
  const mejor = automaticas
    .flatMap((r) => (r.precioLista ? [{ nombre: r.nombre, ...r.precioLista }] : []))
    .sort((a, b) => b.cubiertos - a.cubiertos || a.total - b.total)[0];
  const nuevosElegidos = nuevos.filter((n) => n.elegido);
  const partes: string[] = [];
  if (aPedido) partes.push(`${aPedido} ${aPedido === 1 ? 'proveedor' : 'proveedores'} de ASWO para ${comuna}`);
  if (automaticas.length) {
    partes.push(
      mejor
        ? `${automaticas.length} con precio de lista al instante (la más conveniente: ${mejor.nombre}, ${pesos(mejor.total)} por ${mejor.cubiertos} de ${mejor.pedidos} materiales)`
        : `${automaticas.length} del reparto automático de ASWO`,
    );
  }
  if (nuevosElegidos.length) {
    const lejos = Math.ceil(Math.max(...nuevosElegidos.map((n) => n.km)));
    partes.push(`${nuevosElegidos.length} ferreterías nuevas a menos de ${lejos} km`);
  }
  if (!partes.length) return 'No encontré proveedores que cumplan las condiciones. Revisa la comuna o la forma de entrega.';
  return `Encontré ${new Intl.ListFormat('es').format(partes)}. Revisa la selección y envía cuando estés de acuerdo.`;
}

type Candidato = PlanEnvio['proveedores'][number] & {
  modalidad: ModalidadFerreteria;
  automatica: boolean;
  credito: boolean;
};

const candidatos = (p: PropuestaEnvio): Candidato[] => [
  ...p.registrados
    .filter((r) => r.elegido)
    .map((r) => ({
      id: r.id,
      nombre: r.nombre,
      correo: null,
      practica: r.practica,
      km: r.km ?? null,
      comuna: r.comuna ?? null,
      precioLista: r.precioLista ?? null,
      modalidad: r.modalidad ?? ('ambas' as const),
      automatica: r.origen === 'automatica',
      credito: r.credito === true,
    })),
  ...p.nuevos
    .filter((n) => n.elegido)
    .map((n) => ({
      id: n.id,
      nombre: n.nombre,
      correo: n.correo,
      practica: Boolean(n.practica),
      km: n.km,
      comuna: n.comuna,
      precioLista: null,
      modalidad: n.modalidad ?? ('inmediata' as const),
      automatica: false,
      // Las nuevas quedan como proveedor propio: ASWO no les exige ofrecer crédito.
      credito: true,
    })),
];

/**
 * Reparte a los proveedores entre el pedido rápido y la compra calzada: nadie recibe dos veces
 * lo mismo. Quien tiene stock o precio al instante va al rápido, quien trabaja a pedido va a la
 * calzada y quien hace las dos cosas empareja los grupos.
 */
export function repartirEnvio(
  rapido: PropuestaEnvio,
  calzada: PropuestaEnvio,
  pago?: 'contado' | 'credito',
): PlanEnvio[] {
  const todos = [...new Map([...candidatos(rapido), ...candidatos(calzada)].map((x) => [x.id, x])).values()];
  const grupos: Record<TipoPedido, Candidato[]> = { rapido: [], calzada: [] };
  const flexibles: Candidato[] = [];
  for (const x of todos) {
    if (x.automatica || x.modalidad === 'inmediata') grupos.rapido.push(x);
    else if (x.modalidad === 'a_pedido') grupos.calzada.push(x);
    else flexibles.push(x);
  }
  for (const x of flexibles) grupos[grupos.rapido.length < grupos.calzada.length ? 'rapido' : 'calzada'].push(x);
  // Con dos o más proveedores siempre salen las dos solicitudes.
  if (!grupos.calzada.length && grupos.rapido.length > 1) {
    const i = grupos.rapido.findLastIndex((x) => !x.automatica);
    grupos.calzada.push(...grupos.rapido.splice(i < 0 ? grupos.rapido.length - 1 : i, 1));
  } else if (!grupos.rapido.length && grupos.calzada.length > 1) {
    grupos.rapido.push(...grupos.calzada.splice(0, 1));
  }
  // ASWO rechaza pedirle crédito a un único proveedor que no lo ofrece: se suma al otro pedido.
  if (pago === 'credito') {
    for (const [tipo, otro] of [['calzada', 'rapido'], ['rapido', 'calzada']] as const) {
      if (grupos[tipo].length !== 1 || grupos[tipo][0]!.credito) continue;
      const [solo] = grupos[tipo].splice(0);
      if (grupos[otro].length) grupos[otro].push(solo!);
    }
  }
  const plan = (tipo: TipoPedido, horas: PlanEnvio['horas']): PlanEnvio => ({
    tipo,
    horas,
    proveedores: grupos[tipo]
      .slice(0, MAX_PROVEEDORES_ENVIO)
      .map(({ modalidad: _m, automatica: _a, credito: _c, ...x }) => x),
  });
  return [plan('rapido', 4), plan('calzada', 24)].filter((p) => p.proveedores.length);
}

/** Las más cercanas y compatibles con el tipo de pedido; primero las que tienen correo. */
export function elegirNuevos(
  ferreterias: Array<FerreteriaNueva | FerreteriaDemo>,
  desde: Punto,
  registrados: Proveedor[],
  permitido: boolean,
  opciones: { despacho?: boolean; tipo?: TipoPedido } = {},
): PropuestaEnvio['nuevos'] {
  const conocidos = new Set(registrados.map((r) => plano(r.nombre)));
  const correos = new Set<string>();
  const despacho = opciones.despacho ?? true;

  return ferreterias
    .map((f): Ferreteria & { _calza: boolean } => {
      const d = redondearKm(km(desde, { lat: f.lat, lon: f.lon }));
      const demo = 'modalidad' in f ? f : null;
      const modalidad: ModalidadFerreteria = demo?.modalidad ?? modalidadPublica(f.nombre, d);
      const calza = calzaConTipo(modalidad, opciones.tipo);
      const tEst = tiempoEstimado(d, modalidad, despacho);
      return {
        ...f,
        km: d,
        modalidad,
        tiempoEstimado: tEst,
        practica: demo?.practica ?? false,
        rubros: demo?.rubros ?? [],
        despacha: demo?.despacha ?? true,
        motivo: `${MODALIDADES_FERRETERIA[modalidad]} · ${tEst}`,
        _calza: calza,
      };
    })
    .filter((f) => f.km <= RADIO_KM && !conocidos.has(plano(f.nombre)))
    .sort(
      (a, b) =>
        Number(!a.correo) - Number(!b.correo) ||
        Number(!a._calza) - Number(!b._calza) ||
        a.km - b.km ||
        a.id.localeCompare(b.id),
    )
    .filter((f) => {
      // Las sucursales de una misma cadena comparten correo: basta la más cercana.
      if (!f.correo) return true;
      return correos.has(f.correo) ? false : Boolean(correos.add(f.correo));
    })
    .slice(0, NUEVOS_VISIBLES)
    .map(({ _calza, ...f }, i) => ({
      ...f,
      mejorOpcion: _calza && i < 2,
      elegido: permitido && f.correo !== null && i < NUEVOS_ELEGIDOS,
    }));
}
