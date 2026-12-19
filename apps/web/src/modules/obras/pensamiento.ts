import {
  comunaEn,
  faltaEnPedido,
  FORMAS_PAGO,
  type CambioPedido,
  type Mensaje,
  type Panel,
  type VistaObra,
} from '@aswo/contracts';

export type IconoPaso = 'leer' | 'alcance' | 'catalogo' | 'ubicacion' | 'calculo' | 'documento' | 'compra' | 'validar';

export interface PasoPensamiento {
  titulo: string;
  detalle: string;
  icono: IconoPaso;
  /** Etiqueta corta de categoría para mostrar como chip en modo detallado. */
  etiqueta: string;
}

export interface PlanPensamiento {
  enfoque: string;
  pasos: PasoPensamiento[];
}

const MATERIALES_CLAVE = [
  'cemento',
  'arena',
  'ripio',
  'gravilla',
  'hormigón',
  'hormigon',
  'mortero',
  'fierro',
  'acero',
  'malla',
  'osb',
  'terciado',
  'pino',
  'madera',
  'viga',
  'metalcon',
  'perfil',
  'volcanita',
  'yeso',
  'cartón',
  'carton',
  'lana',
  'aislante',
  'poliestireno',
  'plumavit',
  'zinc',
  'techo',
  'techumbre',
  'teja',
  'ladrillo',
  'bloque',
  'cerámica',
  'ceramica',
  'porcelanato',
  'piso',
  'adhesivo',
  'pegamento',
  'frague',
  'pintura',
  'esmalte',
  'látex',
  'latex',
  'sellador',
  'pasta',
  'tornillo',
  'clavo',
  'perno',
  'fijación',
  'puerta',
  'ventana',
  'pvc',
  'cañería',
  'tubo',
  'cable',
  'enchufe',
  'interruptor',
  'grifería',
  'llave',
  'saco',
  'plancha',
  'tira',
  'rollo',
];

const TRABAJOS_CLAVE = [
  'ampliación',
  'ampliacion',
  'ampliar',
  'pieza',
  'dormitorio',
  'baño',
  'bano',
  'cocina',
  'tabique',
  'muro',
  'pared',
  'radier',
  'losa',
  'piso',
  'techo',
  'techumbre',
  'cielo',
  'terraza',
  'quincho',
  'reja',
  'cerco',
  'bodega',
  'cobertizo',
  'remodelar',
  'remodelación',
  'remodelacion',
  'construir',
  'levantar',
  'instalar',
  'pintar',
  'aislar',
  'enchapar',
  'revestir',
];

const recorte = (texto: string, max = 52) => {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function extraerCoincidencias(texto: string, lista: string[]): string[] {
  const t = texto.toLowerCase();
  const hallados: string[] = [];
  for (const palabra of lista) {
    if (new RegExp(`\\b${palabra}`, 'i').test(t)) {
      const limpia = palabra.normalize('NFC');
      if (!hallados.some((h) => h.startsWith(limpia.slice(0, 5)))) hallados.push(limpia);
    }
    if (hallados.length >= 4) break;
  }
  return hallados;
}

/**
 * Construye una línea de pensamiento adaptada al mensaje real y al contexto de la obra.
 * Distingue intención (materiales, proyecto, logística, cotización/ofertas, especificación,
 * consulta general o fuera de alcance) para no mostrar siempre los mismos pasos genéricos.
 */
export function planearPensamiento(mensaje: string, obra: VistaObra): PlanPensamiento {
  const t = mensaje.toLowerCase().trim();
  const materiales = extraerCoincidencias(mensaje, MATERIALES_CLAVE);
  const trabajos = extraerCoincidencias(mensaje, TRABAJOS_CLAVE);
  const comuna = comunaEn(mensaje);
  const medidas = mensaje.match(/\b\d+(?:[.,]\d+)?\s*(?:m2|m²|mt2|m3|m³|cm|mm|m|x\s*\d+(?:[.,]\d+)?)\b/gi)?.slice(0, 3) ?? [];
  const cantidades = mensaje.match(/\b\d+(?:[.,]\d+)?\b/g)?.slice(0, 4) ?? [];

  const hablaEntrega =
    Boolean(comuna) ||
    /\b(despacho|despachar|retiro|retirar|direcci[oó]n|calle|av\.?|avenida|pasaje|comuna|entrega|entregar|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|ma[nñ]ana|semana|fecha|contado|cr[eé]dito|transferencia|factura|rut|giro)\b/i.test(t);
  const hablaCompra =
    /\b(cotiza|cotizaci[oó]n|proveedor|ferreter[ií]a|oferta|barat|caro|precio|presupuesto|cu[aá]nto|total|orden|compra|aprobar|pago|comprobante|despachado|recib)\b/i.test(t);
  const hablaEspecificacion =
    /\b(especificaci[oó]n|eett|pdf|partida|p[aá]gina|ficha|cubicaci[oó]n|cubicar|norma|dise[nñ]o|espesor|rendimiento)\b/i.test(t);
  const hablaLista =
    /\b(lista|agrega|agregar|sumar|quitar|sacar|cambiar|reemplazar|necesito|comprar|material|falta|recomienda|sugiere|opci[oó]n|alternativa)\b/i.test(t);
  const esSaludoOEstado =
    /^(hola|buenas|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|hey|ola|gracias|ok|vale|listo|perfecto|dale|s[ií]|no|qu[eé] sigue|c[oó]mo vamos|qu[eé] falta|ayuda)[!.?\s]*$/i.test(t);

  const esDominioObra =
    materiales.length > 0 ||
    trabajos.length > 0 ||
    hablaEntrega ||
    hablaCompra ||
    hablaEspecificacion ||
    hablaLista ||
    esSaludoOEstado;

  const faltanPedido = faltaEnPedido(obra.pedido);
  const resumenObra = obra.lista.length
    ? `${plural(obra.lista.length, 'material', 'materiales')} en lista`
    : obra.paginas
      ? `Especificación de ${plural(obra.paginas, 'página', 'páginas')}`
      : 'Pedido recién iniciado';

  // 1. Mensaje fuera del dominio de obra / abastecimiento
  if (!esDominioObra) {
    return {
      enfoque: 'Validando alcance',
      pasos: [
        {
          titulo: 'Leyendo tu mensaje',
          detalle: `«${recorte(mensaje)}»`,
          icono: 'leer',
          etiqueta: 'Entrada',
        },
        {
          titulo: 'Evaluando relación con tu obra',
          detalle: 'Comprobando si trata de materiales, cubicación, entrega o compras',
          icono: 'alcance',
          etiqueta: 'Alcance',
        },
        {
          titulo: 'Aplicando reglas del asistente',
          detalle: 'Este agente solo responde sobre abastecimiento y tu proyecto actual',
          icono: 'validar',
          etiqueta: 'Reglas',
        },
        {
          titulo: 'Preparando respuesta breve',
          detalle: `Manteniendo el foco en «${recorte(obra.nombre, 34)}» (${resumenObra})`,
          icono: 'leer',
          etiqueta: 'Respuesta',
        },
      ],
    };
  }

  // 2. Saludo / confirmación / "¿qué sigue?"
  if (esSaludoOEstado) {
    return {
      enfoque: 'Revisando avance',
      pasos: [
        {
          titulo: `Revisando estado de «${recorte(obra.nombre, 28)}»`,
          detalle: resumenObra,
          icono: 'leer',
          etiqueta: 'Contexto',
        },
        {
          titulo: 'Verificando requisitos del pedido',
          detalle: faltanPedido.length
            ? `Aún falta completar: ${faltanPedido.join(', ')}`
            : 'Ubicación, entrega y forma de pago ya están definidos',
          icono: 'ubicacion',
          etiqueta: 'Pedido',
        },
        {
          titulo: 'Calculando el siguiente paso más útil',
          detalle: 'Preparando una respuesta directa para ayudarte a avanzar',
          icono: 'validar',
          etiqueta: 'Siguiente paso',
        },
      ],
    };
  }

  // 3. Especificación técnica / PDF / partidas / cubicación
  if (hablaEspecificacion || (obra.paginas > 0 && !materiales.length && !hablaEntrega && !hablaCompra)) {
    return {
      enfoque: 'Análisis técnico',
      pasos: [
        {
          titulo: 'Interpretando consulta técnica',
          detalle: `«${recorte(mensaje)}»`,
          icono: 'leer',
          etiqueta: 'Consulta',
        },
        {
          titulo: obra.paginas ? `Revisando especificación (${plural(obra.paginas, 'página', 'páginas')})` : 'Revisando ficha de obra',
          detalle: obra.ficha.partidas.length
            ? `Cruzando con ${plural(obra.ficha.partidas.length, 'partida', 'partidas')} y datos confirmados`
            : 'Buscando datos técnicos, partidas y requisitos registrados',
          icono: 'documento',
          etiqueta: 'Especificación',
        },
        {
          titulo: 'Contrastando rendimientos y cubicaciones',
          detalle: medidas.length ? `Medidas detectadas: ${medidas.join(', ')}` : 'Verificando unidades y cantidades respaldadas',
          icono: 'calculo',
          etiqueta: 'Cubicación',
        },
        {
          titulo: 'Validando citas y cifras',
          detalle: 'Confirmando que cada dato citado exista en el documento o tu ficha',
          icono: 'validar',
          etiqueta: 'Verificación',
        },
      ],
    };
  }

  // 4. Datos de ubicación, despacho, fecha o forma de pago (puro o combinado)
  if (hablaEntrega && !trabajos.length && !materiales.length) {
    const detectado = [
      comuna ? `Comuna: ${comuna}` : null,
      /\bretiro|retirar\b/i.test(t) ? 'Retiro en tienda' : /\bdespacho|despachar|calle|av\.?|avenida\b/i.test(t) ? 'Con despacho' : null,
      /\bcr[eé]dito\b/i.test(t) ? 'Pago a crédito' : /\bcontado|transferencia\b/i.test(t) ? 'Pago al contado' : null,
    ].filter(Boolean);

    return {
      enfoque: 'Logística y pedido',
      pasos: [
        {
          titulo: 'Extrayendo datos logísticos',
          detalle: detectado.length ? detectado.join(' · ') : `«${recorte(mensaje)}»`,
          icono: 'ubicacion',
          etiqueta: 'Ubicación',
        },
        {
          titulo: comuna ? `Validando cobertura en ${comuna}` : 'Validando comuna y dirección',
          detalle: 'Contrastando con comunas de Chile y condiciones de entrega',
          icono: 'ubicacion',
          etiqueta: 'Cobertura',
        },
        {
          titulo: 'Evaluando modalidad del pedido',
          detalle: 'Comprobando si califica como Pedido rápido (inmediato) o Compra calzada',
          icono: 'calculo',
          etiqueta: 'Modalidad',
        },
        {
          titulo: 'Actualizando panel de Pedido',
          detalle: faltanPedido.length
            ? `Revisando pendientes (${faltanPedido.join(', ')})`
            : 'Verificando que esté todo listo para buscar ferreterías',
          icono: 'validar',
          etiqueta: 'Sincronización',
        },
      ],
    };
  }

  // 5. Cotización, proveedores, ofertas, precios, OC, factura o entrega
  if (hablaCompra && !materiales.length && !trabajos.length) {
    return {
      enfoque: 'Cotización y compra',
      pasos: [
        {
          titulo: 'Leyendo tu consulta de compra',
          detalle: `«${recorte(mensaje)}»`,
          icono: 'leer',
          etiqueta: 'Consulta',
        },
        {
          titulo: 'Revisando situación actual del pedido',
          detalle: `${resumenObra}${obra.pedido.comuna ? ` · ${obra.pedido.comuna}` : ''}`,
          icono: 'compra',
          etiqueta: 'Estado',
        },
        {
          titulo: 'Analizando precios, proveedores y plazos',
          detalle: 'Comparando referencias, ofertas vigentes y condiciones de despacho',
          icono: 'calculo',
          etiqueta: 'Comparación',
        },
        {
          titulo: 'Verificando reglas de aprobación',
          detalle: 'Preparando recomendación clara sin enviar nada sin tu OK',
          icono: 'validar',
          etiqueta: 'Control',
        },
      ],
    };
  }

  // 6. Proyecto constructivo ("levantar pieza", "radier", "ampliación", "tabique")
  if (trabajos.length) {
    return {
      enfoque: 'Planificando materiales',
      pasos: [
        {
          titulo: `Interpretando proyecto: ${trabajos.slice(0, 2).join(', ')}`,
          detalle: medidas.length ? `Dimensiones detectadas: ${medidas.join(', ')}` : `«${recorte(mensaje)}»`,
          icono: 'leer',
          etiqueta: 'Proyecto',
        },
        {
          titulo: 'Desglosando materiales necesarios',
          detalle: materiales.length
            ? `Incluyendo ${materiales.join(', ')} y complementos de obra`
            : 'Identificando obra gruesa, fijaciones y terminaciones base',
          icono: 'calculo',
          etiqueta: 'Desglose',
        },
        {
          titulo: 'Buscando productos reales en el catálogo',
          detalle: 'Cruzando opciones con stock y precios en Easy, Sodimac, Imperial y Construmart',
          icono: 'catalogo',
          etiqueta: 'Catálogo',
        },
        ...(hablaEntrega
          ? [
              {
                titulo: comuna ? `Anotando entrega en ${comuna}` : 'Anotando condiciones de entrega',
                detalle: 'Guardando ubicación y pago en el panel de Pedido',
                icono: 'ubicacion' as const,
                etiqueta: 'Entrega',
              },
            ]
          : []),
        {
          titulo: 'Verificando cantidades y preguntas clave',
          detalle: 'Revisando qué confirmar contigo para afinar la lista antes de cotizar',
          icono: 'validar',
          etiqueta: 'Validación',
        },
      ],
    };
  }

  // 7. Materiales específicos / cantidades / cambios en la lista
  return {
    enfoque: 'Buscando materiales',
    pasos: [
      {
        titulo: materiales.length
          ? `Identificando: ${materiales.join(', ')}`
          : 'Identificando materiales solicitados',
        detalle: cantidades.length
          ? `Cantidades detectadas: ${cantidades.join(', ')} · ${resumenObra}`
          : `Revisando contra tu lista actual (${resumenObra})`,
        icono: 'leer',
        etiqueta: 'Materiales',
      },
      {
        titulo: 'Consultando catálogo de ferreterías',
        detalle: 'Buscando coincidencias exactas, marcas y formatos comerciales',
        icono: 'catalogo',
        etiqueta: 'Catálogo',
      },
      ...(hablaEntrega
        ? [
            {
              titulo: comuna ? `Actualizando entrega en ${comuna}` : 'Actualizando datos de entrega y pago',
              detalle: 'Validando comuna, modalidad y forma de pago del pedido',
              icono: 'ubicacion' as const,
              etiqueta: 'Logística',
            },
          ]
        : [
            {
              titulo: 'Calculando precios de referencia',
              detalle: 'Comparando alternativas disponibles con IVA incluido',
              icono: 'calculo' as const,
              etiqueta: 'Precios',
            },
          ]),
      {
        titulo: 'Armando recomendaciones y siguiente paso',
        detalle: 'Validando reglas y preparando tarjetas listas para sumar',
        icono: 'validar',
        etiqueta: 'Respuesta',
      },
    ],
  };
}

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
  const pasos: PasoPensamiento[] = [];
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
