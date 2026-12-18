import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerEspecificacion } from '../src/index.ts';
import { textoDePdf } from '../src/pdf.ts';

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

test('extrae el texto por página y la cita se comprueba contra el PDF', async () => {
  const paginas = await textoDePdf(crearPdf(['Superficie a aislar: 120 m2', 'Aislación térmica de 50 mm']));
  assert.equal(paginas.length, 2);
  assert.match(paginas[1]!, /Aislación térmica de 50 mm/);
  const { especificacion, descartes } = await leerEspecificacion(paginas, async () =>
    JSON.stringify({
      superficie: { m2: 120, pagina: 1, cita: 'aislar: 120 m2' },
      capas: [{ capa: 'aislante', espesorMm: 50, pagina: 2, cita: 'Aislación térmica de 50 mm' }],
    }),
  );
  assert.deepEqual(descartes, []);
  assert.equal(especificacion.superficieM2, 120);
  assert.equal(especificacion.capas[0]?.espesorMm, 50);
});

test('un PDF sin texto termina en un aviso claro', async () => {
  const paginas = await textoDePdf(crearPdf(['']));
  await assert.rejects(leerEspecificacion(paginas, async () => '{}'), /escaneado/);
});
