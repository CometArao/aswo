import { strFromU8, unzipSync } from 'fflate';
import PDFDocument from 'pdfkit';

/** Tope de lo descomprimido: un Word chico puede esconder un XML enorme. */
const MAX_XML = 40 * 1024 * 1024;
const MAX_TEXTO = 400_000;

const entidades = (t: string) =>
  t
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

/**
 * El texto de un .docx, sin librerías: es un ZIP con XML. Cada párrafo en su renglón y las
 * celdas de una tabla separadas por « | », para que la lectura vea las columnas.
 */
export function textoDocx(bytes: Uint8Array): string {
  return leerDocx(bytes).texto;
}

const MAX_IMAGENES = 8;
const MAX_IMAGEN = 6 * 1024 * 1024;

/** Texto e imágenes de un Word: hay especificaciones que pegan la lista de materiales como captura. */
export function leerDocx(bytes: Uint8Array): { texto: string; imagenes: Uint8Array[] } {
  let total = 0;
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(bytes, {
      filter: (f) => {
        const sirve =
          f.name === 'word/document.xml' || (/^word\/media\/[^/]+\.(png|jpe?g)$/i.test(f.name) && f.originalSize <= MAX_IMAGEN);
        if (sirve) total += f.originalSize;
        if (total > MAX_XML) throw new RangeError('grande');
        return sirve;
      },
    });
  } catch {
    throw new Error('El archivo no es un Word (.docx) válido.');
  }
  const xml = zip['word/document.xml'];
  if (!xml) throw new Error('El archivo no es un Word (.docx) válido.');
  let texto = '';
  let celdas = 0;
  for (const m of strFromU8(xml).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<\/w:p>|<w:tc(?=[\s>])|<\/w:tc>|<\/w:tr>/g)) {
    const t = m[0];
    if (m[1] !== undefined) texto += entidades(m[1]);
    else if (t === '<w:tab/>') texto += '\t';
    else if (t.startsWith('<w:tc')) celdas++;
    else if (t === '</w:tc>') {
      celdas = Math.max(0, celdas - 1);
      texto = `${texto.trimEnd()} | `;
    } else if (t === '</w:tr>') texto = `${texto.replace(/ \| $/, '')}\n`;
    // Dentro de una celda, sus párrafos quedan en el mismo renglón de la fila.
    else texto += celdas ? ' ' : '\n';
    if (texto.length > MAX_TEXTO) break;
  }
  const imagenes = Object.keys(zip)
    .filter((n) => n.startsWith('word/media/'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .slice(0, MAX_IMAGENES)
    .map((n) => zip[n]!);
  return {
    texto: texto
      .replace(/(?:\s*\|){2,}\s*/g, ' | ')
      .replace(/^\s*\|\s*|\s*\|\s*$/gm, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    imagenes,
  };
}

/** Lo que la fuente estándar del PDF (WinAnsi) no dibuja se cambia por algo que se lea igual. */
const PARECIDOS: Record<string, string> = { '≥': '>=', '≤': '<=', '±': '+/-', '×': 'x', '÷': '/', '→': '->', '∅': 'Ø', '″': '"', '′': "'" };
const WIN_ANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const dibujable = (t: string) =>
  [...t].map((c) => (c.charCodeAt(0) <= 0xff || WIN_ANSI.has(c) ? c : (PARECIDOS[c] ?? ' '))).join('');

/** Un PDF con el texto y las imágenes del Word: así entra por la misma lectura que una especificación en PDF. */
export function pdfDeTexto(titulo: string, texto: string, imagenes: Uint8Array[] = []): Promise<Uint8Array> {
  return new Promise((resolver, fallar) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: dibujable(titulo) } });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolver(new Uint8Array(Buffer.concat(partes))));
    doc.on('error', fallar);
    doc.font('Helvetica-Bold').fontSize(12).text(dibujable(titulo));
    doc.moveDown();
    doc.font('Helvetica').fontSize(10).text(dibujable(texto), { lineGap: 2 });
    // Cada imagen en su página, a todo el ancho: la lectura las mira como páginas escaneadas.
    for (const img of imagenes) {
      try {
        doc.addPage();
        doc.image(Buffer.from(img), 50, 50, { fit: [495, 740], align: 'center' });
      } catch {
        // Una imagen que pdfkit no entiende (CMYK, dañada) no frena el resto.
      }
    }
    doc.end();
  });
}
