/** PDF mínimo, con las líneas de cada página, para no guardar documentos ajenos. */
export function crearPdf(paginas: string[][]): Uint8Array {
  const objetos: string[] = [];
  const hijos = paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objetos.push('<< /Type /Catalog /Pages 2 0 R >>');
  objetos.push(`<< /Type /Pages /Kids [${hijos}] /Count ${paginas.length} >>`);
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  paginas.forEach((lineas, i) => {
    objetos.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    );
    const texto = lineas.map((l) => `(${l.replace(/[\\()]/g, '\\$&')}) Tj T*`).join('\n');
    const contenido = `BT /F1 10 Tf 15 TL 50 800 Td\n${texto}\nET`;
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
