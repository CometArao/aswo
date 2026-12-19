import type { ItemLicitacion, VistaLicitacion } from '@aswo/contracts';

const MAX_ITEMS = 300;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Ficha pública de la licitación, donde la persona descarga las bases. */
export const urlFicha = (codigo: string) =>
  `https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=${encodeURIComponent(codigo)}`;

/** Último dato de la categoría: «Combustibles / … / Diesel» → «Diesel». */
const ultimo = (t: string) => t.split('/').map((p) => p.trim()).filter(Boolean).at(-1) ?? t;

/**
 * Convierte la respuesta OCDS de Mercado Público en lo que mostramos. Solo con código:
 * los datos vienen del portal y la IA no los toca. null si la licitación no viene.
 */
export function leerOcds(codigo: string, respuesta: unknown, ahora: string): VistaLicitacion | null {
  const r = obj(respuesta);
  const releases = Array.isArray(r.releases) ? r.releases : Array.isArray(r.records) ? r.records : [];
  const release = obj(obj(releases.at(-1)).compiledRelease ?? releases.at(-1));
  const t = obj(release.tender);
  const nombre = texto(t.title);
  if (!nombre) return null;

  const partes = Array.isArray(release.parties) ? release.parties.map(obj) : [];
  const comprador =
    partes.find((p) => Array.isArray(p.roles) && p.roles.includes('buyer')) ?? obj(t.procuringEntity);
  const direccion = obj(comprador.address);
  const legal = texto(obj(comprador.identifier).legalName);

  const items: ItemLicitacion[] = (Array.isArray(t.items) ? t.items : []).slice(0, MAX_ITEMS).flatMap((i) => {
    const it = obj(i);
    const descripcion = texto(it.description);
    if (!descripcion) return [];
    const cantidad = typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : null;
    return [
      {
        descripcion: ultimo(descripcion).slice(0, 200),
        cantidad,
        unidad: texto(obj(it.unit).name),
        categoria: texto(obj(it.classification).id),
      },
    ];
  });

  const periodo = obj(t.tenderPeriod);
  return {
    codigo,
    nombre: nombre.slice(0, 300),
    descripcion: texto(t.description)?.slice(0, 2000) ?? null,
    // El portal antepone un número: «7-Desierta (o art. 3 ó 9 Ley 19.886)» → «Desierta».
    estado: (texto(t.statusDetails) ?? texto(t.status))?.replace(/^\d+\s*-\s*/, '').replace(/\s*\(.*\)$/, '') || null,
    tipo: texto(t.procurementMethodDetails),
    organismo: legal ?? texto(comprador.name)?.split('|')[0]!.trim() ?? null,
    region: texto(direccion.region),
    direccion: texto(direccion.streetAddress),
    publicada: texto(periodo.startDate),
    cierre: texto(periodo.endDate),
    adjudicacion: texto(obj(t.awardPeriod).endDate),
    items,
    url: urlFicha(codigo),
    consultada: ahora,
  };
}
