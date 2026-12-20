import {
  LecturaIA,
  RespuestaIA,
  type AnalisisEett,
  type Avance,
  type Ficha,
  type LineaLista,
  type NombreHerramienta,
  type AgenteEnCurso,
  type PasoAgente,
  type Pedido,
  type ProgresoLectura,
  type Recomendado,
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
  nombreConContexto,
  paginasRelevantesParaChat,
  segmentarDocumento,
  type BloqueCapitulo,
  type DocumentoSegmentado,
  type PartidaChunk,
} from '@aswo/core';
import { datosFijos, suministroGeneral } from '../../documentos/domain/datos-fijos.ts';
import { citar, lineasDe, numerar, type Linea } from '../../documentos/domain/lineas.ts';
import {
  claveUso,
  pasoDe,
  reglasHerramientas,
  revisarUso,
  TurnoIA,
  type Herramientas,
} from '../domain/herramientas.ts';
import { fueraDePermiso, rechazo } from '../domain/guardia.ts';
import { ordenCorta, pedidoSimple, revisarRespuesta, soloCuentaObra } from '../domain/revisar-respuesta.ts';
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
/** Consultas por respuesta: alcanza para comparar sin hacer esperar de más. */
const MAX_PASOS = 5;
/** Pasado este tiempo responde con lo que ya averiguó. */
const TOPE_PASOS_MS = 60_000;
const MAX_RESULTADO = 12_000;
/** Una respuesta directa toma pocos segundos: si no llega, se sigue por el camino largo. */
const ESPERA_DIRECTA_MS = 20_000;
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
/** Las opciones numeradas como se ven: la persona dice «la segunda» o «la de Easy». */
const mostradoBreve = (mostrados: Recomendado[]) =>
  mostrados.map((r, i) => ({
    material: i + 1,
    nombre: r.nombre,
    opciones: r.opciones.map((p, j) => ({ opcion: j + 1, nombre: p.nombre, tienda: p.tienda, precio: p.precio })),
  }));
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

/**
 * En un documento corto la IA lee todo de una vez y nombra las partidas ella misma: puede repetir el
 * índice, tomar un capítulo por partida o saltarse una. Manda la lista que reconoció el código, en el
 * orden del documento; de la IA salen los datos y lo que no trae número.
 */
function conPartidasDelDocumento(lectura: LecturaIA, seg: DocumentoSegmentado): LecturaIA {
  type Partida = LecturaIA['partidas'][number];
  const limpio = (c: string) => c.trim().replace(/(\.0+)?[.)–\s-]*$/, '');
  const deLaIA = new Map<string, Partida[]>();
  for (const p of lectura.partidas) deLaIA.set(limpio(p.codigo), [...(deLaIA.get(limpio(p.codigo)) ?? []), p]);

  const titulos = new Set(seg.encabezados.map((p) => p.codigo));
  const codigos = codigosUnicos(seg.partidas);
  const propias = seg.partidas.map(({ orden, codigo, titulo }): Partida => {
    const leidas = deLaIA.get(codigo) ?? [];
    const repetidas = seg.partidas.filter((p) => p.codigo === codigo);
    // Un código repetido en el documento son partidas distintas; repetido solo por la IA, es la misma.
    const suyas = repetidas.length > 1 ? leidas.slice(repetidas.findIndex((p) => p.orden === orden)).slice(0, 1) : leidas;
    const datos = new Map(suyas.flatMap((p) => p.datos).map((d) => [`${d.campo}|${d.valor}|${d.unidad}`, d]));
    return {
      codigo: codigos.get(orden)!,
      nombre: suyas.at(-1)?.nombre ?? titulo,
      tipo: suyas.at(-1)?.tipo ?? 'definida',
      datos: [...datos.values()],
    };
  });
  const agrupa = (codigo: string) => codigo && [...deLaIA.keys()].some((c) => c.startsWith(`${codigo}.`));
  const otras = [...deLaIA].flatMap(([codigo, ps]) => (titulos.has(codigo) || agrupa(codigo) ? [] : ps));
  return { ...lectura, partidas: [...propias, ...otras] };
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
      lectura = conPartidasDelDocumento(await this.leer(sesion, paginas), seg);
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
      ...auditarChunks(seg.encabezados),
    ];

    // Enriquecemos las partidas segmentadas con los materiales/normas extraídos por la IA cuando coinciden.
    const porCodigoIa = new Map<string, LecturaIA['partidas'][number]>();
    for (const p of lectura.partidas) porCodigoIa.set(p.codigo.trim(), p);
    const codigos = codigosUnicos(seg.partidas);

    const partidasEett = seg.partidas.length
      ? seg.partidas.map((chunk) => {
          const base = { ...partidaDesdeChunk(chunk), titulo: nombreConContexto(chunk, seg.partidas) };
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
      capitulos: Math.max(1, new Set(seg.partidas.map((p) => p.capituloCodigo)).size),
      resumen,
      partidas: partidasEett,
      alertas,
      secciones: seg.encabezados
        .filter((p) => !seg.partidas.includes(p))
        .map(({ codigo, titulo, paginaInicio }) => ({ codigo, titulo, pagina: paginaInicio })),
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
        // El grupo dice de qué es la partida: «Barniz» solo no dice si va en un escaño o en una viga.
        .map((p) => `### id=${p.orden}\n${p.grupo ? `dentro de: ${p.grupo}\n` : ''}${numerar(lineas, p.desde, p.hasta)}`)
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
          nombre: nombreConContexto(p, seg.partidas),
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

  /**
   * El modelo elige qué consultar, mira el resultado y decide el paso siguiente, hasta responder.
   * Sin herramientas, o si una consulta lo deja sin respuesta, contesta con lo que ya se sabe.
   */
  async conversar(
    sesion: string,
    obra: {
      /** null = todavía no tiene nombre propio. */
      nombre: string | null;
      paginas: string[];
      ficha: Ficha;
      avance: Avance;
      lista: LineaLista[];
      /** Materiales que la persona no quiere que le recomienden. */
      descartados?: string[];
      /** Lo último que se le mostró para elegir, en el orden de la pantalla. */
      mostrados?: Recomendado[];
      pedido: Pedido;
      /** Lo medido en los planos, si los hay. */
      planos?: object | null;
      compra: object | null;
      /** Nadie de los nuestros llega a la comuna, y lo que hay en otras zonas. */
      cobertura?: object | null;
      /** La etapa que la persona tiene abierta y la que le toca. */
      pantalla?: object;
      turnos: Turno[];
    },
    herramientas: Herramientas = {},
    alAvanzar: (avance: AgenteEnCurso) => void = () => {},
  ): Promise<{ respuesta: RespuestaIA; pasos: PasoAgente[] }> {
    // Lo que ninguna cuenta puede pedir no llega a la IA: se rechaza igual siempre y no gasta tokens.
    const ultimo = obra.turnos.at(-1);
    const motivo = ultimo?.rol === 'persona' ? fueraDePermiso(ultimo.texto) : null;
    if (motivo) {
      console.warn('Agente: pedido fuera de permiso', { obra: sesion, motivo });
      return { respuesta: rechazo(motivo), pasos: [] };
    }
    const hoy = hoyEnChile();
    const contexto = [
      documentoSeleccionado(obra.paginas, ultimo?.texto ?? ''),
      `<ficha>\n${JSON.stringify(fichaBreve(obra.ficha))}\n</ficha>`,
      `<pendientes>\n${JSON.stringify(avanceBreve(obra.avance))}\n</pendientes>`,
      `<lista>\n${JSON.stringify(obra.lista.map(({ nombre, cantidad, unidad }, i) => ({ n: i + 1, nombre, cantidad, unidad })))}\n</lista>`,
      ...(obra.descartados?.length ? [`<no_considerar>\n${JSON.stringify(obra.descartados)}\n</no_considerar>`] : []),
      ...(obra.mostrados?.length ? [`<mostrado>\n${JSON.stringify(mostradoBreve(obra.mostrados))}\n</mostrado>`] : []),
      // La fecha es opcional: sin una, la pantalla ya dice «lo antes posible».
      `<pedido>\n${JSON.stringify({ ...obra.pedido, fecha: obra.pedido.fecha ?? 'lo antes posible' })}\n</pedido>`,
      ...(obra.planos ? [`<planos>\n${JSON.stringify(obra.planos)}\n</planos>`] : []),
      `<compra>\n${obra.compra ? JSON.stringify(obra.compra) : 'Todavía no se ha cotizado.'}\n</compra>`,
      ...(obra.cobertura ? [`<cobertura>\n${JSON.stringify(obra.cobertura)}\n</cobertura>`] : []),
      ...(obra.pantalla && Object.values(obra.pantalla).some(Boolean) ? [`<pantalla>${JSON.stringify(obra.pantalla)}</pantalla>`] : []),
      `<nombre>${obra.nombre ?? 'Sin nombre'}</nombre>`,
      `<hoy>${hoy}</hoy>`,
    ].join('\n\n');
    const mensajesPersona = obra.turnos.filter((t) => t.rol === 'persona').map((t) => t.texto);
    const iniciales: Turno[] = [{ rol: 'persona', texto: contexto }, ...obra.turnos.slice(-MEMORIA)];
    const resultados: string[] = [];
    const pasos: PasoAgente[] = [];
    const revisar = (r: RespuestaIA) => revisarRespuesta(r, { ...obra, hoy, mensajesPersona, resultados: [JSON.stringify([obra.planos ?? '', obra.cobertura ?? '', mostradoBreve(obra.mostrados ?? [])]), ...resultados] });
    const responder = async (turnos: Turno[]) => ({
      respuesta: await pedirJson(
        this.#ia,
        { sesion, nombre: 'respuesta', instrucciones: REGLAS_CONVERSACION, turnos, formato: RespuestaIA },
        revisar,
      ),
      pasos,
    });
    const inicio = Date.now();
    const medir = (modo: string) =>
      console.info('Agente: respondió', { obra: sesion, modo, pasos: pasos.length, segundos: Math.round((Date.now() - inicio) / 100) / 10 });

    // «Quiero arreglar el piso del baño» no necesita consultas ni razonar largo: se contesta de una vez.
    const dicho = ultimo?.rol === 'persona' ? ultimo.texto : '';
    if (!obra.paginas.length && !obra.compra && !obra.planos && pedidoSimple(dicho)) {
      try {
        const respuesta = await pedirJson(
          this.#ia,
          { sesion, nombre: 'respuesta', instrucciones: REGLAS_CONVERSACION, turnos: iniciales, formato: RespuestaIA, directo: true, esperaMs: ESPERA_DIRECTA_MS },
          revisar,
        );
        medir('directo');
        return { respuesta: soloCuentaObra(dicho) ? { ...respuesta, agregar: false } : respuesta, pasos };
      } catch (e) {
        if (!(e instanceof ErrorIA)) throw e;
        console.warn('Agente: la respuesta directa no sirvió', { obra: sesion, motivo: e.message });
      }
    }

    const disponibles = Object.keys(herramientas) as NombreHerramienta[];
    if (!disponibles.length) return responder(iniciales);

    const instrucciones = REGLAS_CONVERSACION + reglasHerramientas(disponibles, MAX_PASOS);
    const usados: string[] = [];
    // «Agrégame 20 sacos» se cumple sin razonar antes. Si así no resulta, abajo se intenta razonando.
    const directo = ordenCorta(ultimo?.texto ?? '');
    const limite = Date.now() + TOPE_PASOS_MS;
    let turnos = iniciales;
    try {
      while (pasos.length < MAX_PASOS && Date.now() < limite) {
        const { herramienta, ...respuesta } = await pedirJson(
          this.#ia,
          { sesion, nombre: 'turno', instrucciones, turnos, formato: TurnoIA, directo },
          (t) => (t.herramienta ? revisarUso(t.herramienta, disponibles, usados) : revisar(t)),
        );
        if (!herramienta) {
          medir(directo ? 'orden' : 'consultas');
          return { respuesta, pasos };
        }
        usados.push(claveUso(herramienta));
        alAvanzar({ pasos: [...pasos], ahora: herramienta.nombre, consulta: herramienta.consulta?.trim() || null });
        const r = await herramientas[herramienta.nombre]!((herramienta.consulta ?? '').trim()).catch((e: unknown) => {
          console.warn('Agente: falló la consulta', herramienta.nombre, e instanceof Error ? e.message : e);
          return { datos: { error: 'No se pudo consultar.' }, titulo: 'Intentó una consulta', detalle: 'No respondió. Sigue sin ese dato.' };
        });
        const datos = JSON.stringify(r.datos).slice(0, MAX_RESULTADO);
        resultados.push(datos);
        pasos.push(pasoDe(herramienta, r));
        alAvanzar({ pasos: [...pasos], ahora: 'piensa', consulta: null });
        turnos = [
          ...turnos,
          { rol: 'agente', texto: JSON.stringify({ herramienta, ...respuesta }) },
          { rol: 'persona', texto: `<resultado herramienta="${herramienta.nombre}">\n${datos}\n</resultado>` },
        ];
      }
    } catch (e) {
      // Sin nada averiguado y con el tiempo agotado, insistir solo haría esperar más.
      if (!(e instanceof ErrorIA) || (!pasos.length && Date.now() >= limite)) throw e;
      console.warn('Agente: responde sin más consultas', { obra: sesion, pasos: pasos.length, motivo: e.message });
    }
    const averiguado = resultados.length ? `\n\n<averiguado>\n${resultados.join('\n')}\n</averiguado>` : '';
    return responder([{ rol: 'persona', texto: contexto + averiguado }, ...iniciales.slice(1)]);
  }
}
