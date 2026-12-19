import { FORMAS_PAGO, type CambioPedido, type Mensaje, type NombreHerramienta, type Panel } from '@aswo/contracts';

export type IconoPaso = 'alcance' | 'catalogo' | 'ubicacion' | 'calculo' | 'documento' | 'compra' | 'validar';

export interface PasoPensamiento {
  titulo: string;
  detalle: string;
  icono: IconoPaso;
  /** Etiqueta corta de categoría para mostrar como chip en modo detallado. */
  etiqueta: string;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Cómo se muestra cada consulta que el agente decidió hacer. */
export const DE_HERRAMIENTA: Record<NombreHerramienta, Pick<PasoPensamiento, 'icono' | 'etiqueta'>> = {
  buscar_catalogo: { icono: 'catalogo', etiqueta: 'Catálogo' },
  calcular_presupuesto: { icono: 'calculo', etiqueta: 'Presupuesto' },
  buscar_proveedores: { icono: 'ubicacion', etiqueta: 'Proveedores' },
  comparar_ofertas: { icono: 'compra', etiqueta: 'Ofertas' },
  buscar_en_documento: { icono: 'documento', etiqueta: 'Especificación' },
};

const NOMBRE_DATO: Record<keyof CambioPedido, string> = {
  comuna: 'comuna',
  calle: 'dirección',
  despacho: 'modalidad de entrega',
  fecha: 'fecha requerida',
  pago: 'forma de pago',
};

const PANEL_ETIQUETA: Record<Panel, string> = {
  materiales: 'Materiales',
  especificacion: 'Especificación',
  pedido: 'Pedido',
  ofertas: 'Ofertas',
  compra: 'Compra',
};

/** Construye los pasos realmente ejecutados a partir de lo que devolvió el agente en un turno. */
export function pasosEjecutados(m: Mensaje, tienePropuesta: boolean): PasoPensamiento[] {
  const pasos: PasoPensamiento[] = m.pasos.map(({ herramienta, titulo, detalle }) => ({
    titulo,
    detalle,
    ...DE_HERRAMIENTA[herramienta],
  }));
  if (m.citas.length) {
    pasos.push({
      titulo: `Verificó ${plural(m.citas.length, 'cita', 'citas')} en la especificación`,
      detalle: `Páginas revisadas: ${[...new Set(m.citas.map((c) => c.pagina))].join(', ')}`,
      icono: 'documento',
      etiqueta: 'Citas',
    });
  }
  if (m.anotado && Object.keys(m.anotado).length) {
    const detalle = Object.entries(m.anotado)
      .map(([k, v]) => {
        const nombre = NOMBRE_DATO[k as keyof CambioPedido];
        const valor =
          k === 'despacho'
            ? v
              ? 'con despacho'
              : 'retiro en tienda'
            : k === 'pago'
              ? FORMAS_PAGO[v as keyof typeof FORMAS_PAGO]
              : String(v);
        return `${nombre}: ${valor}`;
      })
      .join(' · ');
    pasos.push({
      titulo: 'Actualizó datos en tu pedido',
      detalle,
      icono: 'ubicacion',
      etiqueta: 'Pedido',
    });
  }
  if (m.agregados?.length) {
    pasos.push({
      titulo: `Sumó ${plural(m.agregados.length, 'material', 'materiales')} a tu lista`,
      detalle: m.agregados.join(', '),
      icono: 'catalogo',
      etiqueta: 'Lista',
    });
  }
  if (m.recomendados.length) {
    const opciones = m.recomendados.reduce((s, r) => s + r.opciones.length, 0);
    const nombres = m.recomendados
      .slice(0, 3)
      .map((r) => r.nombre)
      .join(', ');
    pasos.push({
      titulo: opciones
        ? `Consultó el catálogo (${plural(opciones, 'opción', 'opciones')})`
        : `Sugirió ${plural(m.recomendados.length, 'material', 'materiales')}`,
      detalle: `${nombres}${m.recomendados.length > 3 ? ` y ${m.recomendados.length - 3} más` : ''}`,
      icono: 'catalogo',
      etiqueta: 'Catálogo',
    });
  }
  if (tienePropuesta) {
    pasos.push({
      titulo: 'Preparó una propuesta de dato técnico',
      detalle: 'Queda pendiente de tu aprobación antes de cambiar la ficha',
      icono: 'validar',
      etiqueta: 'Propuesta',
    });
  }
  if (m.panel) {
    pasos.push({
      titulo: `Enfocó la etapa de ${PANEL_ETIQUETA[m.panel]}`,
      detalle: 'Sincronizó el panel de resultados al costado',
      icono: 'compra',
      etiqueta: 'Panel',
    });
  }
  // Si el agente rechazó un tema fuera de alcance, mostrarlo con honestidad.
  if (!pasos.length && /no tiene que ver con tu obra|solo puedo ayudar|fuera de/i.test(m.texto)) {
    pasos.push({
      titulo: 'Validó el alcance del asistente',
      detalle: 'Detectó una consulta fuera de obra o abastecimiento y mantuvo el foco',
      icono: 'alcance',
      etiqueta: 'Alcance',
    });
  }
  return pasos;
}
