import {
  LecturaIA,
  RespuestaIA,
  type AnalisisEett,
  type Avance,
  type Ficha,
  type LineaLista,
  type Pedido,
  type ProgresoLectura,
} from '@aswo/contracts';
import { REGLAS_CONVERSACION, REGLAS_LECTURA } from '../domain/reglas.ts';
import { hoyEnChile } from '../../../shared/hoy.ts';
import {
  auditarChunks,
  extraerResumenDeterministico,
  partidaDesdeChunk,
} from '../../documentos/domain/auditoria-eett.ts';
import {
  paginasRelevantesParaChat,
  segmentarDocumento,
  type BloqueCapitulo,
} from '../../documentos/domain/chunker.ts';
import { fueraDePermiso, rechazo } from '../domain/guardia.ts';
import { revisarRespuesta } from '../domain/revisar-respuesta.ts';
import type { ModeloIA, Turno } from './modelo-ia.ts';
import { pedirJson } from './pedir-json.ts';

const documento = (paginas: string[]) =>
  paginas.length === 0
    ? '<documento>La obra no tiene documento.</documento>'
    : `<documento>\n${paginas.map((p, i) => `[Página ${i + 1}]\n${p}`).join('\n\n')}\n</documento>`;

const documentoSeleccionado = (paginas: string[], pregunta: string) => {
  if (paginas.length === 0) return '<documento>La obra no tiene documento.</documento>';
  if (paginas.length <= 12) return documento(paginas);
  const relevantes = paginasRelevantesParaChat(paginas, pregunta, 10);
  return `<documento total_paginas="${paginas.length}" seleccionadas="${relevantes.length}">\n${relevantes
    .map(({ pagina, texto }) => `[Página ${pagina}]\n${texto}`)
    .join('\n\n')}\n</documento>`;
};

/** Turnos que se recuerdan; la ficha ya resume lo anterior. */
const MEMORIA = 12;
const CONCURRENCIA_MAP = 3;

export interface OpcionesAnalisis {
  sha256: string;
  nombreObra?: string;
  paginasEscaneadas?: number[];
  paginasVisuales?: number[];
  alAvanzar?: (progreso: ProgresoLectura) => void | Promise<void>;
}

export interface ResultadoAnalisis {
  lectura: LecturaIA;
  analisis: AnalisisEett;
}

export class Agente {
  readonly #ia: ModeloIA;

  constructor(ia: ModeloIA) {
    this.#ia = ia;
  }

  /** Lectura rápida en un solo llamado para documentos cortos o tests directos. */
  leer(sesion: string, paginas: string[]): Promise<LecturaIA> {
    return pedirJson(this.#ia, {
      sesion,
      nombre: 'lectura',
      instrucciones: REGLAS_LECTURA,
      turnos: [{ rol: 'persona', texto: documento(paginas) }],
      formato: LecturaIA,
    });
  }

  /**
   * Pipeline optimizado para EETT largas (20–100+ páginas):
   * - Documentos cortos (<= 8 págs y < 16k chars): 1 pasada directa.
   * - Documentos largos: Pasada Global + Map en paralelo por capítulo + Auditoría de inconsistencias.
   */
  async analizarDocumento(sesion: string, paginas: string[], opciones: OpcionesAnalisis): Promise<ResultadoAnalisis> {
    const visualesSet = new Set(opciones.paginasVisuales ?? []);
    const seg = segmentarDocumento(paginas, visualesSet);
    const totalChars = paginas.reduce((s, p) => s + p.length, 0);
    const esLargo = paginas.length > 8 || totalChars >= 16_000;

    await opciones.alAvanzar?.({
      etapa: 'dividiendo',
      porcentaje: 30,
      detalle: seg.bloques.length
        ? `Documento dividido en ${seg.bloques.length} ${seg.bloques.length === 1 ? 'capítulo' : 'capítulos'} (${seg.partidas.length} partidas detectadas)`
        : `Preparando ${paginas.length} páginas para análisis`,
      paginasTotales: paginas.length,
      paginasProcesadas: paginas.length,
      paginasVisuales: visualesSet.size,
      bloquesTotales: Math.max(1, seg.bloques.length),
      bloquesProcesados: 0,
    });

    let lectura: LecturaIA;
    if (!esLargo || seg.bloques.length <= 1) {
      await opciones.alAvanzar?.({
        etapa: 'analizando',
        porcentaje: 55,
        detalle: 'Extrayendo ficha general y partidas del documento…',
        paginasTotales: paginas.length,
        paginasProcesadas: paginas.length,
        paginasVisuales: visualesSet.size,
        bloquesTotales: 1,
        bloquesProcesados: 0,
      });
      lectura = await this.leer(sesion, paginas);
    } else {
      lectura = await this.#leerPorCapitulos(sesion, paginas.length, visualesSet.size, seg, opciones.alAvanzar);
    }

    await opciones.alAvanzar?.({
      etapa: 'auditando',
      porcentaje: 92,
      detalle: 'Auditando inconsistencias de unidades, numeración y requisitos técnicos…',
      paginasTotales: paginas.length,
      paginasProcesadas: paginas.length,
      paginasVisuales: visualesSet.size,
      bloquesTotales: Math.max(1, seg.bloques.length),
      bloquesProcesados: Math.max(1, seg.bloques.length),
    });

    const resumen = extraerResumenDeterministico(paginas, opciones.nombreObra);
    const alertas = auditarChunks(seg.partidas);

    // Enriquecemos las partidas segmentadas con los materiales/normas extraídos por la IA cuando coinciden.
    const porCodigoIa = new Map<string, LecturaIA['partidas'][number]>();
    for (const p of lectura.partidas) porCodigoIa.set(p.codigo.trim(), p);

    const partidasEett = seg.partidas.length
      ? seg.partidas.map((chunk) => {
          const base = partidaDesdeChunk(chunk);
          const ia = porCodigoIa.get(chunk.codigo);
          if (ia) {
            const mats = ia.datos
              .filter((d) => d.campo === 'materiales' || d.campo === 'accesorios')
              .map((d) => String(d.valor));
            if (mats.length) base.materiales = [...new Set([...base.materiales, ...mats])].slice(0, 6);
          }
          return base;
        })
      : lectura.partidas.map((p, idx) => ({
          orden: idx + 1,
          capituloCodigo: p.codigo.split('.')[0] ?? null,
          capituloTitulo: null,
          codigo: p.codigo,
          titulo: p.nombre,
          paginaInicio: p.datos[0]?.pagina ?? 1,
          paginaFin: p.datos.at(-1)?.pagina ?? 1,
          usoVision: false,
          materiales: p.datos.filter((d) => d.campo === 'materiales').map((d) => String(d.valor)),
          normas: [],
          requiereIto: p.tipo === 'por_disenar',
          entregables: [],
          cita: p.datos[0]?.cita ?? null,
        }));

    const analisis: AnalisisEett = {
      sha256: opciones.sha256,
      cacheado: false,
      paginasTotales: paginas.length,
      paginasEscaneadas: (opciones.paginasEscaneadas ?? []).length,
      paginasVisuales: visualesSet.size,
      capitulos: Math.max(1, seg.bloques.length),
      resumen,
      partidas: partidasEett,
      alertas,
    };

    return { lectura, analisis };
  }

  async #leerPorCapitulos(
    sesion: string,
    paginasTotales: number,
    paginasVisuales: number,
    seg: ReturnType<typeof segmentarDocumento>,
    alAvanzar?: OpcionesAnalisis['alAvanzar'],
  ): Promise<LecturaIA> {
    const totalPasos = seg.bloques.length + 1;
    let hechos = 0;

    const reportar = (detalle: string) =>
      alAvanzar?.({
        etapa: 'analizando',
        porcentaje: Math.min(88, 35 + Math.round((hechos / totalPasos) * 53)),
        detalle,
        paginasTotales,
        paginasProcesadas: paginasTotales,
        paginasVisuales,
        bloquesTotales: totalPasos,
        bloquesProcesados: hechos,
      });

    await reportar('Pasada global: extrayendo ficha general, normas, plazos y permisos…');

    // Pasada 1: Datos globales desde las secciones iniciales.
    const global = await pedirJson(this.#ia, {
      sesion: `${sesion}-global`,
      nombre: 'lectura_global',
      instrucciones: `${REGLAS_LECTURA}\n\nEn esta pasada extrae únicamente los datos generales de la obra (campo "obra") y deja "partidas" vacío si no hay partidas detalladas en estas páginas iniciales.`,
      turnos: [{ rol: 'persona', texto: `<documento>\n${seg.bloqueGeneral}\n</documento>` }],
      formato: LecturaIA,
    });
    hechos++;
    await reportar(`Analizando capítulos en paralelo (0/${seg.bloques.length})…`);

    // Pasada 2: Map en paralelo por bloque/capítulo con concurrencia controlada.
    const resultadosBloques: Array<LecturaIA | null> = Array.from({ length: seg.bloques.length }, () => null);
    const cola: BloqueCapitulo[] = [...seg.bloques];

    const worker = async (): Promise<void> => {
      while (cola.length) {
        const b = cola.shift()!;
        try {
          const r = await pedirJson(this.#ia, {
            sesion: `${sesion}-cap-${b.indice}`,
            nombre: 'lectura_capitulo',
            instrucciones: `${REGLAS_LECTURA}\n\nAnaliza solo este bloque (${b.titulo}, páginas ${b.paginaInicio}–${b.paginaFin}). Extrae las partidas que aparezcan aquí con sus citas exactas y su página real.`,
            turnos: [{ rol: 'persona', texto: `<documento>\n${b.texto}\n</documento>` }],
            formato: LecturaIA,
          });
          resultadosBloques[b.indice - 1] = r;
        } catch (err) {
          console.warn('No se pudo analizar un capítulo de la EETT; se continúa con los demás', {
            obra: sesion,
            bloque: b.indice,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        hechos++;
        await reportar(`Analizando capítulos en paralelo (${hechos - 1}/${seg.bloques.length})…`);
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCIA_MAP, seg.bloques.length) }, worker));

    // Pasada 3 (Reduce): consolida obra + partidas sin perder duplicados (desambigua código repetido).
    const obraDatos = [...global.obra];
    const partidas: LecturaIA['partidas'] = [];
    const vecesCodigo = new Map<string, number>();

    for (const r of resultadosBloques) {
      if (!r) continue;
      if (r.obra.length) obraDatos.push(...r.obra);
      for (const p of r.partidas) {
        const base = p.codigo.trim();
        const n = (vecesCodigo.get(base) ?? 0) + 1;
        vecesCodigo.set(base, n);
        partidas.push(n === 1 ? p : { ...p, codigo: `${base} (${n})` });
      }
    }

    // Si los capítulos no entregaron partidas (caso raro), conservar las de la pasada global.
    const finales = partidas.length ? partidas : global.partidas;
    return { obra: obraDatos, partidas: finales };
  }

  conversar(
    sesion: string,
    obra: {
      /** null = todavía no tiene nombre propio. */
      nombre: string | null;
      paginas: string[];
      ficha: Ficha;
      avance: Avance;
      lista: LineaLista[];
      pedido: Pedido;
      compra: object | null;
      turnos: Turno[];
    },
  ): Promise<RespuestaIA> {
    // Lo que ninguna cuenta puede pedir no llega a la IA: se rechaza igual siempre y no gasta tokens.
    const ultimo = obra.turnos.at(-1);
    const motivo = ultimo?.rol === 'persona' ? fueraDePermiso(ultimo.texto) : null;
    if (motivo) {
      console.warn('Agente: pedido fuera de permiso', { obra: sesion, motivo });
      return Promise.resolve(rechazo(motivo));
    }
    const hoy = hoyEnChile();
    const contexto = [
      documentoSeleccionado(obra.paginas, ultimo?.texto ?? ''),
      `<ficha>\n${JSON.stringify(obra.ficha)}\n</ficha>`,
      `<pendientes>\n${JSON.stringify(obra.avance)}\n</pendientes>`,
      `<lista>\n${JSON.stringify(obra.lista.map(({ nombre, cantidad, unidad }) => ({ nombre, cantidad, unidad })))}\n</lista>`,
      `<pedido>\n${JSON.stringify(obra.pedido)}\n</pedido>`,
      `<compra>\n${obra.compra ? JSON.stringify(obra.compra) : 'Todavía no se ha cotizado.'}\n</compra>`,
      `<nombre>${obra.nombre ?? 'Sin nombre'}</nombre>`,
      `<hoy>${hoy}</hoy>`,
    ].join('\n\n');
    const mensajesPersona = obra.turnos.filter((t) => t.rol === 'persona').map((t) => t.texto);
    return pedirJson(
      this.#ia,
      {
        sesion,
        nombre: 'respuesta',
        instrucciones: REGLAS_CONVERSACION,
        turnos: [{ rol: 'persona', texto: contexto }, ...obra.turnos.slice(-MEMORIA)],
        formato: RespuestaIA,
      },
      (r) => revisarRespuesta(r, { ...obra, hoy, mensajesPersona }),
    );
  }
}
