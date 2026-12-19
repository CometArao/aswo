import { DOCUMENTOS_VACIOS, type ItemLicitacion, type VistaLicitacion } from '@aswo/contracts';
import { horaChile, type FichaPortal } from './ficha-portal.ts';

const MAX_ITEMS = 300;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** La API marca las horas con «Z», pero son hora de Chile: el cierre de las 15:30 viene como 15:30Z. */
const hora = (v: unknown) => {
  const t = texto(v);
  return t ? (horaChile(t.replace(/Z$|[+-]\d{2}:\d{2}$/, '')) ?? t) : null;
};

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
        detalle: null,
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
    publicada: hora(periodo.startDate),
    cierre: hora(periodo.endDate),
    adjudicacion: hora(obj(t.awardPeriod).endDate),
    items,
    url: urlFicha(codigo),
    consultada: ahora,
    comuna: null,
    plazos: [],
    criterios: [],
    documentos: DOCUMENTOS_VACIOS,
    pago: null,
    garantias: null,
    subcontratacion: null,
    urlAdjuntos: null,
  };
}

const plazo = (f: FichaPortal, nombre: string) => f.plazos.find((p) => p.nombre === nombre)?.fecha ?? null;

/**
 * Junta la API (datos estructurados) con la ficha pública (detalle de cada ítem, comuna,
 * plazos, criterios y documentos). Basta una de las dos. null si no vino ninguna.
 */
export function combinarLicitacion(
  codigo: string,
  api: VistaLicitacion | null,
  ficha: FichaPortal | null,
  ahora: string,
): VistaLicitacion | null {
  if (!ficha?.nombre) return api;
  const base: VistaLicitacion = api ?? {
    codigo,
    nombre: ficha.nombre.slice(0, 300),
    descripcion: ficha.descripcion?.slice(0, 2000) ?? null,
    estado: ficha.estado,
    tipo: ficha.tipo,
    organismo: ficha.organismo,
    region: ficha.region,
    direccion: ficha.direccion,
    publicada: null,
    cierre: null,
    adjudicacion: null,
    items: [],
    url: urlFicha(codigo),
    consultada: ahora,
    comuna: null,
    plazos: [],
    criterios: [],
    documentos: DOCUMENTOS_VACIOS,
    pago: null,
    garantias: null,
    subcontratacion: null,
    urlAdjuntos: null,
  };
  // Los ítems de la ficha vienen en el mismo orden que en la API y traen lo que escribió el organismo.
  const items: ItemLicitacion[] = ficha.items.length
    ? ficha.items.slice(0, MAX_ITEMS).map((f, i) => ({
        descripcion: base.items[i]?.descripcion ?? f.producto,
        cantidad: f.cantidad ?? base.items[i]?.cantidad ?? null,
        unidad: f.unidad ?? base.items[i]?.unidad ?? null,
        categoria: f.categoria ?? base.items[i]?.categoria ?? null,
        detalle: f.detalle && f.detalle.toLowerCase() !== f.producto.toLowerCase() ? f.detalle : null,
      }))
    : base.items;
  return {
    ...base,
    estado: ficha.estado ?? base.estado,
    descripcion: base.descripcion ?? ficha.descripcion?.slice(0, 2000) ?? null,
    direccion: ficha.direccion ?? base.direccion,
    region: ficha.region ?? base.region,
    comuna: ficha.comuna,
    publicada: plazo(ficha, 'Publicación') ?? base.publicada,
    cierre: plazo(ficha, 'Cierre de ofertas') ?? base.cierre,
    adjudicacion: plazo(ficha, 'Adjudicación') ?? base.adjudicacion,
    items,
    plazos: ficha.plazos,
    criterios: ficha.criterios,
    documentos: ficha.documentos,
    pago: ficha.pago,
    garantias: ficha.garantias,
    subcontratacion: ficha.subcontratacion,
    urlAdjuntos: ficha.urlAdjuntos,
  };
}
