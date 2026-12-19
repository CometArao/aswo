import { COMUNAS } from '@aswo/contracts';

export interface Punto {
  lat: number;
  lon: number;
}

const rad = (g: number) => (g * Math.PI) / 180;

/** En línea recta. */
export function km(a: Punto, b: Punto): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

export const comunaCercana = (p: Punto): string =>
  COMUNAS.map(([nombre, , lat, lon]) => ({ nombre, d: km(p, { lat, lon }) })).reduce((a, b) => (b.d < a.d ? b : a)).nombre;
