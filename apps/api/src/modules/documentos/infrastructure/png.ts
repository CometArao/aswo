import { deflateSync } from 'node:zlib';

const FIRMA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const TABLA_CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  TABLA_CRC[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLA_CRC[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length, 0);
  const cabecera = Buffer.from(tipo, 'ascii');
  const cuerpo = Buffer.concat([cabecera, datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo), 0);
  return Buffer.concat([largo, cuerpo, crc]);
}

/**
 * Convierte píxeles crudos RGBA/RGB/Gris (como entrega `unpdf.extractImages`) a PNG válido en Node puro,
 * reescalando si supera `maxAncho` para mantener bajo el consumo de RAM y tokens.
 */
export function rgbaAPng(
  datos: Uint8ClampedArray | Uint8Array,
  anchoOrig: number,
  altoOrig: number,
  maxAncho = 1400,
): Buffer {
  const canales = Math.max(1, Math.round(datos.length / (anchoOrig * altoOrig)));
  const escala = anchoOrig > maxAncho ? maxAncho / anchoOrig : 1;
  const ancho = Math.max(1, Math.round(anchoOrig * escala));
  const alto = Math.max(1, Math.round(altoOrig * escala));

  // Color type 2 = RGB (3 bytes/px). Ahorra ~25% frente a RGBA y tesseract/visión lo leen directo.
  const filaBytes = ancho * 3 + 1;
  const crudo = Buffer.allocUnsafe(filaBytes * alto);
  for (let y = 0; y < alto; y++) {
    const sy = Math.min(altoOrig - 1, Math.floor(y / escala));
    const destinoFila = y * filaBytes;
    crudo[destinoFila] = 0; // sin filtro PNG
    for (let x = 0; x < ancho; x++) {
      const sx = Math.min(anchoOrig - 1, Math.floor(x / escala));
      const src = (sy * anchoOrig + sx) * canales;
      const dst = destinoFila + 1 + x * 3;
      if (canales >= 3) {
        crudo[dst] = datos[src]!;
        crudo[dst + 1] = datos[src + 1]!;
        crudo[dst + 2] = datos[src + 2]!;
      } else {
        const g = datos[src]!;
        crudo[dst] = g;
        crudo[dst + 1] = g;
        crudo[dst + 2] = g;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(crudo, { level: 6 });
  return Buffer.concat([FIRMA, bloque('IHDR', ihdr), bloque('IDAT', idat), bloque('IEND', Buffer.alloc(0))]);
}
