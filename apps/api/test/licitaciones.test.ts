import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codigoLicitacion, enlaceFicha, licitacionCerrada, type VistaLicitacion } from '@aswo/contracts';
import { leerFichaPortal } from '../src/modules/licitaciones/domain/ficha-portal.ts';
import { combinarLicitacion } from '../src/modules/licitaciones/domain/ocds.ts';
import { lineasDeLicitacion, partidasDeLicitacion } from '../src/modules/especificacion/domain/licitacion.ts';
import { armar, catalogo } from './apoyo.ts';
import { MercadoPublico } from '../src/modules/licitaciones/infrastructure/mercado-publico.ts';
import { clasificarAdjuntos } from '../src/modules/licitaciones/domain/compra-agil.ts';
import { pdfDeTexto, textoDocx } from '../src/modules/documentos/infrastructure/docx.ts';

/** Forma de la respuesta OCDS de Mercado Público, con datos inventados. */
const OCDS = {
  releases: [
    {
      parties: [
        {
          name: 'MUNICIPALIDAD DE PRUEBA | Compras',
          identifier: { legalName: 'MUNICIPALIDAD DE PRUEBA' },
          address: { streetAddress: 'Calle Uno 123', region: 'Región de Prueba ' },
          roles: ['procuringEntity', 'buyer'],
        },
      ],
      tender: {
        title: 'Construcción de refugios peatonales',
        description: 'Obras civiles para dos refugios.',
        status: 'active',
        statusDetails: '5-Publicada (o art. 3 ó 9 Ley 19.886)',
        procurementMethodDetails: 'Licitación Pública Entre 100 y 1000 UTM (LE)',
        tenderPeriod: { startDate: '2026-11-02T16:58:32Z', endDate: '2026-11-09T16:00:00Z' },
        items: [
          { description: 'Servicios de construcción / Obras civiles / Refugio peatonal', quantity: 2, unit: { name: 'Unidad' }, classification: { id: '72141100' } },
          { description: '' },
        ],
      },
    },
  ],
};

const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

test('reconoce el código suelto o dentro del enlace de Mercado Público', () => {
  assert.equal(codigoLicitacion(' 1393093-128-le26 '), '1393093-128-LE26');
  assert.equal(codigoLicitacion('https://www.mercadopublico.cl/x.aspx?idlicitacion=2273-65-L126'), '2273-65-L126');
  assert.equal(codigoLicitacion('hola'), null);
});

test('trae la licitación por OCDS, la guarda un rato y explica los errores', async () => {
  const pedidas: string[] = [];
  const mp = new MercadoPublico(async (url) => {
    pedidas.push(String(url));
    return String(url).endsWith('9-9-LE26') ? respuesta({}, 404) : respuesta(OCDS);
  });
  const v = await mp.licitacion('1393093-128-le26');
  assert.equal(v.nombre, 'Construcción de refugios peatonales');
  assert.equal(v.organismo, 'MUNICIPALIDAD DE PRUEBA');
  assert.equal(v.region, 'Región de Prueba');
  assert.equal(v.estado, 'Publicada');
  assert.deepEqual(v.items, [{ descripcion: 'Refugio peatonal', cantidad: 2, unidad: 'Unidad', categoria: '72141100', detalle: null }]);
  assert.match(v.url, /idlicitacion=1393093-128-LE26$/);
  // La API marca con «Z» la hora de Chile: las 16:00 del 9 de noviembre (verano, -03:00).
  assert.equal(v.cierre, '2026-11-09T19:00:00.000Z');
  await mp.licitacion('1393093-128-LE26');
  assert.equal(pedidas.length, 2, 'API y ficha una vez; la segunda vez sale de lo guardado');

  await assert.rejects(mp.licitacion('9-9-LE26'), /No encontré la licitación 9-9-LE26/);
  await assert.rejects(mp.licitacion('drop table'), /Pega un código/);
  const caido = new MercadoPublico(async () => {
    throw new Error('red');
  });
  await assert.rejects(caido.licitacion('1-1-LE26'), /no respondió/);
});

/** Ficha del portal con los mismos id que DetailsAcquisition.aspx, con datos inventados. */
const fila = (n: number, campos: Record<string, string>) =>
  Object.entries(campos)
    .map(([c, v]) => `<span id="grvProducto_ctl0${n}_${c}" class="texto09">${v}</span>`)
    .join('');
const FICHA = `<html><body>
<span id="lblNumLicitacion" class="texto02">777-7-LE26</span>
<span id="lblFicha1Nombre">CIERRE PERIMETRAL PLAZA</span>
<span id="lblFicha1Estado">Publicada</span>
<span id="lblFicha1Descripcion">Materiales para el cierre de la plaza &amp; juegos.</span>
<span id="lblFicha2Direccion">Calle Uno 123</span>
<span id="lblFicha2Comuna">Río Ibáñez</span>
<span id="lblFicha2Region">Región de Prueba</span>
${fila(2, { lblNumero: '1', lblProducto: 'Enrejado de acero', lblCantidad: '1.530', lblUnidad: 'Unidad', lblCategoria: '30103201', lblDescripcion: 'Malla cerco 1,80 x 2,50 m galvanizada' })}
${fila(3, { lblNumero: '2', lblProducto: 'Cemento', lblCantidad: '30', lblUnidad: 'Saco', lblCategoria: '30111601', lblDescripcion: 'Cemento' })}
<span id="lblFicha3Cierre">14-12-2026 15:30:00</span>
<span id="lblFicha3Publicacion">04-12-2026 14:14:49</span>
<span id="lblFicha3SoporteFisico">No hay información</span>
<span id="grvCriterios_ctl02_lblNombreCriterio">Precio</span><span id="grvCriterios_ctl02_lblPonderacion">45%</span>
<span id="grvCriterios_ctl03_lblNombreCriterio">Plazo de entrega</span><span id="grvCriterios_ctl03_lblPonderacion">55%</span>
<span id="grvTecnico_ctl02_lblDescripcion">Formato técnico</span>
<span id="grvDocumentosJuridicos_ctl02_lblDocumento">- Certificado de vigencia</span>
<span id="lblFicha7Plazos">30 días</span><span id="lblFicha7Opciones">Transferencia</span>
<span id="lblMensajeGarantia">No hay información de Garantías</span>
<a onclick="window.open(&#39;../Attachment/ViewAttachment.aspx?enc=AbC%2bdE%3d&amp;x=1&#39;)">Ver adjuntos</a>
</body></html>`;

test('lee la ficha pública del portal por los id de sus campos', () => {
  const f = leerFichaPortal(FICHA);
  assert.equal(f.codigo, '777-7-LE26');
  assert.equal(f.descripcion, 'Materiales para el cierre de la plaza & juegos.');
  assert.equal(f.comuna, 'Río Ibáñez');
  assert.deepEqual(f.items[0], { numero: 1, producto: 'Enrejado de acero', cantidad: 1530, unidad: 'Unidad', categoria: '30103201', detalle: 'Malla cerco 1,80 x 2,50 m galvanizada' });
  assert.equal(f.items.length, 2);
  assert.deepEqual(f.plazos.map((p) => p.nombre), ['Publicación', 'Cierre de ofertas'], 'sin los «No hay información», en orden');
  assert.equal(f.plazos[1]!.fecha, '2026-12-14T18:30:00.000Z');
  assert.deepEqual(f.criterios, [{ nombre: 'Precio', ponderacion: 45 }, { nombre: 'Plazo de entrega', ponderacion: 55 }]);
  assert.deepEqual(f.documentos.tecnicos, ['Formato técnico']);
  assert.deepEqual(f.documentos.contratar, ['Certificado de vigencia']);
  assert.equal(f.pago, '30 días · Transferencia');
  assert.equal(f.garantias, null);
  assert.equal(f.urlAdjuntos, 'https://www.mercadopublico.cl/Procurement/Modules/Attachment/ViewAttachment.aspx?enc=AbC%2bdE%3d');
  assert.equal(leerFichaPortal('<html>otra cosa</html>').nombre, null);
});

test('acepta el enlace «qs=» del portal y solo abre la ficha de Mercado Público', async () => {
  assert.equal(enlaceFicha('https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=r44kZTPdmX6K3tEc9UFAkA=='), 'r44kZTPdmX6K3tEc9UFAkA==');
  assert.equal(enlaceFicha('https://malo.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=r44kZTPdmX6K3tEc9UFAkA=='), null);
  assert.equal(enlaceFicha('https://www.mercadopublico.cl.malo.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=abcdefgh'), null);

  const pedidas: string[] = [];
  const mp = new MercadoPublico(async (url) => {
    pedidas.push(String(url));
    if (String(url).includes('APISOCDS')) return respuesta({}, 404);
    return new Response(FICHA, { status: 200 });
  });
  const v = await mp.licitacion('https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=r44kZTPdmX6K3tEc9UFAkA==');
  assert.equal(v.codigo, '777-7-LE26');
  assert.equal(v.nombre, 'CIERRE PERIMETRAL PLAZA', 'sin la API basta la ficha');
  assert.equal(v.items[0]!.detalle, 'Malla cerco 1,80 x 2,50 m galvanizada');
  assert.equal(v.items[1]!.detalle, null, 'si repite el nombre, no se muestra dos veces');
  assert.equal(v.cierre, '2026-12-14T18:30:00.000Z');
  assert.ok(pedidas.every((u) => u.startsWith('https://www.mercadopublico.cl/') || u.startsWith('https://api.mercadopublico.cl/')));
  assert.equal(pedidas.length, 2, 'la ficha ya leída no se vuelve a pedir');

  const vacia = new MercadoPublico(async () => new Response('<html></html>', { status: 200 }));
  await assert.rejects(vacia.licitacion('https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?qs=zzzzzzzz'), /No pude abrir/);
});

const vistaDe = (items: VistaLicitacion['items']): VistaLicitacion => ({
  ...combinarLicitacion('777-7-LE26', null, leerFichaPortal(FICHA), '2026-12-01T00:00:00Z')!,
  estado: 'Publicada',
  cierre: '2099-12-14T18:30:00.000Z',
  items,
});

test('los ítems pasan a partidas con su origen y a la lista sin repetir', () => {
  const l = vistaDe([
    { descripcion: 'Enrejado de acero', cantidad: 153, unidad: 'Unidad', categoria: null, detalle: 'Malla cerco galvanizada' },
    { descripcion: 'Servicio de instalación', cantidad: null, unidad: null, categoria: null, detalle: null },
  ]);
  const vacia = { partidas: [] } as unknown as Parameters<typeof partidasDeLicitacion>[0];
  const { ficha, sumadas } = partidasDeLicitacion(vacia, l);
  assert.equal(sumadas, 2);
  assert.equal(ficha.partidas[0]!.codigo, '1');
  assert.equal(ficha.partidas[0]!.nombre, 'Malla cerco galvanizada');
  const cantidad = ficha.partidas[0]!.datos.cantidad;
  assert.equal(cantidad.estado, 'leido');
  assert.ok(cantidad.estado === 'leido' && cantidad.valor === 153 && cantidad.unidad === 'un' && cantidad.origen.tipo === 'licitacion');
  assert.equal(ficha.partidas[1]!.datos.cantidad.estado, 'falta');
  assert.equal(partidasDeLicitacion(ficha, l).sumadas, 0, 'pasarlos de nuevo no los repite');
  // Con partidas de la especificación, los ítems llevan otro código para no pisarlas.
  const deEt = { partidas: [{ ...ficha.partidas[0]!, codigo: '1', nombre: 'Excavación', datos: ficha.partidas[1]!.datos }] };
  assert.deepEqual(partidasDeLicitacion(deEt, l).ficha.partidas.map((p) => p.codigo), ['1', 'L1', 'L2']);

  const lineas = lineasDeLicitacion(l);
  assert.equal(lineas.length, 1, 'sin cantidad no se cotiza');
  assert.deepEqual({ ...lineas[0], nota: undefined }, { clave: 'lic-1', nombre: 'Malla cerco galvanizada', unidad: 'un', cantidad: 153, nota: undefined, referencia: null });
});

test('una licitación cerrada no crea partidas ni queda en la obra', async () => {
  const cierre = '2026-12-14T18:30:00.000Z';
  const en = (fecha: string, estado: string | null, c: string | null = cierre) => licitacionCerrada({ estado, cierre: c }, Date.parse(fecha));
  assert.equal(en('2026-12-14T18:29:00Z', 'Publicada'), null);
  // El portal demora en cambiar el estado: manda la hora.
  assert.match(en('2026-12-14T18:30:00Z', 'Publicada')!, /cerró el 14 de diciembre de 2026.*ya no recibe ofertas/);
  for (const estado of ['Cerrada', 'Desierta', 'Adjudicada', 'Revocada', 'Suspendida']) assert.ok(en('2026-12-01T00:00:00Z', estado, null), estado);
  assert.equal(en('2026-12-01T00:00:00Z', null, null), null);

  const ia = { responder: async () => { throw new Error('sin IA'); } } as unknown as Parameters<typeof armar>[0];
  const o = await armar(ia, async () => []);
  const obra = await o.crearSinDocumento();
  const l = vistaDe([{ descripcion: 'Cemento', cantidad: 30, unidad: 'Saco', categoria: null, detalle: null }]);
  await assert.rejects(async () => o.vincularLicitacion(obra.id, { ...l, estado: 'Cerrada' }, true), /cerrada en Mercado Público/);
  await assert.rejects(async () => o.vincularLicitacion(obra.id, { ...l, cierre: '2020-01-01T00:00:00Z' }, true), /ya no recibe ofertas/);
});

test('la obra guarda la licitación, toma la comuna y crea partidas de una vez', async () => {
  const ia = { responder: async () => { throw new Error('sin IA'); } } as unknown as Parameters<typeof armar>[0];
  const o = await armar(ia, async () => []);
  const obra = await o.crearSinDocumento();
  const l = vistaDe([{ descripcion: 'Cemento', cantidad: 30, unidad: 'Saco', categoria: null, detalle: 'Saco de cemento 25 kg' }]);
  const v = await o.vincularLicitacion(obra.id, l, true);
  assert.equal(v.licitacion?.codigo, '777-7-LE26');
  assert.equal(v.pedido.comuna, 'Río Ibáñez');
  assert.equal(v.ficha.partidas.length, 1);
  // Los datos de la obra salen de la licitación, con su origen.
  const datos = v.ficha.obra;
  assert.ok(datos.comuna.estado === 'leido' && datos.comuna.valor === 'Río Ibáñez' && datos.comuna.origen.tipo === 'licitacion');
  assert.ok(datos.alcance.estado === 'leido' && String(datos.alcance.valor).startsWith('Materiales para el cierre'));
  assert.ok(datos.condiciones_sitio.estado === 'leido' && String(datos.condiciones_sitio.valor).includes('Calle Uno 123, Río Ibáñez'));
  assert.ok(datos.documentos.estado === 'leido' && String(datos.documentos.valor).includes('Formato técnico'));
  assert.equal(datos.fecha_requerida.estado, 'falta', 'el portal no dice cuándo se necesitan los materiales');
  await assert.rejects(o.licitacionADatos(obra.id), /ya están en la obra/);
  await assert.rejects(o.licitacionAPartidas(obra.id), /ya están como partidas/);
  const conLista = await o.licitacionALista(obra.id);
  assert.equal(conLista.lista[0]?.clave, 'lic-1');
  assert.equal(conLista.lista[0]?.cantidad, 30);

  const sinPartidas = await o.vincularLicitacion((await o.crearSinDocumento()).id, l, false);
  assert.equal(sinPartidas.ficha.partidas.length, 0, 'con especificación, las partidas salen de ella');
});

test('propone productos parecidos para la lista y la persona decide si los usa', async () => {
  await catalogo.cargar([
    { tienda: 'easy', sku: 'pp1', nombre: 'Malla cerco galvanizada 1,80 x 2,50 m', marca: null, categoria: null, unidad: 'unidad', precio: 24990, precioAl: '2026-12-01', url: null, imagen: 'https://img.aswo.test/malla.jpg', grupo: null },
  ]);
  const ia = { responder: async () => { throw new Error('sin IA'); } } as unknown as Parameters<typeof armar>[0];
  const o = await armar(ia, async () => []);
  const obra = await o.crearSinDocumento();
  await o.guardarEnLista(obra.id, { clave: 'lic-1', nombre: 'Malla cerco urbano 1,80 x 2,50 mts galvanizado', unidad: 'un', cantidad: 153, nota: 'Ítem 1', referencia: null });
  const [s] = await o.parecidosDeLista(obra.id);
  assert.equal(s?.clave, 'lic-1');
  assert.equal(s?.producto.sku, 'pp1');
  // Nada cambia hasta que la persona elige.
  assert.equal((await o.ver(obra.id)).lista[0]!.clave, 'lic-1');
  const v = await o.usarParecido(obra.id, { clave: 'lic-1', producto: s!.producto.id });
  assert.equal(v.lista.length, 1);
  assert.equal(v.lista[0]!.clave, `p${s!.producto.id}`);
  assert.equal(v.lista[0]!.cantidad, 153, 'conserva la cantidad pedida');
  assert.match(v.lista[0]!.nota, /Pedido: Malla cerco urbano/);
  assert.deepEqual(await o.parecidosDeLista(obra.id), []);
  await assert.rejects(o.usarParecido(obra.id, { clave: 'lic-1', producto: 999999 }), /ya no está en el catálogo/);
});

/** Forma de la respuesta de la API de Compra Ágil, con datos inventados. */
const AGIL = {
  success: 'OK',
  payload: {
    codigo: '777-12-COT26',
    nombre: 'Provisión e instalación de juegos para plaza',
    descripcion: 'Adjuntar cotización detallada',
    estado: { codigo: 'publicada', glosa: 'Publicada' },
    convocatoria: { estado_convocatoria: 1, fecha_cierre_primer_llamado: '2026-12-21 10:00', fecha_cierre_segundo_llamado: '2026-12-24 06:30' },
    fechas: { fecha_publicacion: '2026-12-18 13:29', fecha_cierre: '2026-12-21 10:00' },
    entrega: { direccion_entrega: 'Calle Uno 123', plazo_entrega_dias: 1 },
    documentos: [{ id: 1, nombre: 'ITEMIZADO.xlsx' }],
    presupuesto: { moneda: 'CLP', presupuesto_estimado: 6100000 },
    institucion: { organismo_comprador: 'I MUNICIPALIDAD PEDRO AGUIRRE CERDA', nombre_region: 'Región Metropolitana de Santiago' },
    productos_solicitados: [
      { codigo_producto: 30221010, nombre: 'Zona de juegos infantiles', descripcion: 'Provisión e instalación de juegos para plaza, según anexo', cantidad: 1, unidad_medida: 'GL' },
    ],
  },
};

test('una Compra Ágil se trae por su API, con el ticket solo en la cabecera', async () => {
  const pedidas: Array<{ url: string; ticket: string | null }> = [];
  const mp = new MercadoPublico(async (url, init) => {
    pedidas.push({ url: String(url), ticket: new Headers(init?.headers).get('ticket') });
    return String(url).endsWith('9-9-COT26') ? respuesta({ payload: null }, 404) : respuesta(AGIL);
  }, 'secreto');
  const v = await mp.licitacion('https://buscador.mercadopublico.cl/ficha?code=777-12-COT26');
  assert.deepEqual(pedidas, [{ url: 'https://api2.mercadopublico.cl/v2/compra-agil/777-12-COT26', ticket: 'secreto' }]);
  assert.equal(v.tipo, 'Compra Ágil');
  assert.equal(v.comuna, 'Pedro Aguirre Cerda');
  assert.equal(v.cierre, '2026-12-21T13:00:00.000Z');
  assert.deepEqual(v.compraAgil, { presupuesto: 6100000, entregaDias: 1, archivos: ['ITEMIZADO.xlsx'] });
  assert.equal(v.items[0]?.cantidad, 1);
  assert.match(licitacionCerrada(v, Date.parse('2026-12-22T00:00:00Z')) ?? '', /^Esta Compra Ágil cerró/);
  assert.equal(licitacionCerrada(v, Date.parse('2026-12-20T00:00:00Z')), null);

  await assert.rejects(mp.licitacion('9-9-COT26'), /No encontré la Compra Ágil 9-9-COT26/);
  await assert.rejects(new MercadoPublico(async () => respuesta({}, 401), 'x').licitacion('1-1-COT26'), /rechazó el ticket/);
  await assert.rejects(new MercadoPublico(async () => respuesta(AGIL)).licitacion('1-1-COT26'), /falta configurar MP_TICKET/);
});

test('si la Compra Ágil va en el segundo llamado, manda ese cierre', async () => {
  const segundo = { ...AGIL, payload: { ...AGIL.payload, convocatoria: { ...AGIL.payload.convocatoria, estado_convocatoria: 2 } } };
  const v = await new MercadoPublico(async () => respuesta(segundo), 'x').licitacion('777-12-COT26');
  assert.equal(v.cierre, '2026-12-24T09:30:00.000Z');
});

test('los adjuntos de una Compra Ágil se ubican por nombre: especificación, itemizado, planos y el resto para leer', () => {
  const d = (nombres: string[]) => clasificarAdjuntos(nombres.map((n, i) => ({ id: String(i), nombre: n }))).map((a) => a.destino);
  assert.deepEqual(
    d(['TERMINOS DE REFERENCIA.pdf', 'ITEMIZADO.xlsx', 'Presupuesto.pdf', 'PLANO PLANTA.dwg', 'Lamina 2 elevaciones.pdf', 'FOTOS.pdf', 'Decreto.pdf']),
    ['especificacion', 'itemizado', 'otro', 'planos', 'planos', 'otro', 'otro'],
  );
  // Sin nada que se llame especificación, el único PDF que puede serlo pasa a serlo.
  assert.deepEqual(d(['Reparación techumbre sede.pdf', 'Fotografías.pdf']), ['especificacion', 'otro']);
  assert.deepEqual(d(['Requerimiento A.pdf', 'Requerimiento B.pdf', 'foto.jpg']), ['especificacion', 'otro', 'otro']);
  assert.deepEqual(d(['uno.pdf', 'dos.pdf']), ['otro', 'otro']);
});

test('de una Compra Ágil se listan y bajan sin ticket solo la especificación, el itemizado y los planos publicados', async () => {
  const pedidas: string[] = [];
  const id = '140A2675-E6EA-414C-B6D8-C89A3DBC4622';
  const otro = '6A786711-24BE-4DB0-9CF3-0013D49B4203';
  const mp = new MercadoPublico(async (url) => {
    pedidas.push(String(url));
    if (String(url).includes('/listar/')) {
      return respuesta({
        success: 'OK',
        payload: { files: [{ id, nombreArchivo: 'TERMINOS DE REFERENCIA.pdf' }, { id: otro, nombreArchivo: 'FOTOGRAFIAS.pdf' }] },
      });
    }
    return new Response(new Uint8Array([37, 80, 68, 70, 45]), { headers: { 'content-type': 'application/pdf' } });
  });
  assert.deepEqual(await mp.adjuntosCompraAgil('4887-63-COT26'), [{ id, nombre: 'TERMINOS DE REFERENCIA.pdf', destino: 'especificacion' }]);
  const a = await mp.descargarAdjunto('4887-63-COT26', id.toLowerCase());
  assert.equal(a.tipo, 'application/pdf');
  assert.equal(a.datos.length, 5);
  assert.ok(pedidas.at(-1)!.endsWith(`/descargar/${id}`));
  await assert.rejects(mp.descargarAdjunto('4887-63-COT26', '00000000-0000-0000-0000-000000000000'), /no está publicado/);
  // Las fotos no son especificación, itemizado ni planos: no se listan ni se bajan.
  await assert.rejects(mp.descargarAdjunto('4887-63-COT26', otro), /no está publicado/);
  await assert.rejects(mp.adjuntosCompraAgil('1393093-128-LE26'), /Solo las Compras Ágiles/);
});

test('una especificación en Word también se trae: si hay PDF, gana el PDF', () => {
  const d = (nombres: string[]) => clasificarAdjuntos(nombres.map((n, i) => ({ id: String(i), nombre: n }))).map((a) => a.destino);
  assert.deepEqual(d(['30EETT_Canaletas.docx', 'TRANSFERENCIAS PROVEEDOR.docx']), ['especificacion', 'otro']);
  assert.deepEqual(d(['COMPRA MATERIALES DE REPARACION.docx', 'ANEXO 1 IDENTIFICACIÓN DEL OFERENTE.docx']), ['especificacion', 'otro']);
  assert.deepEqual(d(['EETT.docx', 'EETT reparacion.pdf']), ['otro', 'especificacion']);
});

test('el texto de un Word sale con sus párrafos y las celdas de sus tablas', async () => {
  const { zipSync, strToU8 } = await import('fflate');
  const xml =
    '<w:document><w:body><w:p><w:r><w:t>ESPECIFICACIONES &amp; MATERIALES</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Canaleta PVC</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t xml:space="preserve">30 ml</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '</w:body></w:document>';
  const texto = textoDocx(zipSync({ 'word/document.xml': strToU8(xml) }));
  assert.match(texto, /^ESPECIFICACIONES & MATERIALES\nCanaleta PVC/);
  assert.match(texto, /Canaleta PVC \| 30 ml/);
  const pdf = await pdfDeTexto('EETT', `${texto} ≥ 2 m²`);
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString('latin1'), '%PDF-');
  assert.throws(() => textoDocx(new Uint8Array([1, 2, 3])), /no es un Word/);
});
