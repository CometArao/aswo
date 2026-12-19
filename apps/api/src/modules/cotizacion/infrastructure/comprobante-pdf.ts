import PDFDocument from 'pdfkit';
import { numeroOrden } from '@aswo/contracts';
import type { Comprobante } from '../application/cotizaciones.ts';

const TIPO = { anticipo: 'Anticipo', saldo: 'Saldo', total: 'Total' } as const;

/** Lo que recibe el proveedor por un pago con Fintoc. Deja claro que no hubo dinero. */
export function comprobantePdf({ compra, tipo, monto, por, id, fecha }: Comprobante): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, lang: 'es-CL', info: { Title: 'Comprobante de pago de prueba' } });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((ok, mal) => {
    doc.on('data', (p: Buffer) => partes.push(p)).on('end', () => ok(Buffer.concat(partes))).on('error', mal);
  });
  doc.font('Helvetica-Bold').fontSize(20).text('Comprobante de pago de prueba').moveDown(0.5);
  doc.fontSize(12).text('Fintoc en modo de prueba: no se transfirió dinero.').moveDown();
  const datos = {
    'Orden de compra': numeroOrden(compra.id),
    Proveedor: compra.oferta.proveedor,
    Pago: TIPO[tipo],
    Monto: `$${monto.toLocaleString('es-CL')}`,
    'Registrado por': por,
    Fecha: new Date(fecha).toLocaleString('es-CL', { timeZone: 'America/Santiago' }),
    'Referencia de Fintoc': id,
  };
  for (const [nombre, valor] of Object.entries(datos)) {
    doc.font('Helvetica-Bold').text(`${nombre}: `, { continued: true }).font('Helvetica').text(valor);
  }
  doc.end();
  return listo;
}
