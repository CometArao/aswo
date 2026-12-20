import { z } from 'zod';
import { comunaEn, DOCUMENTOS_VACIOS, MAX_PLANOS, type AdjuntoLicitacion, type DestinoAdjunto, type VistaLicitacion } from '@aswo/contracts';
import { horaChile } from './ficha-portal.ts';

const MAX_ITEMS = 300;
const texto = z.string().trim().nullish();

/** Lo que se usa de la API de Compra Ágil. Los proveedores que cotizan no se leen. */
const Respuesta = z.object({
  payload: z.object({
    nombre: z.string().trim().min(1),
    descripcion: texto,
    estado: z.object({ glosa: texto }).nullish(),
    convocatoria: z
      .object({ estado_convocatoria: z.number().nullish(), fecha_cierre_primer_llamado: texto, fecha_cierre_segundo_llamado: texto })
      .nullish(),
    fechas: z.object({ fecha_publicacion: texto, fecha_cierre: texto }).nullish(),
    entrega: z.object({ direccion_entrega: texto, plazo_entrega_dias: z.number().nullish() }).nullish(),
    documentos: z.array(z.object({ nombre: texto })).nullish(),
    presupuesto: z.object({ moneda: texto, presupuesto_estimado: z.number().nullish() }).nullish(),
    institucion: z.object({ organismo_comprador: texto, nombre_region: texto }).nullish(),
    productos_solicitados: z
      .array(
        z.object({
          codigo_producto: z.union([z.number(), z.string()]).nullish(),
          nombre: texto,
          descripcion: texto,
          cantidad: z.number().nullish(),
          unidad_medida: texto,
        }),
      )
      .nullish(),
  }),
});

/** Las Compras Ágiles llevan «COT» en el código: 2395-1371-COT26. */
export const esCompraAgil = (codigo: string) => /-COT\d{2}$/.test(codigo);

export const urlCompraAgil = (codigo: string) => `https://buscador.mercadopublico.cl/ficha?code=${encodeURIComponent(codigo)}`;

/** «2026-12-21 10:00» en hora de Chile → ISO. */
const fecha = (t: string | null | undefined) => (t ? horaChile(t) : null);

/** Convierte la respuesta de la API en lo que mostramos. null si no viene como se espera. */
export function leerCompraAgil(codigo: string, respuesta: unknown, ahora: string): VistaLicitacion | null {
  const r = Respuesta.safeParse(respuesta);
  if (!r.success) return null;
  const c = r.data.payload;
  const publicada = fecha(c.fechas?.fecha_publicacion);
  const primero = fecha(c.convocatoria?.fecha_cierre_primer_llamado);
  const segundo = fecha(c.convocatoria?.fecha_cierre_segundo_llamado);
  const organismo = c.institucion?.organismo_comprador || null;
  const moneda = c.presupuesto?.moneda;
  return {
    codigo,
    nombre: c.nombre.slice(0, 300),
    descripcion: c.descripcion?.slice(0, 2000) || null,
    estado: c.estado?.glosa || null,
    tipo: 'Compra Ágil',
    organismo,
    region: c.institucion?.nombre_region || null,
    direccion: c.entrega?.direccion_entrega || null,
    publicada,
    cierre: c.convocatoria?.estado_convocatoria === 2 ? (segundo ?? fecha(c.fechas?.fecha_cierre)) : (fecha(c.fechas?.fecha_cierre) ?? primero),
    adjudicacion: null,
    items: (c.productos_solicitados ?? []).slice(0, MAX_ITEMS).flatMap((p) => {
      const nombre = p.nombre || p.descripcion;
      if (!nombre) return [];
      return [
        {
          descripcion: nombre.slice(0, 200),
          cantidad: p.cantidad && p.cantidad > 0 ? p.cantidad : null,
          unidad: p.unidad_medida || null,
          categoria: p.codigo_producto ? String(p.codigo_producto) : null,
          detalle: p.descripcion && p.descripcion.toLowerCase() !== nombre.toLowerCase() ? p.descripcion.slice(0, 300) : null,
        },
      ];
    }),
    url: urlCompraAgil(codigo),
    consultada: ahora,
    // La API no trae la comuna. Solo se deduce cuando compra una municipalidad, que la lleva en el nombre.
    comuna: organismo && /municipalidad/i.test(organismo) ? comunaEn(organismo) || null : null,
    plazos: [
      { nombre: 'Publicación', fecha: publicada },
      { nombre: 'Cierre del primer llamado', fecha: primero },
      { nombre: 'Cierre del segundo llamado', fecha: segundo },
    ].flatMap((p) => (p.fecha ? [{ nombre: p.nombre, fecha: p.fecha }] : [])),
    criterios: [],
    documentos: DOCUMENTOS_VACIOS,
    pago: null,
    garantias: null,
    subcontratacion: null,
    urlAdjuntos: null,
    compraAgil: {
      presupuesto: !moneda || moneda === 'CLP' ? (c.presupuesto?.presupuesto_estimado ?? null) : null,
      entregaDias: c.entrega?.plazo_entrega_dias ?? null,
      archivos: (c.documentos ?? []).flatMap((d) => (d.nombre ? [d.nombre.slice(0, 200)] : [])).slice(0, 40),
    },
  };
}

const ListaAdjuntos = z.object({
  payload: z.object({
    files: z.array(z.object({ id: z.string().regex(/^[0-9A-Fa-f-]{36}$/), nombreArchivo: z.string().trim().min(1) })).max(100),
  }),
});

const extension = (n: string) => /\.([a-z0-9]+)$/i.exec(n)?.[1]?.toLowerCase() ?? '';
const PLANO = /plano|l[aá]mina|planta|elevaci|cortes?\b|arquitectura|\bdwg\b/i;
const ITEMIZADO = /itemiz|presupuest|cubicaci|partidas/i;
const ESPECIFICACION = /especificaci|(?:^|[^a-z])eett(?:[^a-z]|$)|e\.e\.t\.t|t[eé]rminos de referencia|\btdr\b|bases t[eé]cnicas|requerimiento|ficha t[eé]cnica/i;
/** Lo que nunca es la especificación aunque sea el único PDF. */
const NO_ES = /foto|imagen|decreto|resoluci|certificado|declaraci|formulario|anexo|cotizaci|carta|cedula|c[eé]dula/i;

/**
 * Decide dónde va cada adjunto, con el nombre y la extensión: una especificación (PDF o Word),
 * un itemizado (Excel o PDF) y los planos (DWG, DXF o PDF). Lo demás queda para leer.
 * Si ningún archivo se llama como especificación y hay uno solo que puede serlo, se usa ese.
 */
export function clasificarAdjuntos(archivos: Array<{ id: string; nombre: string }>): AdjuntoLicitacion[] {
  const r: AdjuntoLicitacion[] = archivos.map((a) => {
    const ext = extension(a.nombre);
    let destino: DestinoAdjunto = 'otro';
    if (ext === 'dwg' || ext === 'dxf') destino = 'planos';
    else if (ext === 'xlsx') destino = ITEMIZADO.test(a.nombre) || !NO_ES.test(a.nombre) ? 'itemizado' : 'otro';
    else if (ext === 'pdf') {
      if (ITEMIZADO.test(a.nombre)) destino = 'itemizado';
      else if (ESPECIFICACION.test(a.nombre)) destino = 'especificacion';
      else if (PLANO.test(a.nombre) && !NO_ES.test(a.nombre)) destino = 'planos';
    } else if (ext === 'docx' && ESPECIFICACION.test(a.nombre) && !NO_ES.test(a.nombre)) destino = 'especificacion';
    return { ...a, destino };
  });
  // Una sola especificación y un solo itemizado: el Excel antes que el PDF.
  const primera = (d: DestinoAdjunto, orden: (a: AdjuntoLicitacion) => number = () => 0) => {
    const con = r.filter((a) => a.destino === d).sort((a, b) => orden(a) - orden(b));
    for (const a of con.slice(1)) a.destino = 'otro';
  };
  primera('itemizado', (a) => (extension(a.nombre) === 'xlsx' ? 0 : 1));
  // Primero el PDF: el Word se pasa a PDF y pierde sus imágenes.
  primera('especificacion', (a) => (extension(a.nombre) === 'pdf' ? 0 : 1));
  if (!r.some((a) => a.destino === 'especificacion')) {
    const posibles = r.filter((a) => a.destino === 'otro' && ['pdf', 'docx'].includes(extension(a.nombre)) && !NO_ES.test(a.nombre));
    if (posibles.length === 1) posibles[0]!.destino = 'especificacion';
  }
  let planos = 0;
  for (const a of r) if (a.destino === 'planos' && ++planos > MAX_PLANOS) a.destino = 'otro';
  return r;
}

/** La lista de adjuntos que entrega el portal. null si no viene como se espera. */
export function leerAdjuntos(respuesta: unknown): AdjuntoLicitacion[] | null {
  const r = ListaAdjuntos.safeParse(respuesta);
  if (!r.success) return null;
  return clasificarAdjuntos(r.data.payload.files.map((f) => ({ id: f.id, nombre: f.nombreArchivo.slice(0, 200) })));
}
