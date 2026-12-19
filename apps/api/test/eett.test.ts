import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditarChunks, extraerResumenDeterministico } from '../src/modules/documentos/domain/auditoria-eett.ts';
import { paginasRelevantesParaChat, segmentarDocumento } from '../src/modules/documentos/domain/chunker.ts';
import { rgbaAPng } from '../src/modules/documentos/infrastructure/png.ts';
import { armar } from './apoyo.ts';

test('segmenta capítulos ignorando el índice, conserva códigos duplicados y detecta contradicciones', () => {
  const paginas = [
    'Portada Especificación Técnica',
    'Tabla de contenido\n10. INSTALACION ELECTRICA ............ 3\n10.2 INVERSOR 300W ................. 3\n10.5 PANEL 445V .................... 4\n10.12 LUMINARIA .................... 5\n10.11 TABLERO ...................... 5',
    '10. INSTALACION ELECTRICA\nSe aplica norma NCh 4/2003, RIC N° 01 y trámite SEC TE1 ante la DOM.\n10.2 INVERSOR 300W\nSe considera inversor 3000w onda pura 220V con aprobación previa del ITO.',
    '10.5 PANEL MONOCRISTALINO 445V\nSuministro de panel solar monocristalino de 445w con certificado de garantía de 1 año.',
    '10.12 FOCO SOLAR DE PISO\nFoco LED 5W IP68 3000K.\n10.11 TABLERO ELECTRICO\nTablero embutido.\n10.12 CANALIZACION SUBTERRANEA\nDucto PVC naranja.',
  ];

  const seg = segmentarDocumento(paginas);
  assert.deepEqual(seg.paginasIndice, [2]);
  assert.equal(seg.partidas.length, 5);
  assert.deepEqual(
    seg.partidas.map((p) => p.codigo),
    ['10.2', '10.5', '10.12', '10.11', '10.12'],
  );

  const alertas = auditarChunks(seg.partidas);
  assert.ok(alertas.some((a) => a.tipo === 'contradiccion' && a.codigo === '10.2' && a.severidad === 'alta'));
  assert.ok(alertas.some((a) => a.tipo === 'contradiccion' && a.codigo === '10.5' && a.severidad === 'alta'));
  assert.ok(alertas.some((a) => a.tipo === 'duplicado' && a.codigo === '10.12'));
  assert.ok(alertas.some((a) => a.tipo === 'numeracion' && a.codigo === '10.11'));

  const resumen = extraerResumenDeterministico(paginas, 'Proyecto prueba');
  assert.ok(resumen.normas.some((n) => /RIC/i.test(n)));
  assert.ok(resumen.permisos.some((p) => /DOM/.test(p)));
  assert.ok(resumen.permisos.some((p) => /TE1/.test(p)));
});

test('selecciona solo las páginas más relevantes para el chat en documentos de 80+ páginas', () => {
  const paginas = Array.from({ length: 83 }, (_, i) =>
    i === 32
      ? '10.2 INVERSOR 3000W VICTRON PHOENIX con garantía de 2 años.'
      : `Página ${i + 1} con requisitos generales de obra civil y seguridad.`,
  );
  const elegidas = paginasRelevantesParaChat(paginas, '¿Qué inversor pide la partida 10.2?', 8);
  assert.equal(elegidas.length, 8);
  assert.ok(elegidas.some((p) => p.pagina === 33));
});

test('codifica imágenes RGBA a PNG válido con firma estándar', () => {
  const rgba = new Uint8ClampedArray(4 * 4 * 4).fill(200);
  const png = rgbaAPng(rgba, 4, 4);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});

test('deduplica por SHA-256: subir el mismo PDF dos veces usa la caché sin volver a llamar a la IA', async () => {
  let llamadasIa = 0;
  const ia = {
    completar: async () => {
      llamadasIa++;
      return JSON.stringify({
        obra: [{ campo: 'comuna', valor: 'Maipú', unidad: null, pagina: 1, cita: 'Comuna de Maipú' }],
        partidas: [],
      });
    },
  };
  const pdfFalso = new TextEncoder().encode('%PDF-1.4 contenido unico para cache sha256 prueba');
  const app = await armar(ia, async () => ['Especificación en Comuna de Maipú con norma NCh 170.']);

  const primera = await app.crear(pdfFalso);
  assert.equal(llamadasIa, 1);
  assert.equal(primera.analisis?.cacheado, false);

  const segunda = await app.crear(pdfFalso);
  assert.equal(llamadasIa, 1);
  assert.equal(segunda.analisis?.cacheado, true);
  assert.equal(segunda.paginas, 1);
});

test('divide documentos largos en pasada global + capítulos en paralelo sin perder partidas', async () => {
  const llamadas: string[] = [];
  const ia = {
    completar: async (s: { nombre: string }) => {
      llamadas.push(s.nombre);
      if (s.nombre === 'lectura_global') {
        return JSON.stringify({
          obra: [{ campo: 'comuna', valor: 'Santiago', unidad: null, pagina: 1, cita: 'Comuna de Santiago' }],
          partidas: [],
        });
      }
      return JSON.stringify({
        obra: [],
        partidas: [
          {
            codigo: `P.${llamadas.length}`,
            nombre: `Partida bloque ${llamadas.length}`,
            tipo: 'definida',
            datos: [],
          },
        ],
      });
    },
  };
  const relleno = 'Requisitos técnicos de ejecución y control de calidad de materiales. '.repeat(60);
  const paginas = Array.from({ length: 12 }, (_, i) =>
    i === 0
      ? `1. ASPECTOS GENERALES\nComuna de Santiago.\n${relleno}`
      : `${i + 1}. CAPITULO ${i + 1}\n${i + 1}.1 PARTIDA ${i + 1}\n${relleno}`,
  );
  const app = await armar(ia, async () => paginas);
  const obra = await app.crear(new TextEncoder().encode('%PDF-1.4 documento largo map reduce test'));
  assert.equal(obra.estado, 'lista');
  assert.ok(llamadas.includes('lectura_global'));
  assert.ok(llamadas.filter((n) => n === 'lectura_capitulo').length >= 2);
  assert.ok(obra.ficha.partidas.length >= 2);
  assert.ok((obra.analisis?.capitulos ?? 0) >= 2);
});
