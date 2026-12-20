import { z } from 'zod';
import { comunaEn, DOCUMENTOS_VACIOS, type VistaLicitacion } from '@aswo/contracts';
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
