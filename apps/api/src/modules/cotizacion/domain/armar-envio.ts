import { MAX_PROVEEDORES_ENVIO, type Ferreteria, type FerreteriaNueva, type PropuestaEnvio, type Proveedor } from '@aswo/contracts';
import { km, type Punto } from './distancia.ts';

const NUEVOS_ELEGIDOS = 5;
const NUEVOS_VISIBLES = 12;
export const RADIO_KM = 50;

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

type Registrado = PropuestaEnvio['registrados'][number];

/** Por zona de despacho. Quien no informó su zona se incluye: puede responder que no llega. */
export function elegirRegistrados(
  proveedores: Proveedor[],
  destino: { comuna: string; region: string; despacho: boolean },
): Registrado[] {
  const zonas = [plano(destino.comuna), plano(destino.region)];
  const orden = (p: Proveedor): [number, string] => {
    if (!destino.despacho) return [1, 'Retiro en tienda'];
    if (!p.despacha) return [2, 'No ofrece despacho'];
    if (!p.zonas.length) return [1, 'No informa dónde despacha'];
    const si = p.zonas.map(plano).some((z) => zonas.some((x) => z.includes(x)) || z === 'todo chile' || z === 'nacional');
    return si ? [0, `Despacha a ${destino.comuna}`] : [2, `Despacha a ${p.zonas.join(', ')}`];
  };
  return proveedores
    .map((p) => ({ p, orden: orden(p) }))
    .sort((a, b) => a.orden[0] - b.orden[0] || a.p.nombre.localeCompare(b.p.nombre, 'es'))
    .map(({ p, orden: [n, motivo] }, i) => ({
      ...p,
      motivo,
      elegido: n < 2 && i < MAX_PROVEEDORES_ENVIO - NUEVOS_ELEGIDOS,
    }));
}

/** Las más cercanas; primero las que tienen correo, porque a esas se les puede escribir. */
export function elegirNuevos(
  ferreterias: FerreteriaNueva[],
  desde: Punto,
  registrados: Proveedor[],
  permitido: boolean,
): PropuestaEnvio['nuevos'] {
  const conocidos = new Set(registrados.map((r) => plano(r.nombre)));
  const correos = new Set<string>();
  return ferreterias
    .map(({ lat, lon, ...f }): Ferreteria => ({ ...f, km: Math.round(km(desde, { lat, lon })) }))
    .filter((f) => f.km <= RADIO_KM && !conocidos.has(plano(f.nombre)))
    .sort((a, b) => Number(!a.correo) - Number(!b.correo) || a.km - b.km || a.id.localeCompare(b.id))
    .filter((f) => {
      // Las sucursales de una misma cadena comparten correo: basta la más cercana.
      if (!f.correo) return true;
      return correos.has(f.correo) ? false : Boolean(correos.add(f.correo));
    })
    .slice(0, NUEVOS_VISIBLES)
    .map((f, i) => ({ ...f, elegido: permitido && f.correo !== null && i < NUEVOS_ELEGIDOS }));
}
