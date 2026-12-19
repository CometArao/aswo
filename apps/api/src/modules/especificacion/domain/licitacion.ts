import { CLAVES_PARTIDA, type Ficha, type ItemLicitacion, type LineaLista, type VistaLicitacion } from '@aswo/contracts';

export const MAX_ITEMS_OBRA = 60;

/** Lo que se muestra de cada ítem: lo que escribió el organismo, si lo hay, dice más que la categoría. */
export const nombreItem = (i: ItemLicitacion) => (i.detalle ?? i.descripcion).slice(0, 200);

/** «Unidad» y «Unidades» son «un»; el resto queda como lo dice el portal. */
export const unidadItem = (u: string | null) => (u && /^unidad(es)?$/i.test(u) ? 'un' : (u?.slice(0, 20) ?? null));

const vacios = () => Object.fromEntries(CLAVES_PARTIDA.map((c) => [c, { estado: 'falta' as const }])) as Ficha['partidas'][number]['datos'];

/**
 * Cada ítem como partida, con la cantidad que pide el portal y su origen. Los códigos que ya
 * están en la ficha no se repiten. Devuelve cuántas se sumaron.
 */
export function partidasDeLicitacion(ficha: Ficha, l: VistaLicitacion): { ficha: Ficha; sumadas: number } {
  const usados = new Set(ficha.partidas.map((p) => p.codigo));
  // Ítems que ya están en la ficha porque vinieron de esta licitación.
  const traidos = new Set(
    ficha.partidas.flatMap((p) =>
      Object.values(p.datos).flatMap((d) => ('origen' in d && d.origen?.tipo === 'licitacion' && d.origen.codigo === l.codigo ? [d.origen.item] : [])),
    ),
  );
  const nombres = new Set(ficha.partidas.map((p) => p.nombre.trim().toLowerCase()));
  const nuevas = l.items.slice(0, MAX_ITEMS_OBRA).flatMap((item, n) => {
    const codigo = ficha.partidas.length ? `L${n + 1}` : String(n + 1);
    if (usados.has(codigo) || traidos.has(n + 1) || nombres.has(nombreItem(item).trim().toLowerCase())) return [];
    const origen = { tipo: 'licitacion' as const, codigo: l.codigo, item: n + 1, cita: `${item.descripcion}${item.detalle ? `: ${item.detalle}` : ''}`.slice(0, 300) };
    const datos = vacios();
    if (item.cantidad !== null) datos.cantidad = { estado: 'leido', valor: item.cantidad, unidad: unidadItem(item.unidad), origen };
    if (item.detalle) datos.materiales = { estado: 'leido', valor: item.detalle.slice(0, 300), unidad: null, origen };
    return [{ codigo, nombre: nombreItem(item), tipo: 'definida' as const, datos }];
  });
  return { ficha: { ...ficha, partidas: [...ficha.partidas, ...nuevas] }, sumadas: nuevas.length };
}

/** Los ítems con cantidad como materiales de la lista, listos para cotizar. */
export function lineasDeLicitacion(l: VistaLicitacion): LineaLista[] {
  return l.items.slice(0, MAX_ITEMS_OBRA).flatMap((item, n) =>
    item.cantidad === null || nombreItem(item).length < 2
      ? []
      : [
          {
            clave: `lic-${n + 1}`,
            nombre: nombreItem(item),
            unidad: unidadItem(item.unidad) ?? 'un',
            cantidad: item.cantidad,
            nota: `Ítem ${n + 1} de la licitación ${l.codigo}${item.detalle ? ` (${item.descripcion})` : ''}`.slice(0, 1000),
            referencia: null,
          },
        ],
  );
}
