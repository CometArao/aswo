import PDFDocument from 'pdfkit';
import { FORMAS_PAGO, numeroOrden } from '@aswo/contracts';
import type { Orden } from '../application/cotizaciones.ts';

/** La letra del PDF no trae estos signos y los cambiaría por otros. */
const SIGNOS: Record<string, string> = { '≥': '>=', '≤': '<=', '″': '"', '′': "'", '⌀': 'Ø', '√': 'raíz ', '₂': '2', '₃': '3' };
const limpio = (t: string) =>
  t.normalize('NFC').replace(/[^\n\x20-\x7e\xa0-\xff–—‘’“”•…€™]/g, (c) => SIGNOS[c] ?? '?');

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const cantidad = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 3 });
const dia = (f: string) => f.slice(0, 10).split('-').reverse().join('-');

/** La orden como archivo: es lo que ASWO le muestra al proveedor para que la acepte. */
export function ordenPdf({ compra, comprador, pago, cotizacion, direccion, fecha }: Orden): Promise<Buffer> {
  const { oferta } = compra;
  const doc = new PDFDocument({ size: 'A4', margin: 50, lang: 'es-CL', info: { Title: 'Orden de compra' } });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((ok, mal) => {
    doc.on('data', (p: Buffer) => partes.push(p)).on('end', () => ok(Buffer.concat(partes))).on('error', mal);
  });

  doc.font('Helvetica-Bold').fontSize(20).text('Orden de compra');
  doc.font('Helvetica').fontSize(11).text(`N.º ${numeroOrden(compra.id)}`).moveDown();
  const datos: Array<[string, string | null]> = [
    ['Compra', comprador.nombre],
    ['RUT', comprador.rut],
    ['Giro', comprador.giro],
    ['Dirección', comprador.direccion],
    ['Proveedor', oferta.practica ? `${oferta.proveedor} (de práctica)` : oferta.proveedor],
    ['Cotización', cotizacion],
    ['Entrega', direccion ?? 'Retiro en tienda'],
    ['Fecha requerida', fecha ? dia(fecha) : null],
    ['Forma de pago', pago && FORMAS_PAGO[pago]],
    [
      'Aprobada',
      `${compra.aprobadaPor}, ${new Date(compra.fecha).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}`,
    ],
    ['Condiciones', oferta.condiciones],
    ['Anticipo', oferta.anticipo ? `${cantidad(oferta.anticipo)} %` : null],
  ];
  for (const [nombre, valor] of datos) {
    if (valor) doc.font('Helvetica-Bold').text(`${nombre}: `, { continued: true }).font('Helvetica').text(limpio(valor));
  }
  doc.moveDown();

  const numero = { align: { x: 'right' as const } };
  doc.fontSize(10).table({
    columnStyles: ['*', 90, 80, 85],
    rowStyles: (i) => ({ border: [0, 0, 1, 0], borderColor: '#cccccc', padding: 5, ...(i ? {} : { backgroundColor: '#f1f4f9' }) }),
    data: [
      ['Material', { text: 'Cantidad', ...numero }, { text: 'Neto c/u', ...numero }, { text: 'Neto', ...numero }],
      ...compra.items.map((i) => [
        limpio(i.alternativa ? `${i.nombre}. Alternativa: ${i.alternativa}` : i.nombre),
        { text: limpio(`${cantidad(i.cantidad)} ${i.unidad}`), ...numero },
        { text: pesos(i.precio), ...numero },
        { text: pesos(i.precio * i.cantidad), ...numero },
      ]),
    ],
  });
  doc.moveDown().fontSize(11);
  // El neto de la oferta puede traer el despacho, además de los materiales.
  doc.text(`Neto de la oferta: ${pesos(oferta.neto)}`, { align: 'right' });
  doc.text(`IVA: ${pesos(oferta.iva)}`, { align: 'right' });
  doc.font('Helvetica-Bold').text(`Total: ${pesos(oferta.total)}`, { align: 'right' });
  if (oferta.faltan.length) doc.moveDown().font('Helvetica').text(limpio(`No incluye: ${oferta.faltan.join(', ')}`));
  doc.end();
  return listo;
}
