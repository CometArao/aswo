import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Agente } from '../src/modules/agente/application/agente.ts';
import { textoDePdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { Obras } from '../src/modules/especificacion/application/obras.ts';
import { ObrasEnMemoria } from '../src/modules/especificacion/infrastructure/obras-en-memoria.ts';

/** PDF mínimo, con una página por texto, para no guardar documentos ajenos. */
function crearPdf(paginas: string[]): Uint8Array {
  const objetos: string[] = [];
  const hijos = paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objetos.push('<< /Type /Catalog /Pages 2 0 R >>');
  objetos.push(`<< /Type /Pages /Kids [${hijos}] /Count ${paginas.length} >>`);
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  paginas.forEach((texto, i) => {
    objetos.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    );
    const contenido = `BT /F1 12 Tf 50 780 Td (${texto}) Tj ET`;
    objetos.push(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`);
  });
  let pdf = '%PDF-1.4\n';
  const posiciones = objetos.map((o, i) => {
    const posicion = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return posicion;
  });
  const inicio = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}

test('extrae el texto por página, con tildes', async () => {
  const paginas = await textoDePdf(crearPdf(['Superficie a aislar: 120 m2', 'Aislación térmica de 50 mm']));
  assert.equal(paginas.length, 2);
  assert.match(paginas[0]!, /120 m2/);
  assert.match(paginas[1]!, /Aislación térmica de 50 mm/);
});

test('un PDF sin texto termina en un aviso claro', async () => {
  const sinUso = { completar: async () => assert.fail('no debe llamar a la IA') };
  const obras = new Obras(new ObrasEnMemoria(), new Agente(sinUso), textoDePdf);
  await assert.rejects(obras.crear(crearPdf([''])), /escaneado/);
  await assert.rejects(obras.crear(new Uint8Array([1, 2, 3])), /No se pudo abrir/);
});
