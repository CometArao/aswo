import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemizadoDesdePdf, type TextoPdf } from '../src/modules/especificacion/domain/itemizado-pdf.ts';
import { leerItemizado } from '../src/modules/especificacion/domain/itemizado.ts';

const t = (str: string, x: number, y: number): TextoPdf => ({ str, x, y, w: str.length * 4.5, h: 9 });

test('rearma la tabla del itemizado en PDF con encabezado, descripciones en dos renglones y varias páginas', () => {
  const p1 = [
    t('PRESUPUESTO OFICIAL', 40, 800),
    t('ÍTEM', 40, 760), t('DESCRIPCIÓN', 90, 760), t('UNIDAD', 330, 760), t('CANTIDAD', 390, 760), t('TOTAL', 500, 760),
    t('1', 40, 740), t('OBRAS PRELIMINARES', 90, 740),
    t('1.1', 40, 726), t('Excavación de fundaciones para', 90, 726), t('m3', 330, 726), t('27,19', 420, 726),
    t('dados de hormigón', 90, 715),
  ];
  const p2 = [
    t('ÍTEM', 40, 800), t('DESCRIPCIÓN', 90, 800), t('UNIDAD', 330, 800), t('CANTIDAD', 390, 800), t('TOTAL', 500, 800),
    t('2.1', 40, 780), t('Malla acma', 90, 780), t('m2', 330, 780), t('1.250,50', 405, 780), t('$ 3.000.000', 500, 780),
    t('2.2', 40, 766), t('Letrero de obra', 90, 766), t('un', 330, 766),
  ];
  const items = leerItemizado(itemizadoDesdePdf([p1, p2])).map((i) => [i.codigo, i.descripcion, i.unidad, i.cantidad]);
  assert.deepEqual(items, [
    ['1.1', 'Excavación de fundaciones para dados de hormigón', 'm3', 27.19],
    ['2.1', 'Malla acma', 'm2', 1250.5],
    ['2.2', 'Letrero de obra', 'un', null],
  ]);
});

test('sin encabezado de columnas lee cada renglón que parte con código y nombra una unidad', () => {
  const p = [t('3.1.1 Postes galvanizados un 179', 40, 700), t('Nota: valores referenciales', 40, 680), t('3.1.2 Excavación m3', 40, 660)];
  const items = leerItemizado(itemizadoDesdePdf([p])).map((i) => [i.codigo, i.descripcion, i.unidad, i.cantidad]);
  assert.deepEqual(items, [
    ['3.1.1', 'Postes galvanizados', 'un', 179],
    ['3.1.2', 'Excavación', 'm3', null],
  ]);
});
