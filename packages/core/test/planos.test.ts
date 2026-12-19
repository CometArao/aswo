import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { cubicarPlanos, materialDesdePlano, totalMateriales, type Valores } from '../src/planos/cubicar.ts';
import { medirPlanos } from '../src/planos/medir.ts';

/** Planos del paquete de documentación tipo Hack CChC 2026 (proyectos ficticios). */
function medir(proyecto: 'A' | 'B') {
  const dir = join(import.meta.dirname, 'planos', proyecto);
  const archivos = readdirSync(dir).map((nombre) => ({ nombre, texto: readFileSync(join(dir, nombre), 'utf8') }));
  const lectura = medirPlanos(archivos);
  const valores = Object.fromEntries(lectura.medidas.map((m) => [m.clave, m.valor])) as Valores;
  return { lectura, valores };
}

const cerca = (real: number, esperado: number, tolerancia: number, que: string) =>
  assert.ok(
    Math.abs(real - esperado) / esperado <= tolerancia,
    `${que}: ${real} vs ${esperado} (${(((real - esperado) / esperado) * 100).toFixed(1)} %)`,
  );

test('reconoce cada lámina', () => {
  const { lectura } = medir('B');
  assert.deepEqual(
    Object.fromEntries(lectura.laminas.map((l) => [l.nombre, l.tipo])),
    { 'ARQ-01_Planta_Tipo.dxf': 'planta', 'ARQ-03_Corte.dxf': 'corte', 'EST-01_Planta_Estructura.dxf': 'estructura' },
  );
  assert.deepEqual(lectura.avisos, []);
});

test('mide en los planos lo mismo que la hoja Parámetros del presupuesto', () => {
  const b = medir('B').valores;
  assert.equal(b.pisos, 3);
  assert.equal(b.h_piso, 2.5);
  assert.equal(b.e_losa, 0.14);
  assert.equal(b.fach, 78);
  assert.equal(b.tab, 122);
  assert.equal(b.a_hum, 68.96);
  assert.equal(b.a_seca, 165.04);
  assert.equal(b.per_bano, 74.38);
  cerca(b.a_planta!, 315, 0.01, 'superficie B');

  const a = medir('A').valores;
  assert.equal(a.pisos, 14);
  assert.equal(a.h_piso, 2.55);
  assert.equal(a.e_losa, 0.15);
  assert.equal(a.fach, 104);
  assert.equal(a.tab, 208);
  assert.equal(a.a_hum, 132.65);
  assert.equal(a.per_bano, 132.23);
  cerca(a.a_planta!, 612, 0.01, 'superficie A');
  cerca(a.m_int!, 140, 0.05, 'muros interiores A');
});

test('las cantidades quedan dentro del 5 % de la hoja Cubicaciones', () => {
  const porCodigo = (v: Valores) => Object.fromEntries(cubicarPlanos(v).map((p) => [p.codigo, p.cantidad!]));
  const b = porCodigo(medir('B').valores);
  cerca(b['P-01']!, 74.5875 + 59.2875, 0.05, 'B hormigón muros 3.7 + 3.8');
  cerca(b['P-02']!, 132.3, 0.01, 'B hormigón losas 3.9');
  cerca(b['P-04']!, 1785, 0.05, 'B moldaje muros 3.14');
  assert.equal(b['P-05'], 860.1); // 4.1 tabiquería
  assert.equal(b['P-06'], 206.88); // 4.4 porcelanato
  assert.equal(b['P-07'], 446.28); // 4.7 cerámica
  cerca(b['P-08']!, 2707.2, 0.05, 'B pintura 4.8');

  // En A el piso 1 es hall: el presupuesto cuenta 13,5 pisos de departamentos.
  const a = porCodigo({ ...medir('A').valores, pis_eq: 13.5 });
  cerca(a['P-01']!, 631.176 + 849.66, 0.05, 'A hormigón muros 3.7 + 3.8');
  cerca(a['P-02']!, 1285.2, 0.01, 'A hormigón losas 3.9');
  cerca(a['P-05']!, 6598.8, 0.05, 'A tabiquería 4.1');
  assert.equal(a['P-06'], 1790.78); // 4.4
  assert.equal(a['P-07'], 3570.21); // 4.7
  cerca(a['P-08']!, 20938.5, 0.05, 'A pintura 4.8');
});

test('el 5 % se suma una vez y se redondea al envase', () => {
  const m = materialDesdePlano(
    { nombre: 'Adhesivo', unidad: 'kg', porUnidad: 5, envase: { nombre: 'saco 25 kg', contenido: 25 } },
    100,
  );
  assert.equal(m.neto, 500);
  assert.equal(m.conMargen, 525);
  assert.equal(m.envases, 21);
  assert.equal(m.pedir, 21);
  assert.equal(m.unidadPedido, 'saco');

  // Justo en el borde no suma un envase por la coma flotante.
  assert.equal(materialDesdePlano({ nombre: 'x', unidad: 'kg', porUnidad: 1, envase: { nombre: 'saco 21', contenido: 21 } }, 20).envases, 1);
});

test('sin un dato del plano la partida no se inventa', () => {
  const sinCorte = cubicarPlanos({ a_muros: 21.9, a_planta: 315, e_losa: 0.14 });
  const muros = sinCorte.find((p) => p.codigo === 'P-01')!;
  assert.equal(muros.cantidad, null);
  assert.deepEqual(muros.faltan, ['h_piso', 'pisos']);
  assert.deepEqual(muros.materiales, []);
});

test('junta el hormigón de muros y losas en una sola línea', () => {
  const partidas = cubicarPlanos(medir('B').valores);
  const hormigon = totalMateriales(partidas).filter((m) => m.nombre.startsWith('Hormigón'));
  assert.equal(hormigon.length, 1);
  assert.equal(hormigon[0]!.neto, 139.61 + 133.18);
});

test('lee las polilíneas «pesadas» que dejan los DWG convertidos', async () => {
  const { leerDxf, area } = await import('../src/planos/dxf.ts');
  const par = (c: string | number, v: string | number) => `${c}\n${v}\n`;
  const vertice = (x: number, y: number) => par(0, 'VERTEX') + par(8, 'A-TABIQUE') + par(10, x) + par(20, y);
  const dxf =
    par(0, 'SECTION') + par(2, 'ENTITIES') +
    par(0, 'POLYLINE') + par(8, 'A-TABIQUE') + par(66, 1) + par(10, 0) + par(20, 0) + par(70, 1) +
    vertice(0, 0) + vertice(4, 0) + vertice(4, 3) + vertice(0, 3) +
    par(0, 'SEQEND') + par(0, 'LINE') + par(8, 'A-VENTANA') + par(10, 0) + par(20, 0) + par(11, 1) + par(21, 0) +
    par(0, 'ENDSEC') + par(0, 'EOF');
  const [poli, linea] = leerDxf(dxf);
  assert.deepEqual([poli!.tipo, poli!.capa, poli!.cerrada, poli!.puntos.length], ['LWPOLYLINE', 'A-TABIQUE', true, 4]);
  assert.equal(area(poli!), 12);
  assert.equal(linea!.tipo, 'LINE');
});

test('limpia los códigos de formato de MTEXT', async () => {
  const { leerDxf } = await import('../src/planos/dxf.ts');
  const [t] = leerDxf('0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\nT\n10\n0\n20\n0\n1\n\\LRESUMEN\\l de {\\fArial|b1;BAÑO}\\PACCESIBLE\n0\nENDSEC\n');
  assert.equal(t!.texto, 'RESUMEN de BAÑO ACCESIBLE');
});
