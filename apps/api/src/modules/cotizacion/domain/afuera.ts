import type { Afuera, CandidatoAfuera, FerreteriaNueva, PropuestaEnvio } from '@aswo/contracts';
import { RADIO_KM } from './armar-envio.ts';
import { km, type Punto } from './distancia.ts';

/** Cuántos se marcan de cada origen: suficientes para comparar, sin escribirle a medio país. */
const MAX_REGISTRADOS = 5;
const MAX_CON_CORREO = 5;
const MAX_SIN_CORREO = 8;
/** Grandes tiendas, cuyo correo público es de atención al cliente, y tiendas de electrónica que el mapa mezcla con las eléctricas. */
const NO_COTIZA = /sodimac|homecenter|\beasy\b|falabella|cencosud|electr[oó]nic|tecnotro/i;

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * Nadie de los nuestros llega a la comuna: se busca en otras zonas, del más cercano al más lejano.
 * Quien declaró que despacha solo a otras regiones queda fuera. Aquí no se envía nada: la persona revisa y aprueba.
 */
export function buscarAfuera(
  registrados: PropuestaEnvio['registrados'],
  directorio: FerreteriaNueva[],
  desde: Punto,
  soloPractica: boolean,
  pago?: 'contado' | 'credito',
): Afuera {
  const deAswo = registrados
    // Las de prueba no informan despacho: se incluyen para poder recorrer el flujo sin escribirle a empresas reales.
    .filter((p) => p.lejos && (p.despacha || (soloPractica && p.practica)))
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
    .slice(0, MAX_REGISTRADOS)
    .map(
      (p): CandidatoAfuera => ({
        id: p.id,
        nombre: p.nombre,
        comuna: p.comuna ?? null,
        direccion: p.direccion ?? null,
        km: p.km == null ? null : Math.round(p.km),
        registrado: true,
        practica: p.practica,
        correo: null,
        telefono: null,
        web: null,
        elegido: !(pago === 'credito' && p.credito === false),
      }),
    );
  const conocidos = new Set(registrados.map((p) => plano(p.nombre)));
  const publicas = directorio
    .filter((f) => !NO_COTIZA.test(`${f.nombre} ${f.correo ?? ''}`) && !conocidos.has(plano(f.nombre)))
    .map((f) => ({ ...f, km: Math.round(km(desde, f)) }))
    .sort((a, b) => a.km - b.km || a.id.localeCompare(b.id));
  const candidato = (f: (typeof publicas)[number]): CandidatoAfuera => ({
    id: f.id,
    nombre: f.nombre,
    comuna: f.comuna,
    direccion: f.direccion,
    km: f.km,
    registrado: false,
    practica: false,
    correo: f.correo,
    telefono: f.telefono,
    web: f.web,
    // Es una empresa real que no nos conoce: escribirle lo decide la persona, una por una.
    elegido: false,
  });
  // Las sucursales de una cadena comparten correo: basta la más cercana.
  const correos = new Set<string>();
  const conCorreo = publicas.filter((f) => f.correo && !correos.has(f.correo) && correos.add(f.correo));
  return {
    candidatos: [...conCorreo.slice(0, MAX_CON_CORREO).map(candidato), ...deAswo].sort(
      (a, b) => (a.km ?? Infinity) - (b.km ?? Infinity),
    ),
    sinCorreo: publicas
      .filter((f) => !f.correo && f.km <= RADIO_KM)
      .slice(0, MAX_SIN_CORREO)
      .map(candidato),
    soloPractica,
  };
}
