/** Lee un PDF con la IA real y mide cuánto demora: pnpm --filter @aswo/api probar:ia ruta/al/archivo.pdf */
import { readFile } from 'node:fs/promises';
import { Agente } from '../src/modules/agente/application/agente.ts';
import { OpenCode } from '../src/modules/agente/infrastructure/opencode.ts';
import { extraerDocumentoPdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { armarFicha, evaluar } from '../src/modules/especificacion/domain/ficha.ts';

const ruta = process.argv[2];
if (!ruta) throw new Error('Falta la ruta del PDF.');
const { OPENCODE_API_KEY: clave, OPENCODE_BASE_URL: url, OPENCODE_MODEL: modelo } = process.env;
const inicio = Date.now();
const segundos = () => `${((Date.now() - inicio) / 1000).toFixed(1)} s`;

const doc = await extraerDocumentoPdf(await readFile(ruta), {
  ocr: { claveIa: clave, urlIa: url, modeloVision: process.env.OPENCODE_VISION_MODEL },
});
console.error(`${segundos()}: ${doc.paginas.length} páginas leídas`);
const agente = new Agente(new OpenCode({ clave, url, modelo }));
const { lectura, analisis } = await agente.analizarDocumento('prueba-local', doc.paginas, {
  sha256: doc.sha256,
  paginasVisuales: doc.paginasVisuales,
  alAvanzar: (p) => console.error(`${segundos()}: ${p.detalle}`),
});
const { ficha, descartes } = armarFicha(doc.paginas, lectura);
console.log(JSON.stringify({ ficha, avance: evaluar(ficha), descartes, alertas: analisis.alertas }, null, 2));
console.error(`${segundos()}: ${ficha.partidas.length} partidas para comprar, ${analisis.sinLeer?.length ?? 0} sin leer`);
