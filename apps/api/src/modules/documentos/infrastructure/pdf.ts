import { createHash } from 'node:crypto';
import { extractImages, extractText, getDocumentProxy } from 'unpdf';
import { leerImagenesPagina, type OpcionesOcr } from './ocr.ts';
import { rgbaAPng } from './png.ts';

export interface ExtraccionPdf {
  sha256: string;
  paginas: string[];
  paginasEscaneadas: number[];
  paginasVisuales: number[];
}

export interface OpcionesExtraccion {
  ocr?: OpcionesOcr;
  alAvanzar?: (info: { etapa: 'extrayendo' | 'ocr'; procesadas: number; totales: number; visuales: number }) => void | Promise<void>;
  /** Límite de páginas escaneadas/visuales a pasar por OCR/visión en una misma corrida. */
  maxPaginasOcr?: number;
}

const CONCURRENCIA_OCR = 2;
const UMBRAL_ESCANEADA = 60;
const PISTA_TABLA_IMAGEN = /\b(ficha|especificaci[oó]n|luminaria|foco|inversor|panel|solera|demarcaci[oó]n|se[nñ]al|detalle|esquema|cuadro|tabla|cotas|caracter[ií]sticas)\b/i;

export const sha256De = (archivo: Uint8Array): string => createHash('sha256').update(archivo).digest('hex');

/** Texto de cada página, en orden, para poder citar la página exacta. */
export async function textoDePdf(archivo: Uint8Array): Promise<string[]> {
  // Se copia porque la librería se queda con el buffer que recibe.
  const pdf = await getDocumentProxy(new Uint8Array(archivo));
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((p) => p.replaceAll('\0', ''));
}

/**
 * Extracción híbrida para PDFs digitales (con texto y tablas incrustadas como imagen)
 * y PDFs escaneados (como resoluciones o EETT antiguas sin capa de texto).
 */
export async function extraerDocumentoPdf(
  archivo: Uint8Array,
  opciones: OpcionesExtraccion = {},
): Promise<ExtraccionPdf> {
  const sha256 = sha256De(archivo);
  const pdf = await getDocumentProxy(new Uint8Array(archivo));
  const { text } = await extractText(pdf, { mergePages: false });
  const paginas = text.map((p) => p.replaceAll('\0', ''));
  const totales = paginas.length;

  await opciones.alAvanzar?.({ etapa: 'extrayendo', procesadas: totales, totales, visuales: 0 });

  const escaneadas: number[] = [];
  const visuales: number[] = [];

  // Fase rápida: clasifica páginas sin decodificar todas las imágenes en memoria a la vez.
  for (let i = 0; i < totales; i++) {
    const numPag = i + 1;
    const textoLimpio = paginas[i]!.trim();
    if (textoLimpio.length < UMBRAL_ESCANEADA) {
      escaneadas.push(numPag);
    } else if (textoLimpio.length < 1600 || PISTA_TABLA_IMAGEN.test(textoLimpio)) {
      visuales.push(numPag);
    }
  }

  // En PDFs mixtos, prioriza siempre las escaneadas y luego las candidatas visuales con tabla/esquema.
  const candidatas = [...escaneadas, ...visuales].slice(0, opciones.maxPaginasOcr ?? 120);
  const escaneadasSet = new Set(escaneadas);
  const visualesDetectadas: number[] = [];

  if (candidatas.length) {
    let procesadas = 0;
    const totalCola = candidatas.length;
    const siguiente = async (): Promise<void> => {
      while (candidatas.length) {
        const numPag = candidatas.shift()!;
        const esEscaneada = escaneadasSet.has(numPag);
        const imgs = await extractImages(pdf, numPag).catch(() => []);
        const relevantes = imgs
          .filter((img) => img.width >= 260 && img.height >= 160)
          .sort((a, b) => b.width * b.height - a.width * a.height)
          .slice(0, esEscaneada ? 2 : 1);

        if (relevantes.length) {
          if (!esEscaneada) visualesDetectadas.push(numPag);
          const pngs = relevantes.map((img) => rgbaAPng(img.data, img.width, img.height, esEscaneada ? 1200 : 1100));
          const recuperado = await leerImagenesPagina(pngs, numPag, !esEscaneada, opciones.ocr).catch(() => '');
          if (recuperado.trim()) {
            const marca = !esEscaneada ? '\n\n[Texto extraído de imagen/tabla en esta página]\n' : '';
            paginas[numPag - 1] = `${paginas[numPag - 1]!.trim()}${marca}${recuperado.replaceAll('\0', '').trim()}`.trim();
          }
        }
        procesadas++;
        if (procesadas % 2 === 0 || procesadas === totalCola) {
          await opciones.alAvanzar?.({
            etapa: 'ocr',
            procesadas,
            totales: totalCola,
            visuales: visualesDetectadas.length,
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCIA_OCR, candidatas.length) }, siguiente));
  }

  return {
    sha256,
    paginas,
    paginasEscaneadas: escaneadas,
    paginasVisuales: visualesDetectadas,
  };
}
