import { NOMBRE_TIENDA } from '@aswo/contracts';
import type { Herramientas } from '../../agente/domain/herramientas.ts';
import type { Catalogo } from '../../catalogo/application/catalogo.ts';
import { paginasRelevantesParaChat } from '../../documentos/domain/chunker.ts';
import type { Obra } from './obras.ts';

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Hasta aquí el documento ya va completo en cada mensaje: no hay nada que buscar. */
const PAGINAS_A_LA_VISTA = 12;

/** Consultas del agente sobre la obra. El presupuesto lo suma el código, no la IA. */
export function herramientasDeObra(obra: Pick<Obra, 'lista' | 'paginas'>, catalogo: Pick<Catalogo, 'buscar'>): Herramientas {
  return {
    buscar_catalogo: async (consulta) => {
      const { productos, parecidos } = await catalogo.buscar({ q: consulta.slice(0, 100), pagina: 1 });
      const precios = productos.flatMap((p) => p.precio ?? []);
      return {
        datos: {
          consulta,
          parecidos,
          productos: productos.slice(0, 8).map((p) => ({
            nombre: p.nombre,
            marca: p.marca,
            unidad: p.unidad,
            precioConIva: p.precio,
            tienda: NOMBRE_TIENDA[p.tienda],
          })),
        },
        titulo: `Buscó «${consulta}» en el catálogo`,
        detalle: productos.length
          ? `${contar(productos.length, parecidos ? 'producto parecido' : 'producto', parecidos ? 'productos parecidos' : 'productos')}${
              precios.length ? `, desde ${pesos(Math.min(...precios))}` : ''
            }`
          : 'Sin resultados',
      };
    },
    ...(obra.lista.length
      ? {
          calcular_presupuesto: async () => {
            const conPrecio = obra.lista.flatMap((l) => (l.referencia === null ? [] : [{ ...l, total: Math.round(l.referencia * l.cantidad) }]));
            const sinPrecio = obra.lista.filter((l) => l.referencia === null).map((l) => l.nombre);
            const total = conPrecio.reduce((s, l) => s + l.total, 0);
            return {
              datos: {
                totalReferenciaConIva: total,
                materiales: obra.lista.length,
                masCaros: conPrecio
                  .sort((a, b) => b.total - a.total)
                  .slice(0, 8)
                  .map(({ nombre, cantidad, unidad, total: t }) => ({ nombre, cantidad, unidad, total: t })),
                sinPrecio,
                nota: 'Precios publicados por tiendas. El precio final lo pone cada proveedor al cotizar.',
              },
              titulo: 'Sumó tu lista con precios de referencia',
              detalle: `${pesos(total)} con IVA${sinPrecio.length ? `, sin contar ${contar(sinPrecio.length, 'material', 'materiales')} sin precio` : ''}`,
            };
          },
        }
      : {}),
    ...(obra.paginas.length > PAGINAS_A_LA_VISTA
      ? {
          buscar_en_documento: async (consulta) => {
            const paginas = paginasRelevantesParaChat(obra.paginas, consulta, 3);
            return {
              datos: paginas.map((p) => ({ pagina: p.pagina, texto: p.texto.slice(0, 3500) })),
              titulo: `Buscó «${consulta}» en la especificación`,
              detalle: `Leyó las páginas ${paginas.map((p) => p.pagina).join(', ')} de ${obra.paginas.length}`,
            };
          },
        }
      : {}),
  };
}
