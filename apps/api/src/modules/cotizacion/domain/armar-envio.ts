import {
  MAX_PROVEEDORES_ENVIO,
  MODALIDADES_FERRETERIA,
  type Ferreteria,
  type FerreteriaNueva,
  type ModalidadFerreteria,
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
export const RADIO_KM = 50;

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

type Registrado = PropuestaEnvio['registrados'][number];

/** Por modalidad, zona de despacho y distancia. Quien no informó su zona se incluye. */
export function elegirRegistrados(
  proveedores: Proveedor[],
  destino: { comuna: string; region: string; despacho: boolean; desde?: Punto; tipo?: TipoPedido },
): Registrado[] {
  const zonas = [plano(destino.comuna), plano(destino.region)];
  const esRm = plano(destino.region).includes('metropolitana');
  const ubicados = destino.desde
    ? proveedores.map((p, idx) => ubicarProveedor(p, idx, destino.desde!, destino.despacho, esRm))
    : proveedores;

  const evaluar = (p: Proveedor): { nivel: number; motivo: string; calza: boolean } => {
    const mod = p.modalidad ?? 'ambas';
    const calza = calzaConTipo(mod, destino.tipo);
    const modTxt = MODALIDADES_FERRETERIA[mod];
    if (!destino.despacho) {
      return { nivel: calza ? 0 : 1, motivo: `Retiro en tienda · ${modTxt}`, calza };
    }
    if (!p.despacha) return { nivel: 3, motivo: 'No ofrece despacho', calza };
    if (!p.zonas.length) {
      return { nivel: calza ? 1 : 2, motivo: `${modTxt} · confirma despacho al cotizar`, calza };
    }
    const si = p.zonas.map(plano).some((z) => zonas.some((x) => z.includes(x)) || z === 'todo chile' || z === 'nacional');
    return si
      ? { nivel: calza ? 0 : 1, motivo: `Despacha a ${destino.comuna} · ${modTxt}`, calza }
      : { nivel: 3, motivo: `Despacha a ${p.zonas.join(', ')}`, calza };
  };

  const ordenados = ubicados
    .map((p) => ({ p, ev: evaluar(p) }))
    .sort(
      (a, b) =>
        a.ev.nivel - b.ev.nivel ||
        (a.p.km ?? 9999) - (b.p.km ?? 9999) ||
        a.p.nombre.localeCompare(b.p.nombre, 'es'),
    );

  return ordenados.map(({ p, ev }, i) => ({
    ...p,
    motivo: ev.motivo,
    mejorOpcion: ev.nivel <= 1 && ev.calza && i < 2,
    elegido: ev.nivel < 3 && i < MAX_PROVEEDORES_ENVIO - NUEVOS_ELEGIDOS,
  }));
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
