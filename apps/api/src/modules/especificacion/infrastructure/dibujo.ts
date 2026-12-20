/** Lo que se mide o se lee de un plano. Achurados, cotas y bloques pesan mucho más y no se usan. */
const SE_USA = /^(LINE|LWPOLYLINE|POLYLINE|VERTEX|SEQEND|TEXT|MTEXT|CIRCLE|ARC|INSERT)$/;
const ENTIDAD = /^\s*0\s*$/;

/**
 * Solo las entidades del dibujo que se leen. Un DWG convertido llega a 190 MB, casi todo achurados,
 * y pasarlo entero a texto deja sin memoria al servidor.
 */
export function soloDibujo(dxf: Uint8Array): Uint8Array {
  const b = Buffer.from(dxf.buffer, dxf.byteOffset, dxf.byteLength);
  const lineaAntes = (i: number) => b.subarray(b.lastIndexOf('\n', i - 1) + 1, i).toString('latin1');
  let inicio = b.indexOf('\nENTITIES');
  while (inicio >= 0 && !/^\s*2\s*$/.test(lineaAntes(inicio))) inicio = b.indexOf('\nENTITIES', inicio + 1);
  if (inicio < 0) return dxf;

  const partes: Buffer[] = [Buffer.from('0\nSECTION\n2\nENTITIES\n')];
  let desde = b.indexOf('\n', inicio + 1) + 1;
  let usa = false;
  let codigo = true;
  // Los DXF van de a dos líneas, código y valor: un 0 en un código parte otra entidad.
  for (let pos = desde; pos > 0 && pos < b.length; ) {
    const fin = b.indexOf(10, pos);
    const hasta = fin < 0 ? b.length : fin;
    if (codigo && hasta - pos <= 5 && ENTIDAD.test(b.toString('latin1', pos, hasta))) {
      const finTipo = b.indexOf(10, hasta + 1);
      const tipo = b.toString('latin1', hasta + 1, finTipo < 0 ? b.length : finTipo).trim();
      if (usa) partes.push(b.subarray(desde, pos));
      desde = pos;
      usa = SE_USA.test(tipo);
      if (tipo === 'ENDSEC') {
        partes.push(Buffer.from('0\nENDSEC\n'));
        usa = false;
        break;
      }
    }
    codigo = !codigo;
    pos = hasta + 1;
  }
  if (usa) partes.push(b.subarray(desde));
  return Buffer.concat(partes);
}
