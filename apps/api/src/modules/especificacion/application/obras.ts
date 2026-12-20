import { segmentarDocumento } from '@aswo/core';
import { randomUUID } from 'node:crypto';
import {
  cantidadRara,
  comunaEn,
  empresaCompleta,
  faltaEnPedido,
  mismoMaterial,
  estaDescartado,
  lineaDeProducto,
  MAX_MATERIALES,
  PEDIDO_VACIO,
  type AccionPedido,
  type AnalisisEett,
  type AprobarCubicacion,
  type CambioHecho,
  type CambioParametroPlano,
  type CambioPedido,
  type DatoPersona,
  type Descarte,
  type Decision,
  type EstadoObra,
  type Ficha,
  type LineaLista,
  type MaterialesPartida,
  type Mensaje,
  type NuevaPartida,
  type AgenteEnCurso,
  type PasoAgente,
  type Panel,
  type Partida,
  type Pedido,
  type ProgresoLectura,
  type Propuesta,
  type Recomendado,
  type RespuestaIA,
  type ResumenObra,
  type Usuario,
  type SugerenciaParecido,
  type UsarParecido,
  licitacionCerrada,
  pideObraCompleta,
  esPregunta,
  pideVer,
  type VistaLicitacion,
  type VistaObra,
  type Hito,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { hoyEnChile } from '../../../shared/hoy.ts';
import type { Catalogo } from '../../catalogo/application/catalogo.ts';
import type { Agente } from '../../agente/application/agente.ts';
import type { Herramientas } from '../../agente/domain/herramientas.ts';
import { herramientasDeObra } from './consultas.ts';
import { ErrorIA, type Turno } from '../../agente/application/modelo-ia.ts';
import { cubicacionVacia, verCubicacion, type CubicacionGuardada } from '../../cubicacion/domain/cubicacion.ts';
import { sha256De, type ExtraccionPdf, type OpcionesExtraccion } from '../../documentos/infrastructure/pdf.ts';
import {
  aprobarDiseno,
  armarFicha,
  confirmar,
  conservarConfirmados,
  evaluar,
  fichaVacia,
  sumarPartida,
} from '../domain/ficha.ts';
import { pideEmpezar } from '../domain/empezar.ts';
import { dijoQueCancelo } from '../domain/cancelar.ts';
import { eligeOpcion, ultimosMostrados } from '../domain/elegir.ts';
import { cambiarLista, claveDe, type CambioPedidoLista } from '../domain/cambios-lista.ts';
import { lineasDeFicha, materialesDeFicha, vistaMateriales } from '../domain/materiales.ts';
import { datosDeLicitacion, lineasDeLicitacion, partidasDeLicitacion } from '../domain/licitacion.ts';
import { aplicarItemizado, capitulosDe, leerItemizado, reaplicarItemizado, type HojaItemizado, type ItemizadoGuardado } from '../domain/itemizado.ts';
import { cambiarParametro, leerPlanos, leerPlanosPdf, lineasDesdePlanos, vistaPlanos, type PlanosGuardados } from '../domain/planos.ts';

/** Líneas sin producto que se revisan de una vez. */
const MAX_PARECIDOS = 40;
const ANTES_POSIBLE = /lo antes posible|cuanto antes|lo m[aá]s (?:pronto|r[aá]pido) posible/i;

/** Al mejorar la lectura se sube la versión, para no reutilizar resultados de la anterior. */
const claveCache = (sha256: string) => `v3:${sha256}`;

/** Turno de la conversación, con lo necesario para mostrarlo. */
export interface TurnoGuardado extends Turno {
  /** Registro de una decisión, no algo que la persona escribió. */
  aviso?: boolean;
  /** Avance de la persona en las pantallas. No se le manda a la IA: ya recibe la lista, el pedido y la compra. */
  hito?: Hito;
  panel?: Panel;
  /** Material que la persona descartó, o que quiso de vuelta. */
  descarte?: Descarte;
  accion?: AccionPedido;
  /** Las solicitudes que se cancelan si la persona dice que sí. */
  cancelar?: string[];
  propuestaId?: string | null;
  recomendados?: Recomendado[];
  /** Materiales que se sumaron a la lista porque la persona lo pidió. */
  agregados?: string[];
  cambios?: CambioHecho[];
  sinCambiar?: string[];
  /** Cuándo lo escribió el agente sin que nadie le preguntara. */
  avisado?: string;
  pasos?: PasoAgente[];
}

export interface Obra {
  id: string;
  empresaId: string;
  creadaPor: string;
  nombre: string;
  estado: EstadoObra;
  error: string | null;
  creada: string;
  paginas: string[];
  ficha: Ficha;
  descartes: string[];
  turnos: TurnoGuardado[];
  propuestas: Propuesta[];
  /** Por código de partida. */
  cubicaciones: Record<string, CubicacionGuardada>;
  lista: LineaLista[];
  pedido: CambioPedido;
  documentoSha256?: string | null;
  lecturaProgreso?: ProgresoLectura | null;
  analisis?: AnalisisEett | null;
  planos?: PlanosGuardados | null;
  itemizado?: ItemizadoGuardado | null;
  licitacion?: VistaLicitacion | null;
}

export interface CacheEett {
  paginas: string[];
  ficha: Ficha;
  descartes: string[];
  analisis: AnalisisEett;
}

export type ObraListada = Pick<Obra, 'id' | 'nombre' | 'estado' | 'creada' | 'ficha' | 'lista'> &
  Pick<ResumenObra, 'compra'> & { ultimoTurno: TurnoGuardado | null };

/** Puerto. Toda lectura pide la empresa: una obra ajena es igual a una que no existe. */
export interface RepositorioObras {
  crear(obra: Obra): Promise<void>;
  listar(empresaId: string): Promise<ObraListada[]>;
  buscar(empresaId: string, id: string): Promise<Obra | null>;
  /** Bloquea la obra mientras la cambia, para que dos cambios a la vez no se pisen. */
  actualizar(empresaId: string, id: string, cambio: (obra: Obra) => Obra): Promise<Obra | null>;
  /** Marca con error las lecturas que quedaron a medias al apagar el servidor. */
  cortarLecturas(motivo: string): Promise<void>;
  /** Estado de la compra de la obra: null si nunca se pidió cotizar. */
  estadoCompra(empresaId: string, id: string): Promise<'cotizada' | 'comprada' | 'recibida' | null>;
  /** Deja de mostrar la obra; sus datos se conservan. false si no estaba. */
  eliminar(empresaId: string, id: string): Promise<boolean>;
  buscarCacheEett?(sha256: string): Promise<CacheEett | null>;
  guardarCacheEett?(sha256: string, datos: CacheEett): Promise<void>;
}

type LeerPdf = (archivo: Uint8Array) => Promise<string[]>;
type ExtraerPdf = (archivo: Uint8Array, opciones?: OpcionesExtraccion) => Promise<ExtraccionPdf>;

/** Productos del catálogo que se muestran por cada material recomendado. */
const OPCIONES = 3;

/** Nombre provisorio: el agente lo cambia cuando sabe de qué se trata. */
const SIN_NOMBRE = /^Pedido del \d/;

const ESTADO_DE = { aceptar: 'aceptada', rechazar: 'rechazada', pedir_cambios: 'con_cambios' } as const;

export class Obras {
  readonly #repo: RepositorioObras;
  readonly #agente: Agente;
  readonly #leerPdf: LeerPdf;
  readonly #extraerPdf?: ExtraerPdf;
  readonly #catalogo: Pick<Catalogo, 'buscar' | 'recomendar'> & Partial<Pick<Catalogo, 'sugerir' | 'porIds'>>;
  /** Lo que va consultando el agente mientras responde, por obra. Se borra al terminar. */
  readonly #enCurso = new Map<string, AgenteEnCurso>();
  /** La respuesta vigente de cada obra. Si cambia (se canceló o llegó otro mensaje), la anterior no se guarda. */
  readonly #turnos = new Map<string, symbol>();

  constructor(
    repo: RepositorioObras,
    agente: Agente,
    leerPdf: LeerPdf,
    catalogo: Pick<Catalogo, 'buscar' | 'recomendar'> & Partial<Pick<Catalogo, 'sugerir' | 'porIds'>>,
    extraerPdf?: ExtraerPdf,
  ) {
    this.#repo = repo;
    this.#agente = agente;
    this.#leerPdf = leerPdf;
    this.#catalogo = catalogo;
    this.#extraerPdf = extraerPdf;
  }

  async listar(quien: Usuario): Promise<ResumenObra[]> {
    return (await this.#repo.listar(quien.empresa.id)).map(({ ficha, lista, ultimoTurno, ...o }) => {
      const { listaPara, pendientes } = evaluar(ficha);
      return {
        ...o,
        partidas: ficha.partidas.length,
        materiales: lista.length,
        listaPara,
        pendientes: pendientes.length,
        aviso: ultimoTurno?.avisado && o.compra !== 'recibida' ? aMensaje(ultimoTurno).texto : null,
      };
    });
  }

  /**
   * La persona elimina la compra: deja de verse, pero sus datos se conservan. No se puede
   * mientras se lee el documento ni con cotizaciones enviadas o una compra en curso.
   */
  async eliminar(quien: Usuario, id: string): Promise<void> {
    const obra = await this.#obtener(quien, id);
    if (obra.estado === 'leyendo') throw new ErrorNegocio('ocupado', 'Espera a que termine de leer el documento para eliminarla.');
    const compra = await this.#repo.estadoCompra(quien.empresa.id, id);
    if (compra === 'cotizada') {
      throw new ErrorNegocio('invalido', 'Esta compra tiene cotizaciones enviadas a proveedores. Cancela el pedido antes de eliminarla.');
    }
    if (compra === 'comprada') throw new ErrorNegocio('invalido', 'Esta compra está en curso. Espera a recibirla o anúlala antes de eliminarla.');
    if (!(await this.#repo.eliminar(quien.empresa.id, id))) throw new ErrorNegocio('no_existe', 'Esa compra ya no existe.');
  }

  /** Guarda la obra de inmediato. Si trae documento, usa caché SHA-256 o procesa en segundo plano. */
  async crear(quien: Usuario, nombre: string, archivo?: Uint8Array): Promise<VistaObra> {
    const ahora = new Date().toISOString();
    const baseFicha = confirmar(fichaVacia(), null, 'obra', { valor: nombre, unidad: null }, ahora);
    const sha256 = archivo && archivo.byteLength > 0 ? sha256De(archivo) : null;
    const cache = sha256 ? await this.#repo.buscarCacheEett?.(claveCache(sha256)) : null;

    if (archivo && cache) {
      const obra: Obra = {
        id: randomUUID(),
        empresaId: quien.empresa.id,
        creadaPor: quien.id,
        nombre,
        estado: 'lista',
        error: null,
        creada: ahora,
        paginas: cache.paginas,
        ficha: conservarConfirmados(baseFicha, cache.ficha),
        descartes: cache.descartes,
        turnos: [],
        propuestas: [],
        cubicaciones: {},
        lista: [],
        pedido: {},
        documentoSha256: sha256,
        lecturaProgreso: null,
        analisis: { ...cache.analisis, cacheado: true },
      };
      const leida = conLectura(obra);
      await this.#repo.crear(leida);
      return vista(leida);
    }

    const paginas = archivo && !this.#extraerPdf ? await this.#paginasDe(archivo) : [];
    const progresoInicial: ProgresoLectura | null = archivo
      ? {
          etapa: 'extrayendo',
          porcentaje: 8,
          detalle: 'Extrayendo páginas y detectando imágenes o escaneos…',
          paginasTotales: paginas.length,
          paginasProcesadas: 0,
          paginasVisuales: 0,
          bloquesTotales: 1,
          bloquesProcesados: 0,
        }
      : null;

    const obra: Obra = {
      id: randomUUID(),
      empresaId: quien.empresa.id,
      creadaPor: quien.id,
      nombre,
      estado: archivo ? 'leyendo' : 'lista',
      error: null,
      creada: ahora,
      paginas,
      ficha: baseFicha,
      descartes: [],
      turnos: [],
      propuestas: [],
      cubicaciones: {},
      lista: [],
      pedido: {},
      documentoSha256: sha256,
      lecturaProgreso: progresoInicial,
      analisis: null,
    };
    await this.#repo.crear(obra);
    if (archivo) void this.#leer(obra, this.#extraerPdf ? archivo : undefined);
    return vista(obra);
  }

  async ver(quien: Usuario, id: string): Promise<VistaObra> {
    return vista(await this.#obtener(quien, id));
  }

  /** Para una obra creada sin documento: reutiliza caché SHA-256 o procesa en segundo plano. */
  async subirDocumento(quien: Usuario, id: string, archivo: Uint8Array): Promise<VistaObra> {
    await this.#obtener(quien, id); // Una obra ajena no existe, aunque el PDF esté malo.
    const sha256 = archivo.byteLength > 0 ? sha256De(archivo) : null;
    const cache = sha256 ? await this.#repo.buscarCacheEett?.(claveCache(sha256)) : null;

    if (cache) {
      const obra = await this.#cambiar(quien, id, (o) => {
        if (o.paginas.length) throw new ErrorNegocio('invalido', 'Esta obra ya tiene documento.');
        return {
          ...o,
          paginas: cache.paginas,
          estado: 'lista',
          error: null,
          ficha: conservarConfirmados(o.ficha, cache.ficha),
          descartes: cache.descartes,
          documentoSha256: sha256,
          lecturaProgreso: null,
          analisis: { ...cache.analisis, cacheado: true },
        };
      });
      return vista(obra);
    }

    const paginas = !this.#extraerPdf ? await this.#paginasDe(archivo) : [];
    const progresoInicial: ProgresoLectura = {
      etapa: 'extrayendo',
      porcentaje: 8,
      detalle: 'Extrayendo páginas y detectando imágenes o escaneos…',
      paginasTotales: paginas.length,
      paginasProcesadas: 0,
      paginasVisuales: 0,
      bloquesTotales: 1,
      bloquesProcesados: 0,
    };

    const obra = await this.#cambiar(quien, id, (o) => {
      if (o.paginas.length) throw new ErrorNegocio('invalido', 'Esta obra ya tiene documento.');
      return {
        ...o,
        paginas,
        estado: 'leyendo',
        error: null,
        documentoSha256: sha256,
        lecturaProgreso: progresoInicial,
        analisis: null,
      };
    });
    void this.#leer(obra, this.#extraerPdf ? archivo : undefined);
    return vista(obra);
  }

  async leerDeNuevo(quien: Usuario, id: string): Promise<VistaObra> {
    const obra = await this.#cambiar(quien, id, (o) => {
      if (!o.paginas.length) throw new ErrorNegocio('invalido', 'Esta obra no tiene documento.');
      return {
        ...o,
        estado: 'leyendo',
        error: null,
        lecturaProgreso: {
          etapa: 'dividiendo',
          porcentaje: 20,
          detalle: `Preparando ${o.paginas.length} páginas para reanalizar…`,
          paginasTotales: o.paginas.length,
          paginasProcesadas: o.paginas.length,
          paginasVisuales: 0,
          bloquesTotales: 1,
          bloquesProcesados: 0,
        },
      };
    });
    void this.#leer(obra);
    return vista(obra);
  }

  /** `compra` es lo que se sabe de las cotizaciones de la obra, para que el agente lo pueda explicar. */
  async conversar(
    quien: Usuario,
    id: string,
    mensaje: string,
    compra: object | null = null,
    consultas: Herramientas = {},
    viendoRecomendacion = false,
    /** Solo si nadie de los nuestros llega a la comuna. */
    cobertura: object | null = null,
    pantalla: { viendo?: Panel | undefined; sigue?: Panel | undefined } = {},
  ): Promise<VistaObra> {
    const obra = await this.#obtener(quien, id);
    exigirLibre(obra);
    const pregunta: TurnoGuardado = { rol: 'persona', texto: mensaje };
    const inicio = respuestaAEmpezar(quien, obra, mensaje, viendoRecomendacion, compra !== null);
    if (inicio) {
      return vista(await this.#cambiar(quien, id, (o) => ({ ...o, turnos: [...o.turnos, pregunta, inicio] })));
    }
    const descartados = descartadosDe(obra);
    // Los mismos que ve la persona, en el mismo orden.
    const mostrados = ultimosMostrados(obra.turnos).filter((r) => !estaDescartado(r.nombre, descartados));
    const lugar = eligeOpcion(mensaje, mostrados);
    if (lugar !== null) {
      const elegido = mostrados.find((r) => r.opciones.length)!;
      const linea = lineaDeProducto(elegido.opciones[lugar]!, elegido.cantidad ?? 1);
      return vista(await this.#cambiar(quien, id, (o) => conElegida(o, pregunta, lugar, linea)));
    }
    const clave = `${quien.empresa.id}:${id}`;
    const contexto = {
      nombre: SIN_NOMBRE.test(obra.nombre) ? null : obra.nombre,
      pedido: pedidoDe(obra),
      compra,
      cobertura,
      pantalla,
      paginas: obra.paginas,
      ficha: obra.ficha,
      avance: evaluar(obra.ficha),
      lista: obra.lista,
      descartados,
      mostrados,
      planos: planosBreve(obra),
      turnos: [...obra.turnos.filter((t) => !t.hito), pregunta],
    };
    const turno = Symbol(mensaje.slice(0, 40));
    this.#turnos.set(clave, turno);
    const vigente = () => this.#turnos.get(clave) === turno;
    const avanza = (a: AgenteEnCurso) => void (vigente() && this.#enCurso.set(clave, a));
    const responder = async () => {
      avanza({ pasos: [], ahora: 'piensa', consulta: null });
      const { respuesta, pasos } = await this.#agente.conversar(
        id,
        contexto,
        { ...herramientasDeObra(obra, this.#catalogo), ...consultas },
        avanza,
      );
      if (respuesta.materiales.length || respuesta.cambios.some((c) => c.accion === 'reemplazar')) avanza({ pasos, ahora: 'productos', consulta: null });
      const [recomendados, pedidos] = await Promise.all([
        this.#recomendados(respuesta),
        this.#cambiosPedidos(respuesta, obra.lista),
      ]);
      return { r: respuesta, pasos, recomendados, pedidos };
    };
    let sigue = false;
    const { r, pasos, recomendados, pedidos } = await responder().finally(() => {
      sigue = vigente();
      if (!sigue) return;
      this.#enCurso.delete(clave);
      this.#turnos.delete(clave);
    });
    // La persona lo canceló mientras se preparaba: no queda nada, ni su mensaje ni la respuesta.
    if (!sigue) return vista(await this.#obtener(quien, id));
    // Con un pedido en marcha, la persona no puede quedarse creyendo que se canceló.
    if (compra && dijoQueCancelo(r.mensaje)) {
      r.mensaje = 'Ojo, todavía tienes un pedido enviado a tus proveedores. Si lo quieres cancelar, escribe “cancela el pedido” y te pido confirmarlo.';
    }
    // «Lo antes posible» es no tener fecha: con la de hoy, los proveedores verían un plazo que nadie puso.
    const pronto = ANTES_POSIBLE.test(mensaje) && (!r.pedido?.fecha || r.pedido.fecha === hoyEnChile());
    if (pronto && r.pedido) r.pedido.fecha = null;
    // Comuna y fecha ya quedan anotadas en el pedido: no se pregunta dos veces lo mismo.
    const repetida =
      (r.propuesta?.campo === 'fecha_requerida' && Boolean(r.pedido?.fecha)) ||
      (r.propuesta?.campo === 'comuna' && Boolean(r.pedido?.comuna));
    // Una pregunta se contesta donde está la persona: solo se cambia de pantalla si pidió verla o algo cambió.
    const pedidoDicho = Object.entries(anotadoEn(r) ?? {}).some(([k, v]) => contexto.pedido[k as keyof Pedido] !== v);
    const hizo =
      pedidoDicho || r.propuesta || r.borrar || recomendados.length || pedidos.length || r.elegidas.length || pasos.some((p) => p.herramienta === 'comparar_ofertas');
    if (!hizo && esPregunta(mensaje) && !pideVer(mensaje)) r.panel = null;
    // Borrar partidas también queda como propuesta: solo se quitan cuando la persona lo confirma.
    const propuesta: Propuesta | null =
      propuestaDeBorrar(r, obra.ficha) ??
      (r.propuesta && !repetida ? { id: randomUUID(), ...r.propuesta, estado: 'pendiente', comentario: null } : null);
    return vista(
      await this.#cambiar(quien, id, (o) => {
        // La persona pidió agregarlos (revisar-respuesta.ts lo comprueba): no tiene que elegirlos uno por uno.
        const cambio = cambiarLista(o.lista, pedidos);
        const elegidas = r.elegidas.flatMap(({ material, opcion, cantidad }) => {
          const m = mostrados[material - 1];
          const p = m?.opciones[opcion - 1];
          return p ? [{ nombre: m.nombre, motivo: m.motivo, cantidad: cantidad ?? m.cantidad, opciones: [p] }] : [];
        });
        const nuevas = lineasPedidas([...elegidas, ...(r.agregar ? recomendados : [])], cambio.lista);
        const lista = [...cambio.lista, ...nuevas].slice(0, MAX_MATERIALES);
        const agregados = lista.slice(cambio.lista.length).map((l) => l.nombre);
        return {
          ...(r.nombre && SIN_NOMBRE.test(o.nombre) ? conNombre(o, r.nombre.trim()) : o),
          pedido: { ...o.pedido, ...anotadoEn(r), ...(pronto ? { fecha: null } : {}) },
          lista,
          turnos: [
            ...o.turnos,
            pregunta,
            {
              rol: 'agente',
              texto: JSON.stringify(r),
              propuestaId: propuesta?.id ?? null,
              recomendados,
              agregados,
              cambios: cambio.hechos,
              sinCambiar: cambio.sinCambiar,
              pasos,
            },
          ],
          propuestas: propuesta ? [...o.propuestas, propuesta] : o.propuestas,
        };
      }),
    );
  }

  /**
   * Corta la respuesta que se está preparando: lo que el agente termine después se descarta y la
   * obra queda como estaba antes del mensaje. false si no había ninguna en curso.
   */
  cancelarRespuesta(quien: Usuario, id: string): { cancelada: boolean } {
    const clave = `${quien.empresa.id}:${id}`;
    if (!this.#turnos.has(clave)) return { cancelada: false };
    this.#turnos.delete(clave);
    this.#enCurso.delete(clave);
    return { cancelada: true };
  }

  /** En qué va la respuesta que se está preparando. null = ninguna. */
  pasosEnCurso(quien: Usuario, id: string): AgenteEnCurso | null {
    return this.#enCurso.get(`${quien.empresa.id}:${id}`) ?? null;
  }

  /** El agente escribe en la conversación sin que nadie le pregunte. El texto sale de reglas fijas, sin IA. */
  async avisar(empresaId: string, id: string, { texto, panel }: { texto: string; panel: Panel }): Promise<void> {
    const turno: TurnoGuardado = { ...dichoPorCodigo(texto, panel), avisado: new Date().toISOString() };
    await this.#repo.actualizar(empresaId, id, (o) => ({ ...o, turnos: [...o.turnos, turno] }));
  }

  /** Deja en la conversación algo que hizo la persona al cotizar, comprar, pagar o recibir. */
  async anotar(quien: { empresa: { id: string } }, id: string, hito: Hito, texto: string, panel: Panel): Promise<void> {
    await this.#repo.actualizar(quien.empresa.id, id, (o) => conHito(o, hito, texto, panel));
  }

  /** Las solicitudes que el agente preguntó si cancela. Vale solo si fue lo último de la conversación. */
  async porCancelar(quien: Usuario, id: string): Promise<string[] | null> {
    const ultimo = (await this.#obtener(quien, id)).turnos.at(-1);
    return ultimo?.accion === 'confirmar_cancelar' ? (ultimo.cancelar ?? null) : null;
  }

  /** Agrega a la conversación lo que dijo la persona y lo que contesta el código, sin IA. */
  async contestar(
    quien: Usuario,
    id: string,
    t: { pregunta?: string; respuesta?: string; panel?: Panel; cancelar?: string[] },
  ): Promise<VistaObra> {
    const turnos: TurnoGuardado[] = [];
    if (t.pregunta) turnos.push({ rol: 'persona', texto: t.pregunta });
    if (t.respuesta) {
      turnos.push({
        ...dichoPorCodigo(t.respuesta, t.panel ?? null),
        ...(t.cancelar ? { accion: 'confirmar_cancelar', cancelar: t.cancelar } : {}),
      });
    }
    return vista(await this.#cambiar(quien, id, (o) => ({ ...o, turnos: [...o.turnos, ...turnos] })));
  }

  /** Los cambios a la lista, con el producto del catálogo en los reemplazos. */
  #cambiosPedidos({ cambios }: RespuestaIA, lista: LineaLista[]): Promise<CambioPedidoLista[]> {
    return Promise.all(
      cambios.map(async (c) => {
        const hallados =
          c.accion === 'reemplazar' && c.busqueda
            ? await this.#catalogo.buscar({ q: c.busqueda, pagina: 1, ...(c.tienda ? { tienda: c.tienda } : {}) })
            : null;
        // Uno apenas parecido no reemplaza lo que la persona ya eligió.
        const producto = hallados && !hallados.parecidos ? (hallados.productos[0] ?? null) : null;
        return { ...c, clave: claveDe(lista, c), producto };
      }),
    );
  }

  /** La IA dice qué buscar; los productos y sus precios salen del catálogo. */
  #recomendados({ materiales }: RespuestaIA): Promise<Recomendado[]> {
    return Promise.all(
      materiales.map(async ({ busqueda, ...m }) => {
        const opciones = (await this.#catalogo.recomendar(busqueda, m.nombre)).slice(0, OPCIONES);
        if (opciones.length || !this.#catalogo.sugerir) return { ...m, opciones };
        // No está tal cual: se propone uno real del catálogo que se le parezca.
        const [s] = await this.#catalogo.sugerir([busqueda || m.nombre]).catch(() => [null]);
        return { ...m, opciones, parecido: s ? { producto: s.producto, coincide: s.coincide, falta: s.falta } : null };
      }),
    );
  }

  /** Agrega los materiales o cambia los que tienen la misma clave. */
  guardarEnLista(quien: Usuario, id: string, lineas: LineaLista[]): Promise<VistaObra> {
    return this.#cambiarLista(quien, id, (lista) => {
      const porClave = new Map([...lista, ...lineas].map((l) => [l.clave, l]));
      if (porClave.size > MAX_MATERIALES) throw new ErrorNegocio('invalido', `Máximo ${MAX_MATERIALES} materiales.`);
      return [...porClave.values()];
    });
  }

  /** Como la lista, se puede completar mientras la IA lee el documento. */
  async guardarPedido(quien: Usuario, id: string, cambio: CambioPedido): Promise<VistaObra> {
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) => {
          const nueva = { ...o, pedido: { ...o.pedido, ...cambio } };
          return conHito(nueva, 'pedido', textoPedido(pedidoDe(nueva)), 'pedido');
        }),
      ),
    );
  }

  /** Mide los planos con código: la IA no interviene en las cantidades. Reemplaza los planos anteriores. */
  async subirPlanos(
    quien: Usuario,
    id: string,
    archivos: Array<{ nombre: string; texto: string; pdf?: boolean }>,
  ): Promise<VistaObra> {
    const ahora = new Date().toISOString();
    const dibujos = archivos.filter((a) => !a.pdf);
    // Si viene algún DXF o DWG se mide ese; los PDF solo cuando no hay otro plano.
    const planos = dibujos.length ? leerPlanos(dibujos, ahora) : leerPlanosPdf(archivos, ahora);
    const texto = dibujos.length
      ? `Subiste ${contar(archivos.length, 'plano', 'planos')} y medí las cantidades.`
      : `Subiste ${contar(archivos.length, 'plano', 'planos')} en PDF y calculé con las medidas escritas.`;
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) => conHito({ ...o, planos }, 'documento', texto, 'especificacion')),
      ),
    );
  }

  async cambiarParametroPlano(quien: Usuario, id: string, { clave, valor }: CambioParametroPlano): Promise<VistaObra> {
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) => {
          if (!o.planos) throw new ErrorNegocio('invalido', 'Primero sube los planos.');
          return { ...o, planos: cambiarParametro(o.planos, clave, valor) };
        }),
      ),
    );
  }

  /** La persona aprueba lo cubicado: los materiales pasan a la lista con el margen y por envase. */
  async pasarPlanosALista(quien: Usuario, id: string): Promise<VistaObra> {
    const obra = await this.#obtener(quien, id);
    if (!obra.planos) throw new ErrorNegocio('invalido', 'Primero sube los planos.');
    const lineas = lineasDesdePlanos(obra.planos);
    if (!lineas.length) throw new ErrorNegocio('invalido', 'Faltan datos de los planos para cubicar.');
    return this.guardarEnLista(quien, id, lineas);
  }

  /** La persona acepta las superficies del plano: completan solo las partidas sin cantidad. */
  usarCantidadesDePlano(quien: Usuario, id: string): Promise<VistaObra> {
    return this.#cambiar(quien, id, (o) => {
      const cruces = planosDe(o)?.cruces.filter((c) => c.estado === 'falta') ?? [];
      if (!cruces.length) throw new ErrorNegocio('invalido', 'No hay cantidades del plano por completar.');
      const ahora = new Date().toISOString();
      return {
        ...o,
        ficha: cruces.reduce((f, c) => confirmar(f, c.partida, 'cantidad', { valor: c.cantidad, unidad: c.unidad }, ahora), o.ficha),
      };
    }).then(vista);
  }

  /** La persona aprueba lo calculado: los materiales de la especificación pasan a la lista. */
  async pasarEspecificacionALista(quien: Usuario, id: string): Promise<VistaObra> {
    const obra = await this.#obtener(quien, id);
    exigirLibre(obra);
    const lineas = lineasDeFicha(materialesDeFicha(obra.ficha, cubicadas(obra)));
    if (!lineas.length) throw new ErrorNegocio('invalido', 'Completa primero la cantidad de alguna partida con materiales.');
    const vigentes = new Set(lineas.map((l) => l.clave));
    return this.#cambiarLista(quien, id, (lista) => {
      // Lo que la especificación ya no pide sale; el resto de la lista no se toca.
      const otras = lista.filter((l) => !l.clave.startsWith('esp-') || vigentes.has(l.clave));
      const porClave = new Map([...otras, ...lineas].map((l) => [l.clave, l]));
      if (porClave.size > MAX_MATERIALES) throw new ErrorNegocio('invalido', `Máximo ${MAX_MATERIALES} materiales.`);
      return [...porClave.values()];
    });
  }

  /**
   * Lee el itemizado con código (sin IA) y pasa sus cantidades a las partidas con el mismo código.
   * Si la ficha no tiene partidas, las crea. Lo que la persona ya confirmó no se toca.
   */
  async subirItemizado(quien: Usuario, id: string, archivo: string, hojas: HojaItemizado[]): Promise<VistaObra> {
    const items = leerItemizado(hojas);
    if (!items.length) {
      throw new ErrorNegocio(
        'invalido',
        /\.pdf$/i.test(archivo)
          ? 'No encontré el itemizado en el PDF: necesito una tabla con columnas de ítem (código), unidad y cantidad. Si es una imagen escaneada, pide el Excel.'
          : 'No encontré el itemizado en el Excel: necesito una hoja con columnas de ítem (código), unidad y cantidad.',
      );
    }
    return vista(
      await this.#cambiar(quien, id, (o) => {
        const r = aplicarItemizado(o.ficha, items, archivo.slice(0, 120), new Date().toISOString(), capitulosDe(hojas));
        return { ...o, ficha: r.ficha, itemizado: r.itemizado };
      }),
    );
  }

  /**
   * Guarda la licitación en la obra con un solo cambio: la comuna del organismo (si el pedido no
   * tiene una) y, si se pide, cada ítem como partida. Mientras se lee la especificación, las
   * partidas salen de ella y aquí solo se guarda la licitación.
   */
  async vincularLicitacion(quien: Usuario, id: string, l: VistaLicitacion, conPartidas: boolean): Promise<VistaObra> {
    const cerrada = licitacionCerrada(l);
    if (cerrada) throw new ErrorNegocio('invalido', cerrada);
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) => {
          const comuna = l.comuna ? comunaEn(l.comuna) : '';
          const pedido = !o.pedido.comuna && comuna ? { ...o.pedido, comuna } : o.pedido;
          const conItems = conPartidas && o.estado !== 'leyendo' && !o.ficha.partidas.length ? partidasDeLicitacion(o.ficha, l).ficha : o.ficha;
          // Mientras se lee la especificación, los datos de la obra salen de ella.
          const ficha = o.estado === 'leyendo' ? conItems : datosDeLicitacion(conItems, l).ficha;
          return { ...o, licitacion: l, pedido, ficha };
        }),
      ),
    );
  }

  /** Completa con la licitación los datos de la obra que faltan (comuna, alcance, lugar, documentos). */
  licitacionADatos(quien: Usuario, id: string): Promise<VistaObra> {
    return this.#cambiar(quien, id, (o) => {
      if (!o.licitacion) throw new ErrorNegocio('invalido', 'Esta obra no viene de una licitación.');
      const r = datosDeLicitacion(o.ficha, o.licitacion);
      if (!r.llenados.length) throw new ErrorNegocio('invalido', 'Los datos que trae la licitación ya están en la obra.');
      const comuna = 'valor' in r.ficha.obra.comuna ? comunaEn(String(r.ficha.obra.comuna.valor)) : '';
      const pedido = !o.pedido.comuna && comuna ? { ...o.pedido, comuna } : o.pedido;
      return { ...o, ficha: r.ficha, pedido };
    }).then(vista);
  }

  /** Los ítems de la licitación como partidas, sin repetir códigos. */
  licitacionAPartidas(quien: Usuario, id: string): Promise<VistaObra> {
    return this.#cambiar(quien, id, (o) => {
      if (!o.licitacion) throw new ErrorNegocio('invalido', 'Esta obra no viene de una licitación.');
      if (pideObraCompleta(o.licitacion)) throw new ErrorNegocio('invalido', PIDE_OBRA);
      const r = partidasDeLicitacion(o.ficha, o.licitacion);
      if (!r.sumadas) throw new ErrorNegocio('invalido', 'Los ítems de la licitación ya están como partidas.');
      return { ...o, ficha: r.ficha };
    }).then(vista);
  }

  /** Los ítems con cantidad pasan a la lista de materiales, para cotizarlos. */
  async licitacionALista(quien: Usuario, id: string): Promise<VistaObra> {
    const obra = await this.#obtener(quien, id);
    if (!obra.licitacion) throw new ErrorNegocio('invalido', 'Esta obra no viene de una licitación.');
    if (pideObraCompleta(obra.licitacion)) throw new ErrorNegocio('invalido', PIDE_OBRA);
    const lineas = lineasDeLicitacion(obra.licitacion);
    if (!lineas.length) throw new ErrorNegocio('invalido', 'Los ítems de la licitación no traen cantidades.');
    return this.guardarEnLista(quien, id, lineas);
  }

  /**
   * Para las líneas de la lista sin producto del catálogo (pedidas a mano, por carga, por la
   * licitación o la especificación), un producto real con foto que se les parezca. Solo propone.
   */
  async parecidosDeLista(quien: Usuario, id: string): Promise<SugerenciaParecido[]> {
    const obra = await this.#obtener(quien, id);
    const sueltas = obra.lista.filter((l) => !/^p\d+$/.test(l.clave)).slice(0, MAX_PARECIDOS);
    if (!sueltas.length || !this.#catalogo.sugerir) return [];
    const halladas = await this.#catalogo.sugerir(sueltas.map((l) => l.nombre));
    const enLista = new Set(obra.lista.map((l) => l.clave));
    return sueltas.flatMap((l, i) => {
      const s = halladas[i];
      return s && !enLista.has(`p${s.producto.id}`) ? [{ clave: l.clave, pedido: l.nombre, ...s }] : [];
    });
  }

  /** La persona eligió el producto parecido: reemplaza la línea y conserva su cantidad y nota. */
  async usarParecido(quien: Usuario, id: string, { clave, producto }: UsarParecido): Promise<VistaObra> {
    const [real] = (await this.#catalogo.porIds?.([producto])) ?? [];
    // Solo productos que existen en el catálogo y tienen foto.
    if (!real) throw new ErrorNegocio('no_existe', 'Ese producto ya no está en el catálogo.');
    return this.#cambiarLista(quien, id, (lista) => {
      const linea = lista.find((l) => l.clave === clave);
      if (!linea) throw new ErrorNegocio('no_existe', 'Ese material ya no está en tu lista.');
      const nueva = lineaDeProducto(real, linea.cantidad);
      const nota = [linea.nota, `Pedido: ${linea.nombre}`].filter(Boolean).join(' · ').slice(0, 1000);
      const ya = lista.find((l) => l.clave === nueva.clave);
      return lista.flatMap((l) =>
        l.clave === clave
          ? ya ? [] : [{ ...nueva, nota }]
          : l.clave === nueva.clave ? [{ ...l, cantidad: l.cantidad + linea.cantidad }] : [l],
      );
    });
  }

  quitarDeLista(quien: Usuario, id: string, clave: string): Promise<VistaObra> {
    return this.#cambiarLista(quien, id, (lista) => lista.filter((l) => l.clave !== clave));
  }

  /** Lo que la persona no necesita no se le vuelve a recomendar. Queda en la conversación y se puede devolver. */
  async descartar(quien: Usuario, id: string, d: Descarte): Promise<VistaObra> {
    const texto = d.descartar ? `No voy a considerar: ${d.nombre}.` : `Vuelvo a considerar: ${d.nombre}.`;
    const turno: TurnoGuardado = { rol: 'persona', aviso: true, hito: 'descarte', texto, panel: 'materiales', descarte: d };
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) =>
          descartadosDe(o).some((x) => mismoMaterial(x, d.nombre)) === d.descartar ? o : { ...o, turnos: [...o.turnos, turno] },
        ),
      ),
    );
  }

  /** La lista no depende del documento: se puede cambiar mientras la IA lo lee. */
  async #cambiarLista(quien: Usuario, id: string, cambio: (l: LineaLista[]) => LineaLista[]): Promise<VistaObra> {
    return vista(
      existente(
        await this.#repo.actualizar(quien.empresa.id, id, (o) => {
          const lista = cambio(o.lista);
          return conHito({ ...o, lista }, 'lista', textoLista(lista), 'materiales');
        }),
      ),
    );
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async responder(quien: Usuario, id: string, propuestaId: string, d: Decision): Promise<VistaObra> {
    return vista(
      await this.#cambiar(quien, id, (o) => {
        const p = o.propuestas.find((x) => x.id === propuestaId);
        if (!p) throw new ErrorNegocio('no_existe', 'La propuesta no existe.');
        if (p.estado !== 'pendiente') throw new ErrorNegocio('ocupado', 'Esta propuesta ya fue respondida.');
        const estado = ESTADO_DE[d.decision];
        const comentario = d.decision === 'pedir_cambios' ? d.comentario : null;
        const texto = {
          aceptada: 'Propuesta aceptada.',
          rechazada: 'Propuesta rechazada.',
          con_cambios: `Cambios pedidos: ${comentario}`,
        }[estado];
        if (p.borrar) {
          const quitar = new Set(d.decision === 'aceptar' ? p.borrar : []);
          const resultado = {
            aceptada: `Partidas quitadas: ${quitar.size}.`,
            rechazada: 'No se quitaron las partidas.',
            con_cambios: `Cambios pedidos: ${comentario}`,
          }[estado];
          return {
            ...o,
            ficha: { ...o.ficha, partidas: o.ficha.partidas.filter((x) => !quitar.has(x.codigo)) },
            cubicaciones: Object.fromEntries(Object.entries(o.cubicaciones).filter(([c]) => !quitar.has(c))),
            analisis: o.analisis
              ? { ...o.analisis, partidas: o.analisis.partidas.filter((x) => !quitar.has(x.codigo)) }
              : o.analisis,
            propuestas: o.propuestas.map((x) => (x.id === p.id ? { ...x, estado, comentario } : x)),
            turnos: [...o.turnos, { rol: 'persona', texto: resultado, aviso: true }],
          };
        }
        return {
          ...o,
          ficha:
            d.decision === 'aceptar'
              ? confirmar(o.ficha, p.partida, p.campo, { valor: p.valor, unidad: p.unidad }, new Date().toISOString())
              : o.ficha,
          propuestas: o.propuestas.map((x) => (x.id === p.id ? { ...x, estado, comentario } : x)),
          turnos: [...o.turnos, { rol: 'persona', texto, aviso: true }],
        };
      }),
    );
  }

  guardarDato(quien: Usuario, id: string, d: DatoPersona): Promise<VistaObra> {
    return this.#editarFicha(quien, id, (f) =>
      confirmar(f, d.partida, d.campo, { valor: d.valor, unidad: d.unidad || null }, new Date().toISOString()),
    );
  }

  sumarPartida(quien: Usuario, id: string, p: NuevaPartida): Promise<VistaObra> {
    return this.#editarFicha(quien, id, (f) => sumarPartida(f, p.codigo, p.nombre));
  }

  aprobarDiseno(quien: Usuario, id: string, partida: string): Promise<VistaObra> {
    return this.#editarFicha(quien, id, (f) => aprobarDiseno(f, partida));
  }

  async guardarMateriales(quien: Usuario, id: string, { partida, materiales }: MaterialesPartida): Promise<VistaObra> {
    return vista(
      await this.#cambiar(quien, id, (o) => {
        exigirPartida(o, partida);
        return { ...o, cubicaciones: { ...o.cubicaciones, [partida]: { materiales, aprobacion: null } } };
      }),
    );
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async aprobarCubicacion(quien: Usuario, id: string, { partida, huella }: AprobarCubicacion): Promise<VistaObra> {
    return vista(
      await this.#cambiar(quien, id, (o) => {
        const guardada = cubicacionDe(o, partida) ?? cubicacionVacia;
        const actual = verCubicacion(exigirPartida(o, partida), evaluar(o.ficha), guardada);
        if (actual.impedimento) throw new ErrorNegocio('invalido', actual.impedimento);
        if (actual.huella !== huella) {
          throw new ErrorNegocio('ocupado', 'La cubicación cambió mientras la revisabas. Revísala de nuevo.');
        }
        const aprobacion = { por: quien.nombre, fecha: new Date().toISOString(), huella };
        return { ...o, cubicaciones: { ...o.cubicaciones, [partida]: { ...guardada, aprobacion } } };
      }),
    );
  }

  async #editarFicha(quien: Usuario, id: string, cambio: (f: Ficha) => Ficha): Promise<VistaObra> {
    return vista(
      await this.#cambiar(quien, id, (o) => {
        try {
          return { ...o, ficha: cambio(o.ficha) };
        } catch (e) {
          if (e instanceof RangeError) throw new ErrorNegocio('invalido', e.message);
          throw e;
        }
      }),
    );
  }

  async #paginasDe(archivo: Uint8Array): Promise<string[]> {
    const paginas = await this.#leerPdf(archivo).catch(() => {
      throw new ErrorNegocio('invalido', 'No se pudo abrir el PDF.');
    });
    if (!paginas.some((p) => p.trim())) {
      throw new ErrorNegocio('invalido', 'El PDF no tiene texto; puede ser un documento escaneado.');
    }
    // Postgres no acepta el carácter nulo que traen algunos PDF.
    return paginas.map((p) => p.replaceAll('\0', ''));
  }

  /** Nunca lanza: corre sin que nadie la espere y deja el resultado y el progreso en la obra. */
  async #leer(obraInicial: Obra, archivoCrudo?: Uint8Array): Promise<void> {
    const { id, empresaId, nombre } = obraInicial;
    let paginas = obraInicial.paginas;
    let sha256 = obraInicial.documentoSha256 ?? null;
    let paginasEscaneadas: number[] = [];
    let paginasVisuales: number[] = [];

    const guardarProgreso = async (lecturaProgreso: ProgresoLectura) => {
      await this.#repo
        .actualizar(empresaId, id, (o) => (o.estado === 'leyendo' ? { ...o, lecturaProgreso } : o))
        .catch(() => undefined);
    };

    try {
      if (archivoCrudo && this.#extraerPdf) {
        const ext = await this.#extraerPdf(archivoCrudo, {
          alAvanzar: async ({ etapa, procesadas, totales, visuales }) => {
            await guardarProgreso({
              etapa,
              porcentaje: etapa === 'extrayendo' ? 12 : Math.min(28, 12 + Math.round((procesadas / Math.max(1, totales)) * 16)),
              detalle:
                etapa === 'extrayendo'
                  ? `Extrayendo texto de ${totales} páginas…`
                  : `Aplicando OCR / visión en páginas escaneadas o con tablas (${procesadas}/${totales})…`,
              paginasTotales: totales,
              paginasProcesadas: procesadas,
              paginasVisuales: visuales,
              bloquesTotales: 1,
              bloquesProcesados: 0,
            });
          },
        });
        sha256 = ext.sha256;
        paginas = ext.paginas;
        paginasEscaneadas = ext.paginasEscaneadas;
        paginasVisuales = ext.paginasVisuales;

        if (!paginas.some((p) => p.trim())) {
          throw new ErrorIA(
            'El PDF es escaneado y no se pudo extraer texto en este entorno. Verifica OCR (Tesseract) o la clave de IA.',
          );
        }

        await this.#repo.actualizar(empresaId, id, (o) => ({
          ...o,
          paginas,
          documentoSha256: sha256,
        }));
      }

      const { lectura, analisis } = await this.#agente.analizarDocumento(id, paginas, {
        sha256: sha256 ?? 'sin-hash',
        nombreObra: nombre,
        paginasEscaneadas,
        paginasVisuales,
        alAvanzar: guardarProgreso,
      });

      const { ficha, descartes } = armarFicha(paginas, lectura);
      await this.#repo.actualizar(empresaId, id, (o) =>
        conLectura({
          ...o,
          estado: 'lista',
          error: null,
          ...alTerminarDeLeer(o, ficha),
          descartes,
          lecturaProgreso: null,
          analisis,
        }),
      );

      // Una lectura incompleta no se guarda: al subirlo de nuevo se vuelve a intentar.
      if (sha256 && sha256 !== 'sin-hash' && !analisis.sinLeer?.length) {
        await this.#repo.guardarCacheEett?.(claveCache(sha256), { paginas, ficha, descartes, analisis }).catch(() => undefined);
      }
    } catch (e) {
      if (!(e instanceof ErrorIA)) console.error('Falló la lectura de la obra', id, e);
      const error = e instanceof ErrorIA ? e.message : 'No se pudo leer el documento. Intenta de nuevo.';
      await this.#repo
        .actualizar(empresaId, id, (o) => ({ ...o, estado: 'error', error, lecturaProgreso: null }))
        .catch((e2) => console.error('No se pudo guardar el error de la obra', id, e2));
    }
  }

  async #obtener(quien: Usuario, id: string): Promise<Obra> {
    return existente(await this.#repo.buscar(quien.empresa.id, id));
  }

  async #cambiar(quien: Usuario, id: string, cambio: (o: Obra) => Obra): Promise<Obra> {
    return existente(
      await this.#repo.actualizar(quien.empresa.id, id, (o) => {
        exigirLibre(o);
        return cambio(o);
      }),
    );
  }
}

/** Un mensaje del agente escrito por reglas fijas, con el mismo formato que los de la IA. */
function dichoPorCodigo(mensaje: string, panel: Panel | null): TurnoGuardado {
  const r: RespuestaIA = {
    tipo: 'respuesta',
    mensaje,
    citas: [],
    propuesta: null,
    materiales: [],
    agregar: false,
    elegidas: [],
    cambios: [],
    noConsiderar: [],
    pedido: null,
    nombre: null,
    panel,
    borrar: null,
  };
  return { rol: 'agente', texto: JSON.stringify(r) };
}

/** Suma a la lista la opción que la persona eligió por su lugar, y lo cuenta. */
function conElegida(o: Obra, pregunta: TurnoGuardado, lugar: number, linea: LineaLista): Obra {
  const ya = o.lista.find((l) => l.clave === linea.clave);
  const cabe = o.lista.length < MAX_MATERIALES;
  const texto = ya
    ? `La opción ${lugar + 1}, ${linea.nombre}, ya está en tu lista. ¿Cuántas necesitas en total?`
    : cabe
      ? `Listo, sumé la opción ${lugar + 1}: ${linea.nombre}. Si necesitas otra cantidad, dímela.`
      : `Tu lista ya tiene ${MAX_MATERIALES} materiales, que es el máximo. Quita alguno para sumar este.`;
  const nueva = !ya && cabe;
  return {
    ...o,
    lista: nueva ? [...o.lista, linea] : o.lista,
    turnos: [...o.turnos, pregunta, { ...dichoPorCodigo(texto, 'materiales'), agregados: nueva ? [linea.nombre] : [] }],
  };
}

/** «Empieza» no pasa por la IA: envía lo que la persona está viendo, o se lo muestra primero. null = no pidió eso. */
function respuestaAEmpezar(
  quien: Usuario,
  o: Obra,
  mensaje: string,
  viendo: boolean,
  yaSePidio: boolean,
): TurnoGuardado | null {
  const sePregunto = o.turnos.findLast((t) => t.rol === 'agente')?.accion === 'recomendar';
  if (!pideEmpezar(mensaje, sePregunto)) return null;
  // Sin materiales, o con el pedido ya en marcha, la IA explica en qué va.
  const hay = o.lista.length > 0 || Object.values(o.cubicaciones).some((c) => c.aprobacion);
  if (!hay || (yaSePidio && !viendo)) return null;
  const faltan = [...faltaEnPedido(pedidoDe(o)), empresaCompleta(quien.empresa) ? '' : 'los datos de tu empresa'].filter(Boolean);
  if (faltan.length) {
    const lista = new Intl.ListFormat('es').format(faltan);
    return dichoPorCodigo(`Para empezar me falta ${lista}. Dímelo aquí o complétalo en la pantalla.`, 'pedido');
  }
  return viendo
    ? { ...dichoPorCodigo('Empiezo ahora con los proveedores marcados. En la pantalla ves cómo sale cada solicitud.', 'pedido'), accion: 'empezar' }
    : {
        ...dichoPorCodigo(
          `Esto es lo que voy a pedir y a quién.${cantidadesRaras(o.lista)} Revísalo en la pantalla: si está bien, ¿empiezo?`,
          'pedido',
        ),
        accion: 'recomendar',
      };
}

/** Las cantidades que conviene mirar antes de enviar. */
function cantidadesRaras(lista: LineaLista[]): string {
  const raras = lista.flatMap((l) => {
    const motivo = cantidadRara(l);
    return motivo ? [`${l.nombre}: ${motivo}`] : [];
  });
  const resto = raras.length > 2 ? ` Hay ${raras.length - 2} más por revisar.` : '';
  return raras.length ? ` Ojo con las cantidades. ${raras.slice(0, 2).join(' ')}${resto}` : '';
}

const contar = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-CL')} ${n === 1 ? uno : varios}`;

/** Hitos que describen cómo quedó algo: varios cambios seguidos son uno solo. */
const RESUMEN: ReadonlySet<Hito> = new Set(['lista', 'pedido', 'cubicacion']);

/** null = no hay nada que contar. Si el último ya decía lo mismo, no se repite. */
function conHito(o: Obra, hito: Hito, texto: string | null, panel: Panel): Obra {
  if (!texto || (RESUMEN.has(hito) && o.turnos.findLast((t) => t.hito === hito)?.texto === texto)) return o;
  const turno: TurnoGuardado = { rol: 'persona', aviso: true, hito, texto, panel };
  const seguido = RESUMEN.has(hito) && o.turnos.at(-1)?.hito === hito;
  return { ...o, turnos: [...(seguido ? o.turnos.slice(0, -1) : o.turnos), turno] };
}

const conLectura = (o: Obra): Obra =>
  conHito(o, 'documento', `Leí tu especificación: ${contar(o.ficha.partidas.length, 'partida', 'partidas')}.`, 'especificacion');

const PIDE_OBRA =
  'La licitación pide la obra completa en un solo ítem. Sube la especificación técnica, el itemizado y los planos para saber qué materiales lleva.';

const NOMBRADOS = 3;
function textoLista(lista: LineaLista[]): string {
  if (!lista.length) return 'Vaciaste tu lista.';
  const nombres = lista.slice(0, NOMBRADOS).map((l) => l.nombre).join(', ');
  const resto = lista.length - NOMBRADOS;
  return `Tu lista tiene ${contar(lista.length, 'material', 'materiales')}: ${nombres}${resto > 0 ? ` y ${resto} más` : ''}.`;
}

/** Sin ubicación ni pago todavía no hay nada que resumir. */
function textoPedido(p: Pedido): string | null {
  const partes = [
    p.comuna ? `${p.despacho ? 'despacho en' : 'retiro en tienda cerca de'} ${p.comuna}` : '',
    p.fecha ? `para el ${p.fecha.split('-').reverse().join('-')}` : p.comuna && p.pago ? 'lo antes posible' : '',
    p.pago ? (p.pago === 'credito' ? 'a crédito' : 'al contado') : '',
  ].filter(Boolean);
  return partes.length ? `Tu pedido: ${partes.join(', ')}.` : null;
}

function existente(obra: Obra | null): Obra {
  if (!obra) throw new ErrorNegocio('no_existe', 'La obra no existe.');
  return obra;
}

function exigirLibre(obra: Obra): void {
  if (obra.estado === 'leyendo') throw new ErrorNegocio('ocupado', 'Todavía se está leyendo el documento.');
}

function exigirPartida(obra: Obra, codigo: string): Partida {
  const partida = obra.ficha.partidas.find((p) => p.codigo === codigo);
  if (!partida) throw new ErrorNegocio('no_existe', `No existe la partida ${codigo}.`);
  return partida;
}

/** El código lo escribe una persona: no debe confundirse con algo propio del objeto. */
const cubicacionDe = (o: Obra, codigo: string): CubicacionGuardada | undefined =>
  Object.hasOwn(o.cubicaciones, codigo) ? o.cubicaciones[codigo] : undefined;

/**
 * Primera opción del catálogo de cada material. Lo que no está tal cual no se agrega solo:
 * la persona ve el parecido (si hay) y decide, o sabe que por ahora no fue posible.
 */
function lineasPedidas(recomendados: Recomendado[], lista: LineaLista[]): LineaLista[] {
  const nuevas: LineaLista[] = [];
  for (const r of recomendados) {
    if (!r.opciones[0]) continue;
    const linea: LineaLista = lineaDeProducto(r.opciones[0], r.cantidad ?? 1);
    const repetida = [...lista, ...nuevas].some((l) => l.clave === linea.clave || l.nombre === linea.nombre);
    if (!repetida) nuevas.push(linea);
  }
  return nuevas;
}

/** Se arma desde la conversación: lo último que dijo la persona sobre cada material es lo que vale. */
function descartadosDe({ turnos }: Pick<Obra, 'turnos'>): string[] {
  let fuera: string[] = [];
  const devolver = (nombre: string) => (fuera = fuera.filter((x) => !mismoMaterial(x, nombre)));
  const sacar = (nombre: string) => {
    devolver(nombre);
    fuera.push(nombre);
  };
  for (const t of turnos) {
    if (t.descarte) (t.descarte.descartar ? sacar : devolver)(t.descarte.nombre);
    if (t.rol !== 'agente') continue;
    const r = JSON.parse(t.texto) as Partial<RespuestaIA>;
    if (r.agregar) r.materiales?.forEach((m) => devolver(m.nombre));
    r.noConsiderar?.forEach(sacar);
  }
  return fuera;
}

/** Propuesta de quitar partidas, con los códigos que existen en la ficha. null si no hay qué quitar. */
function propuestaDeBorrar({ borrar }: RespuestaIA, ficha: Ficha): Propuesta | null {
  if (!borrar) return null;
  const pedidas = new Set(borrar.partidas.map((c) => c.trim()));
  const codigos = ficha.partidas.map((p) => p.codigo).filter((c) => borrar.todas || pedidas.has(c));
  if (!codigos.length) return null;
  const todas = codigos.length === ficha.partidas.length;
  return {
    id: randomUUID(),
    partida: null,
    campo: 'borrar_partidas',
    valor: todas ? `Todas las partidas (${codigos.length})` : codigos.join(', '),
    unidad: null,
    motivo: 'Lo pediste en la conversación.',
    efecto: `Se quita${codigos.length === 1 ? ' 1 partida' : `n ${codigos.length} partidas`} de la ficha, con sus datos y cubicaciones. Los materiales que ya están en la lista no se tocan.`,
    estado: 'pendiente',
    comentario: null,
    borrar: codigos,
  };
}

/** Lo que el agente anotó del pedido, sin los datos que la persona no dijo. */
function anotadoEn({ pedido }: RespuestaIA): CambioPedido | null {
  const dichos = Object.entries(pedido ?? {}).filter(([, v]) => v !== null);
  if (!dichos.length) return null;
  const { comuna, ...resto } = Object.fromEntries(dichos) as CambioPedido;
  return comuna ? { ...resto, comuna: comunaEn(comuna) } : resto;
}

/** Sin comuna escrita, sirve la de la especificación. */
function pedidoDe(o: Obra): Pedido {
  const p = { ...PEDIDO_VACIO, ...o.pedido };
  const leida = o.ficha.obra.comuna;
  return { ...p, comuna: p.comuna ?? (('valor' in leida && comunaEn(String(leida.valor))) || null) };
}

const planosDe = (o: Obra) =>
  vistaPlanos(
    o.planos,
    o.lista,
    o.ficha,
    o.analisis,
    o.itemizado,
    () => new Map(segmentarDocumento(o.paginas).partidas.map((p) => [p.codigo, p.texto])),
    () => o.paginas.join('\n'),
  );

/** Para el agente: cuánto se midió y con qué partida de la especificación coincide. */
function planosBreve(o: Obra): object | null {
  const v = planosDe(o);
  return (
    v && {
      ...(v.recintos ? { recintos: v.recintos } : {}),
      medidas: v.partidas.map(({ codigo, nombre, cantidad, unidad }) => ({ codigo, nombre, cantidad, unidad })),
      coinciden: v.cruces.map(({ partida, plano, enFicha, estado }) => ({ partida, plano, enFicha, estado })),
      materialesEnLista: v.enLista,
    }
  );
}

const conNombre = (o: Obra, nombre: string): Obra => ({
  ...o,
  nombre,
  ficha: confirmar(o.ficha, null, 'obra', { valor: nombre, unidad: null }, new Date().toISOString()),
});

function aMensaje(t: TurnoGuardado): Mensaje {
  if (t.rol === 'persona') {
    const rol = t.aviso ? 'aviso' : 'persona';
    return { rol, texto: t.texto, citas: [], propuestaId: null, recomendados: [], agregados: [], cambios: [], sinCambiar: [], anotado: null, panel: t.panel ?? null, hito: t.hito ?? null, accion: null, avisado: null, pasos: [] };
  }
  // El turno del agente se guarda como lo respondió, para que la IA vea su propio formato.
  const r = JSON.parse(t.texto) as RespuestaIA;
  return {
    rol: 'agente',
    texto: r.mensaje,
    citas: r.citas,
    propuestaId: t.propuestaId ?? null,
    recomendados: t.recomendados ?? [],
    agregados: t.agregados ?? [],
    cambios: t.cambios ?? [],
    sinCambiar: t.sinCambiar ?? [],
    anotado: anotadoEn(r),
    // Los turnos antiguos no lo traen.
    panel: r.panel ?? null,
    hito: null,
    accion: t.accion ?? null,
    avisado: t.avisado ?? null,
    pasos: t.pasos ?? [],
  };
}

/** Partidas que la persona cubicó a mano: sus materiales ya van por ese lado. */
const cubicadas = (o: Obra) =>
  new Set(o.ficha.partidas.filter((p) => cubicacionDe(o, p.codigo)?.materiales.length).map((p) => p.codigo));

/** Lo leído de la especificación, junto con lo que ya dieron el itemizado y la licitación. */
function alTerminarDeLeer(o: Obra, leida: Ficha): Pick<Obra, 'ficha' | 'itemizado'> {
  const it = o.itemizado ? reaplicarItemizado(o.ficha, o.itemizado) : null;
  const unida = conservarConfirmados(it?.previa ?? o.ficha, leida);
  const r = it?.en(unida);
  const ficha = r?.ficha ?? unida;
  return { ficha: o.licitacion ? datosDeLicitacion(ficha, o.licitacion).ficha : ficha, itemizado: r?.itemizado ?? o.itemizado ?? null };
}

const vista = (o: Obra): VistaObra => {
  const avance = evaluar(o.ficha);
  return {
    id: o.id,
    nombre: o.nombre,
    estado: o.estado,
    error: o.error,
    creada: o.creada,
    paginas: o.paginas.length,
    ficha: o.ficha,
    avance,
    cubicaciones: o.ficha.partidas.map((p) => verCubicacion(p, avance, cubicacionDe(o, p.codigo))),
    propuestas: o.propuestas,
    mensajes: o.turnos.map(aMensaje),
    descartes: o.descartes,
    lista: o.lista,
    descartados: descartadosDe(o),
    pedido: pedidoDe(o),
    lecturaProgreso: o.lecturaProgreso ?? null,
    analisis: o.analisis ?? null,
    planos: planosDe(o),
    itemizado: o.itemizado ?? null,
    especificados: vistaMateriales(o.ficha, cubicadas(o), o.lista),
    licitacion: o.licitacion ?? null,
  };
};
