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
import { LecturaBloque, LecturaGeneral, REGLAS_BLOQUE, REGLAS_GENERAL } from '../domain/lectura-corta.ts';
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
  type DocumentoSegmentado,
  type PartidaChunk,
} from '../../documentos/domain/chunker.ts';
import { datosFijos, suministroGeneral } from '../../documentos/domain/datos-fijos.ts';
import { citar, lineasDe, numerar, type Linea } from '../../documentos/domain/lineas.ts';
import { fueraDePermiso, rechazo } from '../domain/guardia.ts';
import { revisarRespuesta } from '../domain/revisar-respuesta.ts';
import { ErrorIA, type ModeloIA, type Turno } from './modelo-ia.ts';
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
const CONCURRENCIA_MAP = 8;
const ESPERA_BLOQUE_MS = 45_000;
/** Texto inicial que se revisa para los datos generales de la obra. */
const MAX_GENERAL = 14_000;

type DatoCorto = { valor: string | number; unidad: string | null; linea: number };
type PartidaLeida = LecturaBloque['partidas'][number];

/** Ficha sin los campos vacíos: con muchas partidas, casi todo el texto serían faltantes. */
const fichaBreve = ({ obra, partidas }: Ficha) => {
  const llenos = (datos: Record<string, Ficha['obra'][keyof Ficha['obra']]>) =>
    Object.fromEntries(
      Object.entries(datos).flatMap(([campo, d]) =>
        d.estado === 'falta'
          ? []
          : [
              [
                campo,
                d.estado === 'conflicto'
                  ? { conflicto: d.alternativas.map(({ valor, unidad }) => ({ valor, unidad })) }
                  : { valor: d.valor, unidad: d.unidad, estado: d.estado },
              ],
            ],
      ),
    );
  return {
    obra: llenos(obra),
    partidas: partidas.map((p) => ({ codigo: p.codigo, nombre: p.nombre, tipo: p.tipo, ...llenos(p.datos) })),
  };
};
const MAX_PENDIENTES = 40;
const avanceBreve = ({ listaPara, pendientes }: Avance) => ({
  listaPara,
  total: pendientes.length,
  pendientes: pendientes.slice(0, MAX_PENDIENTES).map(({ partida, campo, nivel }) => ({ partida, campo, nivel })),
});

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

/** El código del documento se repite a veces: la segunda vez queda como "10.12 (2)". */
function codigosUnicos(partidas: PartidaChunk[]): Map<number, string> {
  const veces = new Map<string, number>();
  return new Map(
    partidas.map((p) => {
      const n = (veces.get(p.codigo) ?? 0) + 1;
      veces.set(p.codigo, n);
      return [p.orden, n === 1 ? p.codigo : `${p.codigo} (${n})`];
    }),
  );
}

/** Cambia el número de línea por la página y la cita copiada. Sin respaldo, el dato no entra. */
const conCita = <D extends DatoCorto>(lineas: Linea[], datos: D[]) =>
  datos.flatMap(({ linea, ...d }) => {
    const cita = citar(lineas, linea, d.valor);
    return cita && String(d.valor).trim() ? [{ ...d, ...cita }] : [];
  });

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
      directo: true,
    });
  }

  /**
   * Pipeline optimizado para EETT largas (20–100+ páginas):
   * - Documentos cortos (<= 8 págs y < 16k chars): 1 pasada directa.
   * - Documentos largos: datos generales y grupos de partidas, todo a la vez, y después la auditoría.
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
    let sinLeer: PartidaChunk[] = [];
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
      ({ lectura, sinLeer } = await this.#leerPorPartidas(sesion, paginas, visualesSet.size, seg, opciones.alAvanzar));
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
    const alertas = [
      ...sinLeer.map((p) => ({
        id: `sin-leer-${p.orden}`,
        severidad: 'alta' as const,
        tipo: 'requisito' as const,
        codigo: p.codigo,
        pagina: p.paginaInicio,
        titulo: `No se alcanzó a leer la partida ${p.codigo}`,
        descripcion: `De «${p.titulo}» solo se tomó el título. Lee el documento de nuevo o revisa la página.`,
        cita: null,
      })),
      ...auditarChunks(seg.partidas),
    ];

    // Enriquecemos las partidas segmentadas con los materiales/normas extraídos por la IA cuando coinciden.
    const porCodigoIa = new Map<string, LecturaIA['partidas'][number]>();
    for (const p of lectura.partidas) porCodigoIa.set(p.codigo.trim(), p);
    const codigos = codigosUnicos(seg.partidas);

    const partidasEett = seg.partidas.length
      ? seg.partidas.map((chunk) => {
          const base = partidaDesdeChunk(chunk);
          const ia = porCodigoIa.get(codigos.get(chunk.orden)!);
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
      sinLeer: sinLeer.map((p) => p.codigo),
    };

    return { lectura, analisis };
  }

  async #leerPorPartidas(
    sesion: string,
    paginas: string[],
    paginasVisuales: number,
    seg: DocumentoSegmentado,
    alAvanzar?: OpcionesAnalisis['alAvanzar'],
  ): Promise<{ lectura: LecturaIA; sinLeer: PartidaChunk[] }> {
    const lineas = lineasDe(paginas);
    const total = seg.bloques.length;
    let hechos = 0;
    const reportar = () =>
      alAvanzar?.({
        etapa: 'analizando',
        porcentaje: Math.min(90, 35 + Math.round((hechos / total) * 55)),
        detalle: `Leyendo partidas: ${hechos} de ${total} grupos listos…`,
        paginasTotales: paginas.length,
        paginasProcesadas: paginas.length,
        paginasVisuales,
        bloquesTotales: total,
        bloquesProcesados: hechos,
      });
    await reportar();

    const pedir = (grupo: string, texto: string) =>
      pedirJson(this.#ia, {
        sesion: `${sesion}-${grupo}`,
        nombre: 'lectura_capitulo',
        instrucciones: REGLAS_BLOQUE,
        turnos: [{ rol: 'persona', texto }],
        formato: LecturaBloque,
        directo: true,
        esperaMs: ESPERA_BLOQUE_MS,
      });

    let falla: unknown;
    const sinLeer: PartidaChunk[] = [];
    /** Lee un grupo. Lo que la IA se saltó, o todo si falló, se pide una vez más. */
    const leerGrupo = async (grupo: string, partidas: PartidaChunk[], ultimo = false): Promise<PartidaLeida[]> => {
      const texto = partidas
        .map((p) => `### id=${p.orden}\n${numerar(lineas, p.desde, p.hasta)}`)
        .join('\n\n');
      const pedidas = new Set(partidas.map((p) => p.orden));
      const leidas = await pedir(grupo, texto).then(
        (r) => r.partidas.filter((p) => pedidas.has(p.id)),
        (e: unknown) => {
          falla = e;
          return [];
        },
      );
      const listas = new Set(leidas.map((p) => p.id));
      const faltan = partidas.filter((p) => !listas.has(p.orden));
      if (!faltan.length) return leidas;
      if (!ultimo) return [...leidas, ...(await leerGrupo(`${grupo}-r`, faltan, true))];
      sinLeer.push(...faltan);
      return leidas;
    };
    /** Documento sin numeración: la IA separa los trabajos. */
    const leerPaginas = async (b: BloqueCapitulo): Promise<PartidaLeida[]> => {
      const desde = lineas.findIndex((l) => l.pagina === b.paginaInicio);
      const hasta = lineas.findLastIndex((l) => l.pagina === b.paginaFin);
      const texto = numerar(lineas, desde, hasta);
      const r = await pedir(`cap-${b.indice}`, texto).catch(() => pedir(`cap-${b.indice}-r`, texto));
      return r.partidas;
    };

    const general = this.#leerGeneral(sesion, lineas, seg).catch((e: unknown) => {
      falla = e;
      return [];
    });
    const porBloque: PartidaLeida[][] = [];
    const cola = [...seg.bloques];
    const trabajar = async (): Promise<void> => {
      for (let b = cola.shift(); b; b = cola.shift()) {
        porBloque[b.indice] = b.partidas.length
          ? await leerGrupo(`cap-${b.indice}`, b.partidas)
          : await leerPaginas(b).catch((e: unknown) => {
              falla = e;
              return [];
            });
        hechos++;
        await reportar();
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCIA_MAP, total) }, trabajar));
    const obra = await general;

    const leidas = porBloque.flat();
    if (!leidas.length && falla) {
      throw falla instanceof ErrorIA ? falla : new ErrorIA('La IA no pudo leer el documento. Intenta de nuevo.');
    }
    if (sinLeer.length) console.warn('Partidas sin leer', { obra: sesion, partidas: sinLeer.length });

    const codigos = codigosUnicos(seg.partidas);
    const suministra = suministroGeneral(lineas);
    const porId = new Map(leidas.filter((p) => p.id > 0).map((p) => [p.id, p]));
    const fallidas = new Set(sinLeer.map((p) => p.orden));
    const partidas: LecturaIA['partidas'] = seg.partidas.flatMap((p) => {
      const leida = porId.get(p.orden);
      // De lo que no se pudo leer queda el título: se ve que existe y que hay que revisarlo.
      if (!leida?.compra && !fallidas.has(p.orden)) return [];
      const datos = conCita(lineas, leida?.datos ?? []);
      if (!datos.some((d) => d.campo === 'materiales')) {
        datos.push(...conCita(lineas, [{ campo: 'materiales' as const, valor: p.titulo, unidad: null, linea: p.desde }]));
      }
      return [
        {
          codigo: codigos.get(p.orden)!,
          nombre: p.titulo,
          tipo: leida?.por_disenar ? ('por_disenar' as const) : ('definida' as const),
          datos: [...datos, ...datosFijos(p, lineas), ...(suministra ? [suministra] : [])],
        },
      ];
    });
    leidas
      .filter((p) => p.id <= 0 && p.compra)
      .forEach((p, i) =>
        partidas.push({
          codigo: `P${i + 1}`,
          nombre: p.nombre,
          tipo: p.por_disenar ? 'por_disenar' : 'definida',
          datos: [...conCita(lineas, p.datos), ...(suministra ? [suministra] : [])],
        }),
      );
    return { lectura: { obra, partidas }, sinLeer };
  }

  /** Nombre, comuna, alcance: están al principio, y el municipio suele firmar en la última página. */
  async #leerGeneral(sesion: string, lineas: Linea[], seg: DocumentoSegmentado): Promise<LecturaIA['obra']> {
    const indice = new Set(seg.paginasIndice);
    let texto = '';
    let hasta = 0;
    while (hasta < lineas.length && texto.length < MAX_GENERAL) {
      if (!indice.has(lineas[hasta]!.pagina)) {
        const l = numerar(lineas, hasta, hasta);
        if (l) texto += `${l}\n`;
      }
      hasta++;
    }
    const ultima = lineas.findIndex((l) => l.pagina === lineas.at(-1)!.pagina);
    if (ultima >= hasta) texto += `…\n${numerar(lineas, ultima, lineas.length - 1)}`;
    const r = await pedirJson(this.#ia, {
      sesion: `${sesion}-global`,
      nombre: 'lectura_global',
      instrucciones: REGLAS_GENERAL,
      turnos: [{ rol: 'persona', texto }],
      formato: LecturaGeneral,
      directo: true,
      esperaMs: ESPERA_BLOQUE_MS,
    });
    return conCita(lineas, r.obra);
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
      `<ficha>\n${JSON.stringify(fichaBreve(obra.ficha))}\n</ficha>`,
      `<pendientes>\n${JSON.stringify(avanceBreve(obra.avance))}\n</pendientes>`,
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
