import type { Comparacion, ItemCotizado } from '@aswo/contracts';

/** Bajo esta parte de lo que cobran los demás, parece un error y no una ganga. */
const MUY_BAJO_TOTAL = 0.5;
const MUY_BAJO_UNITARIO = 1 / 3;
/** Contra el precio de tienda se exige más distancia: es solo una referencia y puede ser de otro formato. */
const LEJOS_DE_TIENDA = 5;
const IVA = 1.19;

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const mediana = (n: number[]) => {
  const o = [...n].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

/**
 * Ofertas cuyo precio parece mal escrito, con la razón. Sale de comparar con las demás y, si no hay con qué,
 * con el precio de tienda del material. No dice que el proveedor se equivocó: dice que hay que preguntarle.
 */
export function preciosRaros(
  c: Pick<Comparacion, 'ofertas' | 'items'>,
  pedidos: ReadonlyArray<Pick<ItemCotizado, 'nombre' | 'referencia'>>,
): Map<string, string> {
  const raros = new Map<string, string>();
  const vigentes = c.ofertas.filter((o) => o.vigente && o.total > 0);
  const ids = new Set(vigentes.map((o) => o.id));
  // ASWO recorta los nombres a 200 letras.
  const tienda = new Map(pedidos.map((i) => [i.nombre.slice(0, 200), i.referencia]));
  for (const o of vigentes) {
    const porMaterial = c.items.flatMap((i) => {
      const suyo = i.precios.find((p) => p.oferta === o.id);
      if (!suyo?.precio) return [];
      const otros = i.precios.flatMap((p) => (p.oferta !== o.id && p.precio && ids.has(p.oferta) ? [p.precio] : []));
      if (otros.length) {
        const comun = mediana(otros);
        return suyo.precio < comun * MUY_BAJO_UNITARIO
          ? [`cobra ${pesos(suyo.precio)} por ${i.nombre} y los demás cerca de ${pesos(comun)}, sin IVA`]
          : [];
      }
      const referencia = (tienda.get(i.nombre) ?? 0) / IVA;
      const lejos = suyo.precio < referencia / LEJOS_DE_TIENDA || suyo.precio > referencia * LEJOS_DE_TIENDA;
      return referencia && !suyo.alternativa && lejos
        ? [`cobra ${pesos(suyo.precio)} por ${i.nombre} y en tiendas cuesta cerca de ${pesos(referencia)}, sin IVA`]
        : [];
    })[0];
    if (porMaterial) {
      raros.set(o.id, porMaterial);
      continue;
    }
    const comparables = vigentes.filter((x) => x.id !== o.id && x.faltan.length === o.faltan.length).map((x) => x.total);
    if (comparables.length && o.total < mediana(comparables) * MUY_BAJO_TOTAL) {
      raros.set(o.id, `su total es menos de la mitad que el de las demás, cerca de ${pesos(mediana(comparables))}`);
    }
  }
  return raros;
}
