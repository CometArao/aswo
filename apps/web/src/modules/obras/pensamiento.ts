import {
  esPregunta,
  FORMAS_PAGO,
  temaDe,
  type AgenteEnCurso,
  type CambioPedido,
  type Mensaje,
  type NombreHerramienta,
  type Panel,
  type VistaObra,
} from '@aswo/contracts';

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

const CONSULTANDO: Record<NombreHerramienta, string> = {
  buscar_catalogo: 'Buscando en el catálogo',
  calcular_presupuesto: 'Calculando tu presupuesto',
  buscar_proveedores: 'Buscando proveedores',
  comparar_ofertas: 'Comparando las ofertas',
  buscar_en_documento: 'Buscando en tu especificación',
};

export interface PasoEnCurso {
  titulo: string;
  detalle: string;
  hecho: boolean;
}

/** Qué está resolviendo, según lo que pidió la persona. */
export function resolviendo(mensaje: string): Pick<PasoEnCurso, 'titulo' | 'detalle'> {
  if (esPregunta(mensaje)) {
    const tema = temaDe(mensaje);
    return { titulo: tema ? `Revisando tu duda sobre ${tema}` : 'Revisando tu pregunta', detalle: 'Solo te respondo, no cambio nada' };
  }
  const t = mensaje.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/\b(quita|saca|elimina|cambia|reemplaza|agrega|anade|suma|resta|deja)\w*/.test(t)) {
    return { titulo: 'Viendo qué cambiar en tu lista', detalle: 'Solo toco lo que pediste' };
  }
  if (/\b(recomienda|recomiendas|necesito|construir|hacer|falta|materiales)\b/.test(t)) {
    return { titulo: 'Eligiendo los materiales', detalle: 'Reviso qué usa este trabajo y qué ya tienes' };
  }
  if (/\b(comuna|despacho|retiro|fecha|para el|contado|credito|direccion)\b/.test(t)) {
    return { titulo: 'Anotando los datos de tu pedido', detalle: 'Y viendo si falta alguno' };
  }
  return { titulo: 'Preparando la respuesta', detalle: 'Reviso que tenga respaldo en tu compra' };
}

/**
 * La línea de pensamiento mientras responde: lo que terminó y lo que hace ahora. No anuncia pasos
 * futuros, porque el agente decide el siguiente recién cuando ve el resultado de este.
 */
export function pasosEnCurso(obra: VistaObra, mensaje: string, e: AgenteEnCurso | null): PasoEnCurso[] {
  const revisa = [
    obra.lista.length ? `${plural(obra.lista.length, 'material', 'materiales')} en tu lista` : '',
    obra.paginas ? 'tu especificación' : '',
    obra.pedido.comuna ? `entrega en ${obra.pedido.comuna}` : '',
  ].filter(Boolean);
  const leer = { titulo: 'Leí tu mensaje', detalle: revisa.length ? `Con ${revisa.join(' · ')}` : 'Compra nueva, sin materiales aún' };
  if (!e) return [{ ...leer, titulo: 'Leyendo tu mensaje', hecho: false }];
  const hechos = [leer, ...e.pasos].map(({ titulo, detalle }) => ({ titulo, detalle, hecho: true }));
  if (e.ahora === 'productos') {
    return [
      ...hechos,
      { titulo: 'Preparé la respuesta', detalle: 'Falta ponerle productos', hecho: true },
      { titulo: 'Buscando los productos para ti', detalle: 'Con precio y foto del catálogo', hecho: false },
    ];
  }
  if (e.ahora === 'piensa') {
    const ahora = e.pasos.length
      ? { titulo: 'Preparando la respuesta', detalle: 'Con lo que encontré' }
      : resolviendo(mensaje);
    return [...hechos, { ...ahora, hecho: false }];
  }
  return [...hechos, { titulo: CONSULTANDO[e.ahora], detalle: e.consulta ?? 'Con los datos de tu compra', hecho: false }];
}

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
  if (m.cambios.length) {
    pasos.push({
      titulo: `Cambió ${plural(m.cambios.length, 'material', 'materiales')} de tu lista`,
      detalle: m.cambios.map((c) => c.antes.nombre).join(', '),
      icono: 'catalogo',
      etiqueta: 'Lista',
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
