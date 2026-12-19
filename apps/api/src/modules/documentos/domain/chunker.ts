export interface PartidaChunk {
  /** Orden real de aparición en el documento (nunca colisiona aunque el código se repita). */
  orden: number;
  capituloCodigo: string | null;
  capituloTitulo: string | null;
  codigo: string;
  titulo: string;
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
  partidas: PartidaChunk[];
  bloques: BloqueCapitulo[];
}

/** Grupos chicos: muchas respuestas cortas en paralelo terminan antes que pocas largas. */
const MAX_CHARS_BLOQUE = 6_000;
/** Menos que esto bajo un título no es contenido. */
const MIN_CUERPO = 80;
/** Capítulos que no describen trabajos: no se gasta IA buscándoles materiales. */
const ADMINISTRATIVO =
  /\b(aspectos|disposiciones|antecedentes|condiciones|requisitos)\s+(generales|administrativ[ao]s|previ[ao]s)|^(generalidades|introducci[oó]n|definiciones|documentaci[oó]n|garant[ií]as?|bases administrativas)\b/i;
const LINEA_INDICE = /\.{3,}\s*\d+\s*$/;
const ENCABEZADO_NUM = /^(\d+(?:\.\d+)*)\.?\s+([A-ZÁÉÍÓÚÑ0-9].{2,120})$/;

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

/** Evita falsos positivos tipo "10 Líneas paso de cebra" o fechas "15 de marzo" o "2025 ..." */
function pareceEncabezadoPartida(codigo: string, titulo: string): boolean {
  if (/^\d{4}$/.test(codigo)) return false; // año
  const partes = codigo.split('.');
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

/**
 * Corta una EETT en capítulos y partidas preservando página exacta y orden secuencial único.
 * Si el documento no usa numeración estándar, agrupa limpiamente por bloques de páginas.
 */
export function segmentarDocumento(
  paginas: string[],
  paginasVisuales: ReadonlySet<number> = new Set(),
): DocumentoSegmentado {
  const paginasIndice: number[] = [];
  const partidas: PartidaChunk[] = [];
  let capCodigo: string | null = null;
  let capTitulo: string | null = null;
  let actual: PartidaChunk | null = null;
  const bloquesGenerales: string[] = [];
  let linea0 = 0;
  const cerrar = () => {
    if (!actual) return;
    // Un capítulo sin texto propio es solo un título.
    const esCapitulo = !actual.codigo.includes('.');
    if (!esCapitulo || cuerpoDe(actual).length >= MIN_CUERPO) partidas.push({ ...actual, orden: partidas.length + 1 });
    actual = null;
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
    if (bloquesGenerales.join('\n').length < 11_000 && (numPag <= 14 || !partidas.length)) {
      bloquesGenerales.push(`[Página ${numPag}]\n${textoPag}`);
    }

    for (const [n, lineaCruda] of lineas.entries()) {
      const indice = inicioPagina + n;
      const linea = lineaCruda.trim();
      if (!linea || LINEA_INDICE.test(linea)) continue;

      const match = linea.match(ENCABEZADO_NUM);
      if (match) {
        const codigo = match[1]!;
        const titulo = match[2]!.replace(/:$/, '').trim();
        if (pareceEncabezadoPartida(codigo, titulo)) {
          const nivel = codigo.split('.').length;
          // "12 MESES" en medio de un texto no abre un capítulo: los capítulos avanzan de a poco.
          const salto = nivel === 1 && capCodigo ? Number(codigo) - Number(capCodigo) : 1;
          if (salto >= 1 && salto <= 3) {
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

  // Lo administrativo y los títulos que solo agrupan a otros no llevan materiales.
  const deTrabajo = partidas.filter(
    (p, i) =>
      !ADMINISTRATIVO.test(p.capituloTitulo ?? '') &&
      !(partidas[i + 1]?.codigo.startsWith(`${p.codigo}.`) && cuerpoDe(p).length < MIN_CUERPO),
  );
  const paraLeer = deTrabajo.length >= 2 ? deTrabajo : partidas;

  // Agrupa partidas por capítulo (o divide si un capítulo es muy largo) para llamadas paralelas estables.
  const bloques: BloqueCapitulo[] = [];
  if (partidas.length >= 2) {
    let grupo: PartidaChunk[] = [];
    let chars = 0;
    let capActual = paraLeer[0]!.capituloCodigo;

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

    for (const p of paraLeer) {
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
