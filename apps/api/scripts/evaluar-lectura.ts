/**
 * Mide cuánto acierta la lectura real con IA en un documento con respuestas conocidas.
 * Necesita OPENCODE_API_KEY en el entorno (nunca en el repositorio).
 *
 *   node --experimental-strip-types scripts/evaluar-lectura.ts ruta/al.pdf scripts/evaluacion/eett-refugios.json
 */
import { readFile } from 'node:fs/promises';
import { Agente } from '../src/modules/agente/application/agente.ts';
import { OpenCode } from '../src/modules/agente/infrastructure/opencode.ts';
import { extraerDocumentoPdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { armarFicha } from '../src/modules/especificacion/domain/ficha.ts';
import { puntuarLectura, type Esperado } from './evaluacion/puntuar.ts';

const [pdf, rutaEsperado] = process.argv.slice(2);
if (!pdf || !rutaEsperado) throw new Error('Uso: evaluar-lectura.ts documento.pdf esperado.json');
const { OPENCODE_API_KEY: clave, OPENCODE_BASE_URL: url, OPENCODE_MODEL: modelo } = process.env;
if (!clave) throw new Error('Falta OPENCODE_API_KEY en el entorno.');

const esperado = JSON.parse(await readFile(rutaEsperado, 'utf8')) as Esperado;
const inicio = Date.now();
const doc = await extraerDocumentoPdf(await readFile(pdf), {
  ocr: { claveIa: clave, urlIa: url, modeloVision: process.env.OPENCODE_VISION_MODEL },
});
const agente = new Agente(new OpenCode({ clave, url, modelo }));
const { lectura, analisis } = await agente.analizarDocumento('evaluacion', doc.paginas, {
  sha256: doc.sha256,
  paginasVisuales: doc.paginasVisuales,
  alAvanzar: (p) => console.error(`${((Date.now() - inicio) / 1000).toFixed(0)} s: ${p.detalle}`),
});
const { ficha } = armarFicha(doc.paginas, lectura);
const { puntajes, total } = puntuarLectura(ficha, esperado);

console.log(`\n${esperado.documento}`);
console.log(`${ficha.partidas.length} partidas con compra · ${analisis.sinLeer?.length ?? 0} sin leer · ${((Date.now() - inicio) / 1000).toFixed(0)} s\n`);
for (const p of puntajes) {
  console.log(`${p.nombre}: ${p.aciertos} de ${p.total} (${Math.round((p.aciertos / Math.max(p.total, 1)) * 100)} %)`);
  for (const f of p.fallas) console.log(`   ✗ ${f}`);
}
console.log(`\nAciertos totales: ${Math.round(total * 100)} %`);
