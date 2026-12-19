import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import type { ModeloIA } from '../src/modules/agente/application/modelo-ia.ts';
import { cruzarItemizado, leerItemizado, parecido } from '../src/modules/especificacion/domain/itemizado.ts';
import { leerXlsx } from '../src/modules/especificacion/infrastructure/xlsx.ts';
import { armar } from './apoyo.ts';

const sinIa = {
  completar: () => {
    throw new Error('El itemizado se lee sin IA.');
  },
} as unknown as ModeloIA;

type Celda = string | number | null;
const col = (i: number) => String.fromCharCode(65 + i);
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Arma un .xlsx mínimo: textos como compartidos (como Excel) y números como valores. */
function xlsx(hojas: Record<string, Celda[][]>): Uint8Array {
  const textos: string[] = [];
  const archivos: Record<string, Uint8Array> = {};
  const nombres = Object.keys(hojas);
  nombres.forEach((nombre, h) => {
    const filas = hojas[nombre]!.map((f, r) => {
      const celdas = f.map((v, c) => {
        const ref = `${col(c)}${r + 1}`;
        if (v === null) return '';
        if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
        textos.push(v);
        return `<c r="${ref}" t="s"><v>${textos.length - 1}</v></c>`;
      });
      return `<row r="${r + 1}">${celdas.join('')}</row>`;
    });
    archivos[`xl/worksheets/sheet${h + 1}.xml`] = strToU8(`<worksheet><sheetData>${filas.join('')}</sheetData></worksheet>`);
  });
  archivos['xl/workbook.xml'] = strToU8(
    `<workbook><sheets>${nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  );
  archivos['xl/_rels/workbook.xml.rels'] = strToU8(
    `<Relationships>${nombres.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  );
  archivos['xl/sharedStrings.xml'] = strToU8(`<sst>${textos.map((t) => `<si><t>${esc(t)}</t></si>`).join('')}</sst>`);
  return zipSync(archivos);
}

const PRESUPUESTO: Celda[][] = [
  ['PRESUPUESTO (ITEMIZADO)'],
  [],
  ['Ítem', 'Descripción', 'Unidad', 'Cantidad', 'P.U.'],
  ['3', 'TRABAJOS PREVIOS', null, null, null],
  ['3.1', 'Instalación de faena', 'gl', 1, 650],
  ['3.3', 'Letrero de obra', 'un', 2, 10],
  ['5.1.4', 'Muro de albañilería de bloques', 'm2', '1.250,5', 1],
  ['9.1.4', 'Barniz vigas de pino Oregón', 'lt', 18, 1],
  ['12.1', 'Poste solar con luminaria LED', 'un', 4, 1],
];

test('lee el itemizado de un Excel: busca la hoja, las columnas y la cantidad', () => {
  const hojas = leerXlsx(xlsx({ Resumen: [['Total', 100]], Presupuesto: PRESUPUESTO }));
  const items = leerItemizado(hojas);
  assert.deepEqual(
    items.map((i) => [i.codigo, i.cantidad, i.unidad, i.fila]),
    [
      ['3.1', 1, 'gl', 5],
      ['3.3', 2, 'un', 6],
      ['5.1.4', 1250.5, 'm2', 7],
      ['9.1.4', 18, 'lt', 8],
      ['12.1', 4, 'un', 9],
    ],
  );
  assert.throws(() => leerXlsx(new TextEncoder().encode('no es un zip')), /no es un Excel/);
});

test('cruza por código solo si el nombre se parece, y por nombre si el código no calza', () => {
  const partida = (codigo: string, nombre: string) => ({ codigo, nombre, tipo: 'definida' as const, datos: {} as never });
  const items = leerItemizado([{ nombre: 'Presupuesto', filas: PRESUPUESTO }]);
  const { pares, sinPartida } = cruzarItemizado(
    [
      partida('3.1', 'INSTALACION DE FAENA'),
      // Mismo código, otra cosa: no se le pone la cantidad del letrero.
      partida('3.3', 'Cierre provisorio'),
      // Otro código, mismo trabajo.
      partida('12.4', 'Poste solar con luminaria LED'),
      partida('9.1.4', 'Barniz (Escaño de madera)'),
    ],
    items,
  );
  assert.deepEqual(
    pares.map((p) => [p.partida.codigo, p.item.codigo, p.por]),
    [
      ['3.1', '3.1', 'codigo'],
      ['9.1.4', '9.1.4', 'codigo'],
      ['12.4', '12.1', 'nombre'],
    ],
  );
  assert.deepEqual(sinPartida.map((i) => i.codigo), ['3.3', '5.1.4']);
  assert.ok(parecido('Muro mampostería', 'Muros de mampostería e=14') === 1);
});

test('el itemizado completa las cantidades, respeta lo confirmado y marca los distintos', async () => {
  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();
  for (const [codigo, nombre] of [['3.1', 'Instalación de faena'], ['3.3', 'Letrero de obra'], ['9.1.4', 'Barniz']]) {
    await obras.sumarPartida(id, { codigo: codigo!, nombre: nombre! });
  }
  await obras.guardarDato(id, { partida: '3.1', campo: 'cantidad', valor: 3, unidad: 'gl' });
  const v = await obras.subirItemizado(id, 'presupuesto.xlsx', leerXlsx(xlsx({ Presupuesto: PRESUPUESTO })));
  const cantidad = (c: string) => v.ficha.partidas.find((p) => p.codigo === c)!.datos.cantidad;
  // Lo que dijo la persona se mantiene.
  assert.ok(cantidad('3.1').estado === 'confirmado' && cantidad('3.1').valor === 3);
  const letrero = cantidad('3.3');
  assert.ok(letrero.estado === 'leido' && letrero.valor === 2 && letrero.origen.tipo === 'itemizado');
  assert.equal(letrero.origen.tipo === 'itemizado' && letrero.origen.fila, 6);
  assert.deepEqual(
    v.itemizado!.asignadas.map((a) => [a.partida, a.resultado]),
    [['3.1', 'se_mantiene'], ['3.3', 'nueva'], ['9.1.4', 'nueva']],
  );
  assert.deepEqual(v.itemizado!.sinPartida.map((i) => i.codigo), ['5.1.4', '12.1']);

  // Sin partidas, las crea desde el itemizado.
  const otra = await obras.crearSinDocumento();
  const v2 = await obras.subirItemizado(otra.id, 'presupuesto.xlsx', leerXlsx(xlsx({ Presupuesto: PRESUPUESTO })));
  assert.equal(v2.itemizado!.creadas, 5);
  assert.ok(v2.ficha.partidas.every((p) => p.datos.cantidad.estado === 'leido'));

  // Un Excel sin itemizado se rechaza con un mensaje claro.
  await assert.rejects(
    obras.subirItemizado(id, 'otro.xlsx', leerXlsx(xlsx({ Hoja1: [['Nombre', 'Precio'], ['Cemento', 5290]] }))),
    /columnas de ítem/,
  );
});
