import type { Producto } from '@aswo/contracts';
import { consultas, palabras } from './busqueda.ts';

/** Cosas para usar, limpiar o guardar un material: traen su nombre, pero no son el material. */
const ACCESORIO =
  /^(limpia|limpiador|destapador|sopapo|pastilla|desinfectante|aromatizante|escobilla|cepillo|aireador|repuesto|boquilla|organizador|estante|repisa|mueble|funda|cubre|protector|soporte|adaptador|conector|tijera|corta|cortador|serrucho|sierra|broca|suela|guante|kit|pack|set|juego|adhesivo|pegamento|removedor|quita|sala)/;
/** Desde aquí el nombre ya habla de otra cosa: "Sopapo para baños inodoro". */
const PARA_OTRO = new Set(['para', 'con', 'sobre', 'sin', 'tipo', 'simil']);

/** Las palabras que busca una consulta, para compararlas con un nombre. */
const buscadas = (consulta: string) => [...consulta.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
const calza = (palabra: string | undefined, consulta: string) =>
  palabra !== undefined && buscadas(consulta).some((b) => palabra.startsWith(b));

/**
 * Deja los productos que son el material pedido. Los que parten con su nombre van primero;
 * si no hay, los que parten con otra de las palabras, y si no, los que lo nombran sin ser un accesorio.
 */
export function soloMaterial(busqueda: string, productos: Producto[]): Producto[] {
  const [material, ...resto] = consultas(busqueda);
  if (!material) return [];
  const pideAccesorio = ACCESORIO.test(palabras(busqueda)[0] ?? '');
  const grupos: [Producto[], Producto[], Producto[]] = [[], [], []];
  for (const p of productos) {
    const nombre = palabras(p.nombre);
    const corte = nombre.findIndex((x) => PARA_OTRO.has(x));
    const propio = corte > 0 ? nombre.slice(0, corte) : nombre;
    if (calza(propio[0], material)) grupos[0].push(p);
    else if (!pideAccesorio && ACCESORIO.test(propio[0] ?? '')) continue;
    // Parte con otra cosa y lo nombra después: "WC con sello" no es un sello.
    else if (resto.some((c) => calza(propio[0], c)) && nombre.some((x) => calza(x, material))) continue;
    else if (resto.some((c) => calza(propio[0], c))) grupos[1].push(p);
    else if (propio.some((x) => buscadas(material).includes(x))) grupos[2].push(p);
  }
  return grupos.find((g) => g.length) ?? [];
}
