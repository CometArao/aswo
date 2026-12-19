import { spawn } from 'node:child_process';
import { sinRazonar } from '../../agente/infrastructure/opencode.ts';

export interface OpcionesOcr {
  claveIa?: string | undefined;
  urlIa?: string | undefined;
  modeloVision?: string | undefined;
  buscar?: typeof fetch;
  /** Se comparte entre las páginas de un documento: si la visión no responde, se deja de intentar. */
  fallasVision?: { seguidas: number };
}

const MAX_FALLAS_VISION = 3;

let tesseractDisponible: boolean | null = null;

/** Comprueba una sola vez si el binario `tesseract` está instalado en el sistema (ej. en Docker). */
export async function tieneTesseract(): Promise<boolean> {
  if (tesseractDisponible !== null) return tesseractDisponible;
  tesseractDisponible = await new Promise<boolean>((resolver) => {
    const p = spawn('tesseract', ['--version'], { stdio: 'ignore' });
    p.on('error', () => resolver(false));
    p.on('close', (code) => resolver(code === 0));
  });
  return tesseractDisponible;
}

/** Ejecuta Tesseract en español leyendo el PNG desde stdin (sin archivos temporales en disco). */
export function ocrConTesseract(png: Buffer, idioma = 'spa'): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const proc = spawn('tesseract', ['stdin', 'stdout', '-l', idioma, '--psm', '6'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const salida: Buffer[] = [];
    const errores: Buffer[] = [];
    const timer = setTimeout(() => {
      proc.kill();
      rechazar(new Error('Tiempo agotado en OCR de página.'));
    }, 30_000);

    proc.stdout.on('data', (d: Buffer) => salida.push(d));
    proc.stderr.on('data', (d: Buffer) => errores.push(d));
    proc.on('error', (err) => {
      clearTimeout(timer);
      rechazar(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolver(Buffer.concat(salida).toString('utf8').trim());
      // Si no está el paquete español, intenta inglés/default una vez.
      if (idioma === 'spa' && Buffer.concat(errores).toString('utf8').includes('spa')) {
        return void ocrConTesseract(png, 'eng').then(resolver, rechazar);
      }
      rechazar(new Error(Buffer.concat(errores).toString('utf8').trim() || `Tesseract salió con código ${code}`));
    });
    proc.stdin.end(png);
  });
}

/**
 * Visión selectiva multimodal (compatible con OpenAI/OpenCode):
 * útil para tablas técnicas incrustadas como imagen (fichas de luminarias, cotas) o cuando no hay Tesseract.
 */
export async function transcribirConVision(
  pngs: Buffer[],
  contextoPagina: number,
  opciones: OpcionesOcr,
): Promise<string | null> {
  const { claveIa, urlIa, modeloVision, buscar = fetch } = opciones;
  const fallas = opciones.fallasVision ?? { seguidas: 0 };
  if (!claveIa || !pngs.length || fallas.seguidas >= MAX_FALLAS_VISION) return null;
  const base = urlIa || 'https://opencode.ai/inference/go/openai/v1';
  const modelo = modeloVision || process.env.OPENCODE_VISION_MODEL || process.env.OPENCODE_MODEL || 'deepseek-v4.1-flash';
  try {
    const resp = await buscar(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${claveIa}`,
        'content-type': 'application/json',
        'user-agent': 'aswo-agente-abastecimiento/0.1',
      },
      body: JSON.stringify({
        model: modelo,
        ...sinRazonar(modelo),
        temperature: 0,
        max_tokens: 1800,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `Transcribe fielmente todo el texto, tablas técnicas, especificaciones, unidades (W, V, lm, IP, mm, cm, m², G-20, NCh) y cotas visibles en estas imágenes de la página ${contextoPagina} de una especificación técnica chilena. Devuelve solo el texto transcrito en español, sin inventar valores ilegibles. Si es una foto, un logo o no tiene texto técnico, responde solo NADA.`,
              },
              ...pngs.slice(0, 2).map((png) => ({
                type: 'image_url',
                image_url: { url: `data:image/png;base64,${png.toString('base64')}` },
              })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!resp.ok) {
      fallas.seguidas++;
      return null;
    }
    const json = (await resp.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    } | null;
    fallas.seguidas = 0;
    return json?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    fallas.seguidas++;
    return null;
  }
}

/** Transcribe imágenes de una página usando primero visión selectiva (en tablas) o Tesseract local ($0). */
export async function leerImagenesPagina(
  pngs: Buffer[],
  pagina: number,
  preferirVision: boolean,
  opciones: OpcionesOcr = {},
): Promise<string> {
  if (!pngs.length) return '';
  if (preferirVision && opciones.claveIa) {
    const v = await transcribirConVision(pngs, pagina, opciones);
    // La visión respondió que es una foto: no vale la pena pasarla por OCR.
    if (v) return /^nada\b/i.test(v) ? '' : v;
  }
  if (await tieneTesseract()) {
    const textos: string[] = [];
    for (const png of pngs) {
      const t = await ocrConTesseract(png).catch(() => '');
      if (t) textos.push(t);
    }
    if (textos.length) return textos.join('\n');
  }
  if (!preferirVision && opciones.claveIa) {
    const v = await transcribirConVision(pngs, pagina, opciones);
    if (v && !/^nada\b/i.test(v)) return v;
  }
  return '';
}
