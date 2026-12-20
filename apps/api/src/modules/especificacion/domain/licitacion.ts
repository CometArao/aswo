import { CLAVES_PARTIDA, comunaEn, pideObraCompleta, type CampoObra, type Ficha, type ItemLicitacion, type LineaLista, type VistaLicitacion } from '@aswo/contracts';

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
  if (pideObraCompleta(l)) return { ficha, sumadas: 0 };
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

/** Obras guardadas antes: el ítem único con la obra completa había quedado como una partida «lista». */
export function sinObraCompleta(ficha: Ficha, l: VistaLicitacion | null): Ficha {
  if (!l || !pideObraCompleta(l)) return ficha;
  const deLicitacion = (p: Ficha['partidas'][number]) => {
    const datos = Object.values(p.datos).filter((d) => d.estado !== 'falta');
    return datos.length > 0 && datos.every((d) => 'origen' in d && d.origen.tipo === 'licitacion');
  };
  const partidas = ficha.partidas.filter((p) => !deLicitacion(p));
  return partidas.length === ficha.partidas.length ? ficha : { ...ficha, partidas };
}

const recortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/**
 * Reparte lo que trae la licitación en los datos de la obra: comuna, alcance, lugar y
 * documentos. Solo llena lo que falta; lo leído de la especificación o confirmado no se toca.
 * La fecha requerida no está en el portal (el plazo de entrega lo ofrece el proveedor).
 */
export function datosDeLicitacion(ficha: Ficha, l: VistaLicitacion): { ficha: Ficha; llenados: CampoObra[] } {
  const origen = (cita: string) => ({ tipo: 'licitacion' as const, codigo: l.codigo, item: 0, cita: recortar(cita, 300) });
  const comuna = l.comuna ? comunaEn(l.comuna) || l.comuna : null;
  const lugar = [l.direccion, l.comuna, l.region].filter(Boolean).join(', ');
  const agil = Boolean(l.compraAgil);
  const docs = [...l.documentos.administrativos, ...l.documentos.tecnicos, ...l.documentos.economicos];
  const propuestos: Partial<Record<CampoObra, { valor: string; cita: string }>> = {
    comuna: comuna ? { valor: comuna, cita: `Comuna del organismo: ${l.comuna}` } : undefined,
    alcance: l.descripcion ? { valor: recortar(l.descripcion, 600), cita: `Descripción de la licitación: ${l.descripcion}` } : undefined,
    condiciones_sitio: lugar
      ? { valor: recortar(agil ? `Dirección de entrega: ${lugar}.` : `Dirección del organismo comprador: ${lugar}. Revisa en las bases el lugar de entrega.`, 400), cita: `${agil ? 'Dirección de entrega' : 'Organismo demandante'}: ${lugar}` }
      : undefined,
    documentos: agil
      ? {
          valor: recortar(`Compra Ágil ${l.codigo} en Mercado Público. Archivos publicados: ${l.compraAgil!.archivos.join('; ') || 'ninguno'}.`, 600),
          cita: `Archivos publicados: ${l.compraAgil!.archivos.join('; ') || 'ninguno'}`,
        }
      : {
          valor: recortar(
            `Bases de la licitación ${l.codigo} en Mercado Público${docs.length ? `. Para ofertar pide: ${docs.join('; ')}` : ''}. Ante diferencias, mandan las bases y sus aclaraciones.`,
            600,
          ),
          cita: `Antecedentes para incluir en la oferta: ${docs.join('; ') || 'ver bases'}`,
        },
  };
  const obra = { ...ficha.obra };
  const llenados: CampoObra[] = [];
  for (const [campo, p] of Object.entries(propuestos) as Array<[CampoObra, { valor: string; cita: string } | undefined]>) {
    if (!p || obra[campo].estado !== 'falta') continue;
    obra[campo] = { estado: 'leido', valor: p.valor, unidad: null, origen: origen(p.cita) };
    llenados.push(campo);
  }
  return { ficha: { ...ficha, obra }, llenados };
}

/** Los ítems con cantidad como materiales de la lista, listos para cotizar. */
export function lineasDeLicitacion(l: VistaLicitacion): LineaLista[] {
  if (pideObraCompleta(l)) return [];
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
