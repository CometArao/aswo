import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { ProductoNuevo } from '@aswo/contracts';
import { Catalogo } from '../src/modules/catalogo/application/catalogo.ts';
import { consultas } from '../src/modules/catalogo/domain/busqueda.ts';
import { CatalogoSql } from '../src/modules/catalogo/infrastructure/catalogo-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const db = await abrirDb();
after(() => db.cerrar());
const catalogo = new Catalogo(new CatalogoSql(db));
const producto = (
  sku: string,
  nombre: string,
  precio: number | null,
  tienda: ProductoNuevo['tienda'] = 'easy',
  imagen: string | null = 'https://img.aswo.test/producto.jpg',
) => ({
  tienda,
  sku,
  nombre,
  marca: null,
  categoria: null,
  unidad: 'unidad',
  precio,
  precioAl: '2026-11-23',
  url: null,
  imagen,
  grupo: null,
});
const nombres = async (q: string, tienda?: ProductoNuevo['tienda']) =>
  (await catalogo.buscar({ q, tienda, pagina: 1 })).productos.map((p) => p.nombre);

test('busca sin importar tildes, plurales ni coma decimal', async () => {
  await catalogo.cargar([
    producto('1', 'Plancha OSB 11,1 mm', 15000),
    producto('2', 'Plancha OSB 11,1 mm', null, 'sodimac'),
    producto('3', 'Aislación térmica', 9000),
  ]);
  assert.equal((await nombres('planchas osb 11.1')).length, 2);
  assert.equal((await nombres('PLANCHA', 'sodimac')).length, 1);
  assert.deepEqual(await nombres('aislacion termica'), ['Aislación térmica']);
  // Los que no tienen precio van al final.
  assert.equal((await catalogo.buscar({ q: 'osb', pagina: 1 })).productos[0]!.precio, 15000);
});

test('entiende medidas pegadas y ofrece parecidos si nada coincide completo', async () => {
  await catalogo.cargar([
    producto('1', 'Tablero OSB 11,1mm 1,22x2,44', 12000),
    producto('2', 'Tablero OSB 9.5 mm', 9000),
    producto('3', 'Pintura 11.1 litros', 5000),
  ]);
  const exacta = await catalogo.buscar({ q: 'osb 11.1 mm 1.22 x 2.44', pagina: 1 });
  assert.deepEqual([exacta.parecidos, exacta.productos.length], [false, 1]);
  const { parecidos, productos } = await catalogo.buscar({ q: 'Lámina OSB 11,1 mm', pagina: 1 });
  assert.equal(parecidos, true);
  assert.deepEqual(productos.map((p) => p.sku), ['1', '2']);
  await catalogo.cargar([producto('1', 'Plancha OSB 11,1 mm', 15000)]);
});

test('oculta productos sin imagen aunque sigan guardados en la base de datos', async () => {
  await catalogo.cargar([
    producto('10', 'Cemento con foto 25 kg', 5390, 'easy', 'https://img.aswo.test/cemento.jpg'),
    producto('11', 'Cemento sin foto 25 kg', 4990, 'imperial', null),
  ]);
  assert.deepEqual(await nombres('cemento'), ['Cemento con foto 25 kg']);
  const totalEnDb = await db.sql<{ n: number }>('select count(*)::int as n from productos', []);
  assert.equal(totalEnDb[0]!.n, 2);
  await catalogo.cargar([producto('1', 'Plancha OSB 11,1 mm', 15000)]);
});

test('primero el material y después sus accesorios', async () => {
  await catalogo.cargar([producto('1', 'Serrucho para yeso cartón', 900), producto('2', 'Yeso cartón 10 mm', 6490)]);
  assert.deepEqual(await nombres('yeso cartón'), ['Yeso cartón 10 mm', 'Serrucho para yeso cartón']);
  const encontrados = await catalogo.buscar({ q: 'yeso cartón', pagina: 1 });
  const porId = await catalogo.porIds(encontrados.productos.map((p) => p.id));
  assert.equal(porId.length, 2);
  await catalogo.cargar([producto('1', 'Plancha OSB 11,1 mm', 15000)]);
});

test('lo que se recomienda es el material y no un accesorio', async () => {
  await catalogo.cargar([
    producto('1', 'Sopapo para baños inodoro', 5990),
    producto('2', 'Adhesivo Para Inodoro Aroma Cítrico', 2190),
    producto('3', 'WC One Piece blanco', 79990),
    producto('4', 'Asiento WC redondo', 4990),
    producto('5', 'Flexible agua 30 cm Sanitario', 5090),
    producto('6', 'Aireador Grifería Baño', 3990),
    producto('7', 'Monomando lavamanos Capri', 31990),
    producto('8', 'WC a piso con sello antifuga', 129990),
  ]);
  const recomienda = async (q: string, nombre?: string) => (await catalogo.recomendar(q, nombre)).map((p) => p.sku);
  for (const q of ['inodoro', 'taza inodoro', 'inodoro baño']) assert.deepEqual(await recomienda(q), ['3', '8'], q);
  assert.deepEqual(await recomienda('grifería lavamanos'), ['7']);
  assert.deepEqual(await recomienda('flexible inodoro'), ['5']);
  assert.deepEqual(await recomienda('asiento wc'), ['4']);
  // Antes que ofrecer otra cosa, dice que no está.
  assert.deepEqual(await recomienda('sello wc'), []);
  assert.deepEqual(await recomienda('zzz', 'Monomando lavamanos'), ['7']);
  await catalogo.cargar([producto('1', 'Plancha OSB 11,1 mm', 15000)]);
});

test('una carga nueva actualiza, quita lo que ya no está y conserva los id', async () => {
  const antes = (await catalogo.buscar({ q: 'osb', tienda: 'easy', pagina: 1 })).productos[0]!;
  await catalogo.cargar([producto('1', 'Plancha OSB 11,1 mm', 16000)]);
  const [ahora, ...resto] = (await catalogo.buscar({ q: 'osb', pagina: 1 })).productos;
  assert.deepEqual([ahora!.id, ahora!.precio, resto.length], [antes.id, 16000, 0]);
  assert.deepEqual(await nombres('aislacion'), []);
});

test('lo que se escribe nunca rompe la consulta', async () => {
  assert.deepEqual(consultas("' & ! :*"), []);
  for (const q of ["o'sb", 'osb | (', '1/2"', "a':* & !b", '\\ %']) await catalogo.buscar({ q, pagina: 1 });
});

test('sin buscar, se recorre por familia, orden y uso real en las listas', async () => {
  const en = (p: ProductoNuevo, categoria: string): ProductoNuevo => ({ ...p, categoria });
  await catalogo.cargar([
    en(producto('A-1', 'Cemento gris', 5000), 'Construcción'),
    en(producto('A-2', 'Arena fina', 3000), 'Materiales de Obra'),
    en(producto('A-3', 'Látex blanco', 9000), 'Pinturas'),
    en(producto('A-4', 'Maceta', null), 'Jardín'),
    en(producto('A-5', 'Cemento sin foto', 100, 'easy', null), 'Construcción'),
  ]);
  const ver = async (f: object) => (await catalogo.buscar({ pagina: 1, ...f })).productos.map((p) => p.sku);
  assert.deepEqual(await ver({ orden: 'precio' }), ['A-2', 'A-1', 'A-3', 'A-4']);
  assert.deepEqual(await ver({ orden: 'nombre', familia: 'construccion' }), ['A-2', 'A-1']);
  assert.deepEqual(await ver({ q: 'cemento', orden: 'precio' }), ['A-1']);
  assert.deepEqual(await ver({ q: 'cemento', familia: 'pinturas' }), []);
  assert.deepEqual(await ver({ q: 'A-3' }), ['A-3']);

  const portada = await catalogo.portada();
  assert.equal(portada.total, 4);
  assert.deepEqual(portada.familias, [
    { clave: 'construccion', total: 2 },
    { clave: 'pinturas', total: 1 },
  ]);
  assert.deepEqual(portada.masUsados, []);

  const { id } = (await catalogo.buscar({ q: 'A-4', pagina: 1 })).productos[0]!;
  await db.sql(
    `with e as (insert into empresas (id, nombre) values (gen_random_uuid(), 'Prueba') returning id)
     insert into obras (id, empresa_id, nombre, estado, paginas, ficha, descartes, turnos, propuestas, lista)
     select gen_random_uuid(), id, 'Obra', 'lista', '[]', '{}', '[]', '[]', '[]', $1::jsonb from e`,
    [JSON.stringify([{ clave: `p${id}` }, { clave: 'a-mano' }])],
  );
  assert.equal((await ver({}))[0], 'A-4');
});

test('entiende los nombres de obra aunque la tienda use otros', async () => {
  await catalogo.cargar([
    producto('1', 'Sopapo para baños inodoro', 5990),
    producto('2', 'WC Universal Blanco', 41990),
    producto('3', 'Limpiador Pisos Cerámicos 1 Litro', 4890),
    producto('4', 'Piso Vinílico Símil Cerámica', 8990),
    producto('5', 'Cerámica Piso 46 x 46 cm', 12874),
    producto('6', 'Plancha fibra de vidrio', 15990),
    producto('7', 'Tablero OSB 9,5 mm', 14120),
  ]);
  assert.deepEqual(await nombres('inodoro'), ['WC Universal Blanco']);
  assert.deepEqual(await nombres('sopapo inodoro'), ['Sopapo para baños inodoro']);
  assert.equal((await nombres('piso cerámico'))[0], 'Cerámica Piso 46 x 46 cm');
  assert.equal((await nombres('cerámica de piso'))[0], 'Cerámica Piso 46 x 46 cm');
  assert.deepEqual(await nombres('plancha osb'), ['Tablero OSB 9,5 mm']);
});

test('cruza una lista cargada: iguales, parecidos con las mismas medidas y los que no están', async () => {
  const con = (p: ReturnType<typeof producto>, grupo: string) => ({ ...p, grupo });
  await catalogo.cargar([
    producto('1', 'Bloque Hormigón Liso 10 x 20 x 40 cm', 900, 'construmart'),
    producto('2', 'Bloque Hormigón Liso 15 x 20 x 40 cm', 1100, 'construmart'),
    con(producto('3', 'Arena gruesa saco 25kg', 2500, 'imperial', null), 'arena'),
    con(producto('4', 'Arena Gruesa 25 kg', 2900, 'sodimac', 'https://img.aswo.test/arena.jpg'), 'arena'),
    producto('5', 'Adhesivo de montaje 370 gr', 4000, 'imperial', null),
    producto('6', 'Plancha policarbonato 10 mm', 70000),
    producto('7', 'Tablero OSB 11,1 x 1220 x 2440 mm', 14000),
  ]);
  const cruces = await catalogo.cruzar([
    'bloque hormigon liso 10x20x40 cm',
    'Arena gruesa saco 25 kg',
    'Adhesivo de montaje 370 gr',
    'Planchas OSB 11,1 mm',
    'Plancha volcanita 10 mm',
    'Bloque Hormigón Liso 12 x 20 x 40 cm',
  ]);
  assert.deepEqual(cruces.map((c) => c && [c.producto.sku, c.exacto]), [['1', true], ['3', true], ['5', true], ['7', false], null, null]);
  // Sin foto propia usa la del mismo producto en otra tienda, y si no hay, igual calza.
  assert.deepEqual(cruces.slice(1, 3).map((c) => c!.producto.imagen), ['https://img.aswo.test/arena.jpg', null]);
});

test('sugiere un producto real con foto parecido a lo pedido, y nada si no hay', async () => {
  await catalogo.cargar([
    producto('m1', 'Malla cerco galvanizada 1,80 x 2,50 m', 24990),
    producto('m2', 'Malla cerco galvanizada 1,80 x 2,50 m', 19990, 'sodimac', null),
    producto('m3', 'Malla raschel verde 80%', 12990),
    producto('c1', 'Cemento especial 25 kg', 4990),
    producto('f1', 'Fierro estriado 8 mm x 6 m', 3990),
  ]);
  const [malla, cemento, nada, exacto] = await catalogo.sugerir([
    'Malla cerco urbano 1,80 x 2,50 mts galvanizado',
    'Sacos cemento 25 kg',
    'Ladrillo fiscal',
    'Fierro estriado 8 mm x 6 m',
  ]);
  assert.equal(malla?.producto.sku, 'm1', 'el de foto, aunque otro sea más barato sin foto');
  assert.equal(malla?.exacto, false);
  assert.ok(malla.coincide.includes('malla') && malla.coincide.includes('1.80'));
  assert.ok(malla.falta.includes('urbano'));
  assert.equal(cemento?.producto.sku, 'c1');
  assert.equal(nada, null, 'no inventa: sin el material en el catálogo no hay sugerencia');
  assert.equal(exacto?.exacto, true);
});

test('«fuente de sirena» no es una fuente cualquiera: sin algo de verdad parecido, no sugiere nada', async () => {
  await catalogo.cargar([
    producto('f28', 'Fuente 28 L', 4490, 'construmart'),
    producto('f17', 'Fuente 17 L', 4490, 'construmart'),
    producto('fc', 'Fuente De Agua Cascada Roca', 9990, 'construmart'),
  ]);
  assert.deepEqual(await catalogo.recomendar('fuente de sirena', 'Fuente de sirena'), []);
  assert.deepEqual(await catalogo.sugerir(['Fuente de sirena']), [null]);
  // Lo que sí calza se sigue encontrando.
  assert.deepEqual((await catalogo.recomendar('fuente de agua')).map((p) => p.sku), ['fc']);
  assert.equal((await catalogo.sugerir(['Fuente agua cascada']))[0]?.producto.sku, 'fc');
});
