import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codigoLicitacion } from '@aswo/contracts';
import { MercadoPublico } from '../src/modules/licitaciones/infrastructure/mercado-publico.ts';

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
  assert.deepEqual(v.items, [{ descripcion: 'Refugio peatonal', cantidad: 2, unidad: 'Unidad', categoria: '72141100' }]);
  assert.match(v.url, /idlicitacion=1393093-128-LE26$/);
  await mp.licitacion('1393093-128-LE26');
  assert.equal(pedidas.length, 1, 'la segunda vez sale de lo guardado');

  await assert.rejects(mp.licitacion('9-9-LE26'), /No encontré la licitación 9-9-LE26/);
  await assert.rejects(mp.licitacion('drop table'), /no parece un código/);
  const caido = new MercadoPublico(async () => {
    throw new Error('red');
  });
  await assert.rejects(caido.licitacion('1-1-LE26'), /no respondió/);
});
