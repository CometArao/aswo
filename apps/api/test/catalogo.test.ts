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
  const { parecidos, productos } = await catalogo.buscar({ q: 'Plancha OSB 11,1 mm', pagina: 1 });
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
