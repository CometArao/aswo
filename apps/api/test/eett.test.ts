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

test('lo administrativo no se lee y un capítulo sin título no hereda el anterior', () => {
  const cuerpo = 'Se consulta según planos y conforme a la buena práctica de la construcción. '.repeat(3);
  const seg = segmentarDocumento([
    `2. ASPECTOS GENERALES\n${cuerpo}\n2.1 DE LOS PLANOS\n${cuerpo}`,
    `3.1 CIERRE PROVISORIO\n${cuerpo}\n3.2 LETRERO DE OBRA\n${cuerpo}\n4. MUROS\n4.1 EXCAVACION\n${cuerpo}`,
  ]);
  assert.deepEqual(
    seg.bloques.flatMap((b) => b.partidas.map((p) => p.codigo)),
    ['3.1', '3.2', '4.1'],
  );
});

test('los capítulos, las frases numeradas y las medidas no son partidas', () => {
  const cuerpo = 'Se ejecutará según planos, con materiales nuevos y mano de obra calificada, incluyendo aseo final.';
  const { encabezados, partidas } = segmentarDocumento([
    [
      '1.0 Obras previas',
      '1.1.- Excavaciones: Se ejecutarán a mano.',
      cuerpo,
      '1.2 Se deberá mantener limpio el terreno',
      '2.40 x 1.20 m es el formato de la plancha',
      '2.0 TECHUMBRE',
      '2.1) Cubierta de zinc',
      cuerpo,
      '3. PLAZOS',
      '3.1 Multas por atraso',
      cuerpo,
    ].join('\n'),
  ]);
  assert.deepEqual(partidas.map((p) => [p.codigo, p.titulo, p.capituloTitulo]), [
    ['1.1', 'Excavaciones', 'Obras previas'],
    ['2.1', 'Cubierta de zinc', 'TECHUMBRE'],
  ]);
  assert.deepEqual(encabezados.map((p) => p.codigo), ['1', '1.1', '2', '2.1', '3', '3.1']);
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

test('lee en paralelo, copia las citas por línea y repite solo lo que faltó', async () => {
  const relleno = 'Requisitos técnicos de ejecución y control de calidad del trabajo. '.repeat(60);
  const paginas = Array.from({ length: 12 }, (_, i) =>
    i === 0
      ? `1. ASPECTOS GENERALES\nComuna de Santiago.\nEl contratista proveerá y pagará todos los materiales.\n${relleno}`
      : `${i + 1}. CAPITULO ${i + 1}\n${i + 1}.1 PARTIDA ${i + 1}\nSe consultan dos tableros de\n300 mm o equivalente.\n${relleno}`,
  );
  const pedidos: Array<{ nombre: string; ids: number[] }> = [];
  let juntas = 0;
  let maximo = 0;
  const ia = {
    completar: async (s: { nombre: string; turnos: Array<{ texto: string }> }) => {
      const { texto } = s.turnos.at(-1)!;
      const ids = [...texto.matchAll(/^### id=(\d+)$/gm)].map((m) => Number(m[1]));
      const linea = (t: string, desde = 0) => Number(texto.slice(desde).match(new RegExp(`^(\\d+)\\|.*${t}`, 'm'))![1]);
      pedidos.push({ nombre: s.nombre, ids });
      maximo = Math.max(maximo, ++juntas);
      await new Promise((r) => setTimeout(r, 20));
      juntas--;
      if (s.nombre === 'lectura_global') {
        return JSON.stringify({ obra: [{ campo: 'comuna', valor: 'Santiago', unidad: null, linea: linea('Comuna') }] });
      }
      // La partida 2 falla la primera vez y la 3 siempre.
      const veces = pedidos.filter((p) => p.ids.includes(ids[0]!)).length;
      if ((texto.includes('PARTIDA 2\n') && veces === 1) || texto.includes('PARTIDA 3\n')) throw new Error('falla');
      const datos = (id: number) => {
        const l = linea('dos tableros', texto.indexOf(`### id=${id}\n`));
        return [
          { campo: 'cantidad', valor: 2, unidad: 'un', linea: l },
          { campo: 'materiales', valor: 'Tablero 300 mm', unidad: null, linea: l },
          { campo: 'accesorios', valor: 99, unidad: 'un', linea: l },
        ];
      };
      const partidas = ids.map((id) => ({ id, nombre: '', compra: true, por_disenar: false, datos: datos(id) }));
      // La 4 no necesita comprar nada.
      if (texto.includes('PARTIDA 4\n')) partidas[0]!.compra = false;
      return JSON.stringify({ partidas });
    },
  };
  const app = await armar(ia, async () => paginas);
  const obra = await app.crear(new TextEncoder().encode('%PDF-1.4 documento largo en paralelo'));
  assert.equal(obra.estado, 'lista');
  assert.ok(maximo >= 6, `${maximo} a la vez`);
  const codigos = obra.ficha.partidas.map((p) => p.codigo);
  assert.deepEqual(codigos, ['2.1', '3.1', '5.1', '6.1', '7.1', '8.1', '9.1', '10.1', '11.1', '12.1']);
  const [dos, tres] = obra.ficha.partidas;
  const { cantidad, accesorios, variacion, quien_suministra } = dos!.datos;
  assert.ok(cantidad.estado === 'leido' && cantidad.valor === 2 && cantidad.origen.tipo === 'documento');
  assert.equal(cantidad.origen.pagina, 2);
  assert.match(cantidad.origen.cita, /dos tableros de 300 mm/);
  // El 99 no está en el documento.
  assert.deepEqual([accesorios.estado, variacion.estado, quien_suministra.estado], ['falta', 'leido', 'leido']);
  assert.deepEqual(obra.analisis!.sinLeer, ['3.1']);
  assert.ok(tres!.datos.materiales.estado === 'leido' && tres!.datos.materiales.valor === 'PARTIDA 3');
  assert.ok(!pedidos.some((p) => p.nombre === 'lectura_capitulo' && !p.ids.length));
});

test('reconoce el capítulo sin espacio y nombra cada partida con su grupo si hace falta', async () => {
  const { nombreConContexto, segmentarDocumento } = await import('../src/modules/documentos/domain/chunker.ts');
  const cuerpo = 'Se consulta la aplicación de dos manos de barniz marina sobre toda la madera expuesta, según fabricante.';
  const paginas = [
    [
      '3.TRABAJOS PREVIOS',
      '3.1 INSTALACION DE FAENA',
      cuerpo,
      '4 MOBILIARIOS URBANOS',
      '4.1 Escaño de madera',
      '4.1.1 Barniz',
      cuerpo,
      '4.2 Estante para libros',
      '4.2.1 Barniz',
      cuerpo,
      '4.3 LETRERO INDICATIVO',
      cuerpo,
    ].join('\n'),
  ];
  const { partidas } = segmentarDocumento(paginas);
  const de = (c: string) => partidas.find((p) => p.codigo === c)!;
  assert.equal(de('3.1').capituloTitulo, 'TRABAJOS PREVIOS');
  assert.equal(de('4.1.1').grupo, '4.1 Escaño de madera');
  assert.equal(nombreConContexto(de('4.1.1'), partidas), 'Barniz (Escaño de madera)');
  assert.equal(nombreConContexto(de('4.2.1'), partidas), 'Barniz (Estante para libros)');
  // Directo bajo el capítulo y sin nombre repetido: queda como está.
  assert.equal(nombreConContexto(de('4.3'), partidas), 'LETRERO INDICATIVO');
});
