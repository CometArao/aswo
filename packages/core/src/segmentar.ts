export interface PartidaChunk {
  /** Orden real de aparición en el documento (nunca colisiona aunque el código se repita). */
  orden: number;
  capituloCodigo: string | null;
  capituloTitulo: string | null;
  codigo: string;
  titulo: string;
  /** Subtítulo que la agrupa dentro del capítulo: «5.1 Muro de mampostería» para la 5.1.1. */
  grupo: string | null;
  paginaInicio: number;
  paginaFin: number;
  texto: string;
  usoVision: boolean;
  /** Primera y última línea, contadas en el documento completo. */
  desde: number;
  hasta: number;
}

export interface BloqueCapitulo {
  indice: number;
  titulo: string;
  paginaInicio: number;
  paginaFin: number;
  texto: string;
  partidas: PartidaChunk[];
}

export interface DocumentoSegmentado {
  paginasIndice: number[];
  bloqueGeneral: string;
  /** Todo lo numerado, también capítulos, subtítulos y secciones administrativas. */
  encabezados: PartidaChunk[];
  /** Solo los trabajos. */
  partidas: PartidaChunk[];
  bloques: BloqueCapitulo[];
}

/** Grupos chicos: muchas respuestas cortas en paralelo terminan antes que pocas largas. */
const MAX_CHARS_BLOQUE = 6_000;
/** Menos que esto bajo un título no es contenido. */
const MIN_CUERPO = 80;
/** Un subtítulo con más texto que esto describe un trabajo, aunque tenga puntos debajo. */
const MAX_INTRO = 400;
/** Secciones que no describen trabajos: no son partidas ni se gasta IA buscándoles materiales. */
const ADMINISTRATIVO = new RegExp(
  '\\b(aspectos|disposiciones|condiciones|requisitos|normas)\\s+(generales|administrativ[ao]s|previ[ao]s|ambientales)(?![\\p{L}])|' +
    '^(?:del?\\s+(?:l[ao]s?\\s+)?)?(?:generalidades|introducci[oó]n|objetivos?|definiciones|glosario|antecedentes|' +
    'documentaci[oó]n|documentaciones|documentos|normativas?|garant[ií]as?|bases administrativas|competencias|personal|' +
    'plazos?|consideraci[oó]n|consideraciones|an[aá]lisis|presentaci[oó]n de (?:la )?ofertas?|adjudicaci[oó]n|licitaci[oó]n|' +
    'requerimientos de (?:salud|seguridad|aseguramiento)|tipo de contrato|formas? de pago|condiciones y t[eé]rminos|' +
    'boletas?|seguros?|responsabilidad|responsabilidades|administrador|libro de obras?|permisos?|multas|carpeta|' +
    'inspecci[oó]n t[eé]cnica|recepci[oó]n|entrega y recepci[oó]n|visita a terreno)(?![\\p{L}])',
  'iu',
);
/** Trabajos que suelen venir dentro de «Generalidades» y sí se compran. */
const TRABAJO_PREVIO =
  /instalaci[oó]n de faenas?|cierr[eo]s?\b|letrero|demolici|excavaci|trazado|replanteo|despeje|escarpe|se[nñ]alizaci/i;
const LINEA_INDICE = /\.{3,}\s*\d+\s*$/;
/** "2 MUROS", "2. MUROS", "2.0 MUROS", "2.1.- Excavación", "2.1) Excavación". */
const ENCABEZADO_NUM = /^(\d+(?:\.\d+)*)(?:\s*[.)–-]+\s*|\s+)([A-ZÁÉÍÓÚÑ0-9«“"].{2,})$/;
/** "2.40 x 1.20 m" y "2.5 mm de espesor" son medidas. */
const MEDIDA = /^[\d.,\s]*(x|mm|cm|mts?|m|ml|m2|m²|m3|m³|kg|lts?|metros?|pulgadas?|%|°)(?![\p{L}])/iu;
/** "2.5 Además, se aplicarán las normas": una frase numerada, no un título. */
const FRASE =
  /^(se|adem[aá]s|tod[ao]s?|el|la|los|las|en|para|cuando|si|no)\s.*(?<![\p{L}])(se|deber\p{L}+|ser[aá]n?|podr[aá]n?|debe|deben)(?![\p{L}])|^se\s/iu;

const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Nombre para mostrar: el título y, si hace falta para distinguirlo, el del subtítulo que la agrupa.
 * «9.1.4 Barniz» → «Barniz (Escaño de madera)». Hace falta si la partida está dentro de un grupo
 * (tres niveles o más) o si otra partida del documento se llama igual.
 */
export function nombreConContexto(p: PartidaChunk, todas: PartidaChunk[]): string {
  const padre = p.grupo?.replace(/^\d+(?:\.\d+)*\s+/, '');
  if (!padre) return p.titulo;
  const repetido = todas.some((o) => o !== p && simple(o.titulo) === simple(p.titulo));
  if (p.codigo.split('.').length < 3 && !repetido) return p.titulo;
  return `${p.titulo} (${padre})`.slice(0, 200);
}

/** Detecta si una página es principalmente Tabla de Contenido / Índice (para no confundirla con partidas reales). */
export function esPaginaIndice(texto: string, numPagina: number): boolean {
  if (numPagina > 10) return false;
  const lineas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lineas.length) return false;
  const conPuntos = lineas.filter((l) => LINEA_INDICE.test(l)).length;
  const tieneTituloIndice = /\b(tabla de contenido|[ií]ndice general|[ií]ndice)\b/i.test(texto);
  return conPuntos >= 4 || (tieneTituloIndice && conPuntos >= 2);
}

/** Texto de la partida, sin su título ni las marcas de página. */
const cuerpoDe = (p: PartidaChunk) =>
  p.texto.split('\n').slice(2).filter((l) => !l.startsWith('[Página') && !/^\s*\d{1,3}\s*$/.test(l)).join('\n').trim();

/** "4.1 Excavaciones: Se ejecutarán…" → Excavaciones. El resto de la línea sigue siendo el texto de la partida. */
const tituloDe = (crudo: string) => {
  const corte = crudo.search(/(?<=\p{L}{3}[)”"]?)[:.]\s*[-–]?\s+(?=\p{Lu})/u);
  return (corte > 0 ? crudo.slice(0, corte) : crudo).replace(/[:.\s]+$/, '').trim();
};

/** Evita falsos positivos tipo "10 Líneas paso de cebra" o fechas "15 de marzo" o "2025 ..." */
function pareceEncabezadoPartida(codigo: string, titulo: string): boolean {
  if (/^\d{4}$/.test(codigo)) return false; // año
  const partes = codigo.split('.');
  if (titulo.length > 120 || !/\p{L}{3}/u.test(titulo) || MEDIDA.test(titulo) || FRASE.test(titulo)) return false;
  if (partes.length === 1) {
    if (/^(de|del|en|a|y|o|con|por|para)\b/i.test(titulo)) return false;
    const n = Number(partes[0]);
    if (n > 40) return false;
    // Un capítulo de primer nivel suele estar en mayúsculas o tener título sustantivo claro.
    const letras = titulo.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
    const mayus = titulo.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length;
    return letras.length >= 4 && mayus / letras.length >= 0.55;
  }
  return partes.length <= 4 && Number(partes[0]) <= 40;
}

/** Agrupa a otras partidas o no dice nada por sí mismo: "5.1 MURO DE MAMPOSTERÍA", "8 PAISAJISMO". */
function esSoloTitulo(p: PartidaChunk, siguiente: PartidaChunk | undefined): boolean {
  const capitulo = !p.codigo.includes('.');
  const cuerpo = cuerpoDe(p).length;
  if (siguiente?.codigo.startsWith(`${p.codigo}.`)) return capitulo || cuerpo < MAX_INTRO;
  return capitulo && cuerpo < MIN_CUERPO;
}

/**
 * Corta una EETT en capítulos y partidas preservando página exacta y orden secuencial único.
 * Si el documento no usa numeración estándar, agrupa limpiamente por bloques de páginas.
 */
export function segmentarDocumento(
  paginas: string[],
  paginasVisuales: ReadonlySet<number> = new Set(),
): DocumentoSegmentado {
  const paginasIndice: number[] = [];
  const encabezados: PartidaChunk[] = [];
  const todas = paginas.flatMap((p) => p.split(/\r?\n/));
  let capCodigo: string | null = null;
  let capTitulo: string | null = null;
  let actual: PartidaChunk | null = null;
  const bloquesGenerales: string[] = [];
  let linea0 = 0;
  const cerrar = () => {
    if (!actual) return;
    encabezados.push({ ...actual, orden: encabezados.length + 1 });
    actual = null;
  };

  /** "1. Obras previas" en minúsculas es un capítulo si lo siguiente numerado es 1.1. */
  const abreCapitulo = (codigo: string, desde: number) => {
    const n = todas.slice(desde + 1, desde + 60).map((l) => l.trim().match(ENCABEZADO_NUM)).find((m) => m?.[1]!.includes('.'));
    return Boolean(n && /^0?1$/.test(n[1]!.split('.')[1]!) && Number(n[1]!.split('.')[0]) === Number(codigo));
  };

  for (let i = 0; i < paginas.length; i++) {
    const numPag = i + 1;
    const textoPag = paginas[i] ?? '';
    const inicioPagina = linea0;
    linea0 += textoPag.split(/\r?\n/).length;
    if (esPaginaIndice(textoPag, numPag)) {
      paginasIndice.push(numPag);
      continue;
    }

    const usoVisionPag = paginasVisuales.has(numPag) || textoPag.includes('[Texto extraído de imagen/tabla');
    const lineas = textoPag.split(/\r?\n/);

    // Las primeras páginas no-índice alimentan siempre la Pasada Global (aspectos generales, normas, permisos).
    if (bloquesGenerales.join('\n').length < 11_000 && (numPag <= 14 || !encabezados.length)) {
      bloquesGenerales.push(`[Página ${numPag}]\n${textoPag}`);
    }

    for (const [n, lineaCruda] of lineas.entries()) {
      const indice = inicioPagina + n;
      const linea = lineaCruda.trim();
      if (!linea || LINEA_INDICE.test(linea)) continue;

      const match = linea.match(ENCABEZADO_NUM);
      if (match) {
        // "2.0 MUROS" es el capítulo 2.
        const codigo = match[1]!.replace(/^(\d+)\.0+$/, '$1');
        const titulo = tituloDe(match[2]!);
        const explicito = codigo !== match[1] || (!codigo.includes('.') && Number(codigo) <= 40 && abreCapitulo(codigo, indice));
        if (pareceEncabezadoPartida(codigo, explicito ? titulo.toUpperCase() : titulo)) {
          const nivel = codigo.split('.').length;
          // "12 MESES" en medio de un texto no abre un capítulo: los capítulos avanzan de a poco.
          const salto = capCodigo ? Number(codigo.split('.')[0]) - Number(capCodigo) : 1;
          // Un punto de otro capítulo lejano es una medida o una referencia. Hacia atrás puede ser un anexo.
          if (nivel === 1 ? salto >= 1 && salto <= 3 : salto <= 3) {
            if (nivel === 1) {
              capCodigo = codigo;
              capTitulo = titulo;
            } else {
              // 3.1 después del capítulo 2: el 3 no trae título, pero no hereda el del 2.
              const propio = codigo.split('.')[0]!;
              const avance = Number(propio) - Number(capCodigo ?? propio);
              if (avance >= 1 && avance <= 3) {
                capCodigo = propio;
                capTitulo = null;
              }
            }
            cerrar();
            actual = {
              orden: 0,
              capituloCodigo: capCodigo ?? codigo.split('.')[0]!,
              capituloTitulo: capTitulo,
              codigo,
              titulo,
              grupo: null,
              paginaInicio: numPag,
              paginaFin: numPag,
              texto: `[Página ${numPag}]\n${linea}\n`,
              usoVision: usoVisionPag,
              desde: indice,
              hasta: indice,
            };
            continue;
          }
        }
      }

      if (actual) {
        if (actual.paginaFin !== numPag) {
          actual.paginaFin = numPag;
          actual.texto += `\n[Página ${numPag}]\n`;
        }
        if (usoVisionPag) actual.usoVision = true;
        actual.hasta = indice;
        actual.texto += `${lineaCruda}\n`;
      }
    }
  }
  cerrar();

  for (const [i, p] of encabezados.entries()) {
    const padre = encabezados.slice(0, i).findLast((x) => x.codigo.includes('.') && p.codigo.startsWith(`${x.codigo}.`));
    if (padre) p.grupo = `${padre.codigo} ${padre.titulo}`;
  }
  // Los capítulos, los subtítulos y lo administrativo ordenan el documento: no son partidas.
  const partidas = encabezados.filter((p, i) => {
    if (esSoloTitulo(p, encabezados[i + 1])) return false;
    if (ADMINISTRATIVO.test(p.titulo)) return false;
    const heredado = [p.capituloTitulo ?? '', p.grupo?.replace(/^\S+ /, '') ?? ''].some((t) => ADMINISTRATIVO.test(t));
    return !heredado || TRABAJO_PREVIO.test(p.titulo);
  });

  // Agrupa partidas por capítulo (o divide si un capítulo es muy largo) para llamadas paralelas estables.
  const bloques: BloqueCapitulo[] = [];
  if (partidas.length && encabezados.length >= 2) {
    let grupo: PartidaChunk[] = [];
    let chars = 0;
    let capActual = partidas[0]!.capituloCodigo;

    const cerrarGrupo = () => {
      if (!grupo.length) return;
      const primero = grupo[0]!;
      const ultimo = grupo.at(-1)!;
      bloques.push({
        indice: bloques.length + 1,
        titulo: primero.capituloTitulo
          ? `${primero.capituloCodigo ?? ''}. ${primero.capituloTitulo}`.trim()
          : `Sección páginas ${primero.paginaInicio}–${ultimo.paginaFin}`,
        paginaInicio: primero.paginaInicio,
        paginaFin: ultimo.paginaFin,
        texto: grupo.map((p) => `### [Orden ${p.orden}] ${p.codigo} ${p.titulo}\n${p.texto.trim()}`).join('\n\n'),
        partidas: grupo,
      });
      grupo = [];
      chars = 0;
    };

    for (const p of partidas) {
      const cambioCap = p.capituloCodigo !== capActual && chars > 3500;
      const excedeTamano = chars + p.texto.length > MAX_CHARS_BLOQUE && grupo.length > 0;
      if (cambioCap || excedeTamano) {
        cerrarGrupo();
        capActual = p.capituloCodigo;
      }
      grupo.push(p);
      chars += p.texto.length;
    }
    cerrarGrupo();
  } else {
    // Fallback para documentos sin numeración de partidas: bloques de páginas por presupuesto de caracteres.
    let inicio = 1;
    let acumulado = '';
    for (let i = 0; i < paginas.length; i++) {
      const numPag = i + 1;
      if (paginasIndice.includes(numPag)) continue;
      const bloquePag = `[Página ${numPag}]\n${paginas[i] ?? ''}\n\n`;
      if (acumulado && acumulado.length + bloquePag.length > MAX_CHARS_BLOQUE) {
        bloques.push({
          indice: bloques.length + 1,
          titulo: `Páginas ${inicio}–${numPag - 1}`,
          paginaInicio: inicio,
          paginaFin: numPag - 1,
          texto: acumulado.trim(),
          partidas: [],
        });
        inicio = numPag;
        acumulado = '';
      }
      acumulado += bloquePag;
    }
    if (acumulado.trim()) {
      bloques.push({
        indice: bloques.length + 1,
        titulo: `Páginas ${inicio}–${paginas.length}`,
        paginaInicio: inicio,
        paginaFin: paginas.length,
        texto: acumulado.trim(),
        partidas: [],
      });
    }
  }

  return {
    paginasIndice,
    bloqueGeneral: bloquesGenerales.join('\n\n').slice(0, 14_000),
    encabezados,
    partidas,
    bloques,
  };
}

/**
 * Para el chat sobre EETT largas (48–83 páginas): selecciona solo las páginas más relevantes
 * a la consulta del usuario + páginas generales, ahorrando >80% de tokens en cada turno.
 */
export function paginasRelevantesParaChat(
  paginas: string[],
  pregunta: string,
  maxPaginas = 10,
): Array<{ pagina: number; texto: string }> {
  if (paginas.length <= maxPaginas) {
    return paginas.map((texto, i) => ({ pagina: i + 1, texto }));
  }

  const palabras = pregunta
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter((w) => w.length >= 2);
  const codigos = pregunta.match(/\b\d+(?:\.\d+)+\b/g) ?? [];

  const puntuadas = paginas.map((texto, idx) => {
    const num = idx + 1;
    const norm = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    let puntos = num <= 3 ? 2 : 0; // primeras páginas suelen traer contexto general
    for (const c of codigos) {
      if (norm.includes(c)) puntos += 12;
    }
    for (const w of palabras) {
      if (norm.includes(w)) puntos += w.length >= 5 ? 3 : 1;
    }
    return { pagina: num, texto, puntos };
  });

  const elegidas = puntuadas
    .sort((a, b) => b.puntos - a.puntos || a.pagina - b.pagina)
    .slice(0, maxPaginas)
    .sort((a, b) => a.pagina - b.pagina);

  return elegidas.map(({ pagina, texto }) => ({ pagina, texto }));
}
