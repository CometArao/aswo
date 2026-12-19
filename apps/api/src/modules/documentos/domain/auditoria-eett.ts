import type { AlertaAuditoriaEett, PartidaEett, ResumenEjecutivoEett } from '@aswo/contracts';
import type { PartidaChunk } from './chunker.ts';

const unicos = (lista: string[], max = 20) => [...new Set(lista.map((x) => x.trim()).filter(Boolean))].slice(0, max);

/** Extrae normas técnicas, permisos, plazos y garantías directamente del texto con respaldo real. */
export function extraerResumenDeterministico(paginas: string[], nombreObra?: string): ResumenEjecutivoEett {
  const completo = paginas.join('\n');
  const normas = unicos([
    ...(completo.match(/\bNCh\s*\d+(?:[./-]\d+)?(?:\s*Of\.?\s*\d+)?/gi) ?? []),
    ...(completo.match(/\bRIC\s*N?[°º]?\s*\d+/gi) ?? []),
    ...(completo.match(/\b(?:OGUC|LGUC|Manual de Carreteras|IEC\s*[A-Z0-9-]+|D\.S\.?\s*N?[°º]?\s*\d+)/gi) ?? []),
  ]);

  const permisos = unicos(
    [
      /\bDOM\b|Direcci[oó]n de Obras Municipales/i.test(completo) ? 'Dirección de Obras Municipales (DOM)' : '',
      /\bVialidad\b/i.test(completo) ? 'Dirección de Vialidad' : '',
      /\bSERVIU\b/i.test(completo) ? 'SERVIU' : '',
      /\bTE1\b/i.test(completo) ? 'Trámite SEC TE1 (instalación eléctrica)' : '',
      /\bTE2\b/i.test(completo) ? 'Trámite SEC TE2 (alumbrado público)' : '',
      /\bSEC\b/i.test(completo) ? 'Superintendencia de Electricidad y Combustibles (SEC)' : '',
      /\bSEREMI\b/i.test(completo) ? 'SEREMI' : '',
    ],
    10,
  );

  const plazos = unicos(
    [...(completo.match(/(?:plazo|garant[ií]a|duraci[oó]n)[^.\n]{0,90}\b\d+\s*(?:d[ií]as|meses|a[nñ]os)/gi) ?? [])],
    6,
  );
  const garantias = unicos(
    [...(completo.match(/garant[ií]a[^.\n]{0,120}/gi) ?? [])],
    6,
  );

  return {
    proyecto: nombreObra ?? null,
    normas,
    permisos,
    plazos,
    garantias,
  };
}

/** Convierte un chunk detectado a PartidaEett base (se enriquece además con la salida de la IA). */
export function partidaDesdeChunk(c: PartidaChunk): PartidaEett {
  const normas = unicos([
    ...(c.texto.match(/\bNCh\s*\d+(?:[./-]\d+)?/gi) ?? []),
    ...(c.texto.match(/\bRIC\s*N?[°º]?\s*\d+/gi) ?? []),
    ...(c.texto.match(/\bIEC\s*[A-Z0-9-]+/gi) ?? []),
  ]);
  const requiereIto = /\b(ITO|Inspecci[oó]n T[eé]cnica|prototipo|muestra previa|visto bueno)\b/i.test(c.texto);
  const entregables = unicos(
    [
      ...(c.texto.match(/\b(?:certificado|ensayo|protocolo|garant[ií]a|plano as[- ]built)[^.\n]{0,80}/gi) ?? []),
    ],
    5,
  );
  const primeraLineaUtil =
    c.texto
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 25 && !l.startsWith('[Página') && !l.startsWith(c.codigo)) ?? null;

  return {
    orden: c.orden,
    capituloCodigo: c.capituloCodigo,
    capituloTitulo: c.capituloTitulo,
    codigo: c.codigo,
    titulo: c.titulo,
    grupo: c.grupo,
    paginaInicio: c.paginaInicio,
    paginaFin: c.paginaFin,
    usoVision: c.usoVision,
    materiales: [],
    normas,
    requiereIto,
    entregables,
    cita: primeraLineaUtil ? primeraLineaUtil.slice(0, 180) : null,
  };
}

interface Magnitud {
  valor: number;
  unidad: string;
  crudo: string;
}

function extraerMagnitudes(texto: string): Magnitud[] {
  const salida: Magnitud[] = [];
  for (const m of texto.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(w|kw|v|va|lm|mm|cm|m2|m²|kg|amp|a)\b/gi)) {
    const valor = Number(m[1]!.replace(',', '.'));
    if (!Number.isFinite(valor) || valor <= 0) continue;
    const unidad = m[2]!.toLowerCase();
    salida.push({ valor, unidad, crudo: m[0] });
  }
  return salida;
}

/**
 * Auditoría determinística de inconsistencias en EETT reales (sin costo de tokens):
 * 1. Códigos duplicados (ej. sección 10.12 repetida).
 * 2. Desorden o retroceso en numeración dentro del mismo capítulo (ej. 10.11 después de 10.12).
 * 3. Contradicciones título vs. descripción en magnitudes/unidades (ej. 300W vs 3000W, 445V vs 445W).
 */
export function auditarChunks(partidas: PartidaChunk[]): AlertaAuditoriaEett[] {
  const alertas: AlertaAuditoriaEett[] = [];
  const vistasPorCodigo = new Map<string, PartidaChunk[]>();

  for (const p of partidas) {
    const lista = vistasPorCodigo.get(p.codigo) ?? [];
    lista.push(p);
    vistasPorCodigo.set(p.codigo, lista);
  }

  // 1. Códigos duplicados
  for (const [codigo, apariciones] of vistasPorCodigo) {
    if (apariciones.length < 2) continue;
    const segunda = apariciones[1]!;
    alertas.push({
      id: `dup-${codigo}-${segunda.orden}`,
      severidad: 'media',
      tipo: 'duplicado',
      codigo,
      pagina: segunda.paginaInicio,
      titulo: `Numeración duplicada: sección ${codigo}`,
      descripcion: `El código ${codigo} aparece ${apariciones.length} veces (${apariciones
        .map((a) => `pág. ${a.paginaInicio}: «${a.titulo}»`)
        .join(' y ')}). Se conservaron ambas por orden de aparición.`,
      cita: `${codigo} ${segunda.titulo}`,
    });
  }

  // 2. Desorden de numeración dentro del mismo capítulo (ej. 10.12 seguido de 10.11)
  for (let i = 1; i < partidas.length; i++) {
    const prev = partidas[i - 1]!;
    const curr = partidas[i]!;
    const pA = prev.codigo.split('.').map(Number);
    const pB = curr.codigo.split('.').map(Number);
    if (pA.length === 2 && pB.length === 2 && pA[0] === pB[0] && pB[1]! < pA[1]!) {
      alertas.push({
        id: `orden-${curr.codigo}-${curr.orden}`,
        severidad: 'baja',
        tipo: 'numeracion',
        codigo: curr.codigo,
        pagina: curr.paginaInicio,
        titulo: `Salto o desorden en numeración (${prev.codigo} → ${curr.codigo})`,
        descripcion: `La partida ${curr.codigo} («${curr.titulo}») aparece después de ${prev.codigo} («${prev.titulo}»). Conviene verificar el itemizado antes de cotizar.`,
        cita: `${curr.codigo} ${curr.titulo}`,
      });
    }
  }

  // 3. Contradicciones título vs cuerpo en potencia/voltaje/medida (ej. 300W vs 3000W, 445V vs 445W)
  for (const p of partidas) {
    const magsTitulo = extraerMagnitudes(p.titulo);
    if (!magsTitulo.length) continue;
    // Cuerpo sin la primera línea del encabezado
    const cuerpo = p.texto
      .split(/\r?\n/)
      .filter((l) => !l.trim().startsWith(p.codigo))
      .join('\n');
    const magsCuerpo = extraerMagnitudes(cuerpo);
    if (!magsCuerpo.length) continue;

    for (const mt of magsTitulo) {
      // Caso A: Misma unidad pero valor distinto por orden de magnitud (ej. 300W vs 3000W)
      if (mt.unidad === 'w' || mt.unidad === 'kw') {
        const mismaUnidad = magsCuerpo.filter((mc) => mc.unidad === mt.unidad);
        const coincide = mismaUnidad.some((mc) => mc.valor === mt.valor);
        const distinto = mismaUnidad.find(
          (mc) => mc.valor !== mt.valor && (mc.valor / mt.valor >= 5 || mt.valor / mc.valor >= 5),
        );
        if (!coincide && distinto) {
          const lineaCita =
            cuerpo
              .split(/\r?\n/)
              .find((l) => l.toLowerCase().includes(distinto.crudo.toLowerCase()))
              ?.trim() ?? null;
          alertas.push({
            id: `val-${p.orden}-${mt.crudo}`,
            severidad: 'alta',
            tipo: 'contradiccion',
            codigo: p.codigo,
            pagina: p.paginaInicio,
            titulo: `Contradicción en ${p.codigo}: título dice ${mt.crudo} y el cuerpo dice ${distinto.crudo}`,
            descripcion: `El título «${p.titulo}» indica ${mt.crudo}, pero la descripción especifica ${distinto.crudo}. Confirmar con mandante/ITO antes de comprar.`,
            cita: lineaCita ? lineaCita.slice(0, 180) : null,
          });
        }
      }

      // Caso B: Mismo número exacto pero unidad cambiada (ej. 445V en título vs 445W en cuerpo)
      if (mt.unidad === 'v' && mt.valor >= 100) {
        const enWatts = magsCuerpo.find((mc) => mc.unidad === 'w' && mc.valor === mt.valor);
        const enVolts = magsCuerpo.some((mc) => mc.unidad === 'v' && mc.valor === mt.valor);
        if (enWatts && !enVolts) {
          const lineaCita =
            cuerpo
              .split(/\r?\n/)
              .find((l) => l.toLowerCase().includes(enWatts.crudo.toLowerCase()))
              ?.trim() ?? null;
          alertas.push({
            id: `uni-${p.orden}-${mt.crudo}`,
            severidad: 'alta',
            tipo: 'contradiccion',
            codigo: p.codigo,
            pagina: p.paginaInicio,
            titulo: `Unidad inconsistente en ${p.codigo}: título dice ${mt.crudo} y el cuerpo dice ${enWatts.crudo}`,
            descripcion: `El título «${p.titulo}» señala ${mt.crudo}, mientras la descripción indica ${enWatts.crudo}. Posible error de tipeo de unidad.`,
            cita: lineaCita ? lineaCita.slice(0, 180) : null,
          });
        }
      }
    }
  }

  return alertas;
}
