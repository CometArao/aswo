/** Lee un PDF con la IA real: pnpm --filter @aswo/api probar:ia ruta/al/archivo.pdf */
import { readFile } from 'node:fs/promises';
import { Agente } from '../src/modules/agente/application/agente.ts';
import { OpenCode } from '../src/modules/agente/infrastructure/opencode.ts';
import { textoDePdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { armarFicha, evaluar } from '../src/modules/especificacion/domain/ficha.ts';

const ruta = process.argv[2];
if (!ruta) throw new Error('Falta la ruta del PDF.');
const paginas = await textoDePdf(await readFile(ruta));
const agente = new Agente(
  new OpenCode({
    clave: process.env.OPENCODE_API_KEY,
    url: process.env.OPENCODE_BASE_URL,
    modelo: process.env.OPENCODE_MODEL,
  }),
);
const { ficha, descartes } = armarFicha(paginas, await agente.leer('prueba-local', paginas));
console.log(JSON.stringify({ ficha, avance: evaluar(ficha), descartes }, null, 2));
