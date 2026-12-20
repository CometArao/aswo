import { randomInt, randomUUID } from 'node:crypto';
import {
  COMUNAS,
  comunaEn,
  empresaCompleta,
  faltaParaRecibir,
  MAX_INTENTOS_RETIRO,
  MAX_MATERIALES,
  mismoEnvio,
  numeroOrden,
  ultimoEnvio,
  type ArmarEnvio,
  type LineaLista,
  type Comparacion,
  type Compra,
  type Cotizacion,
  type Destinatario,
  type Empresa,
  type ElegirOferta,
  type Envio,
  type EstadoOrden,
  type FerreteriaNueva,
  type ItemCotizado,
  type Oferta,
  type Pago,
  type PedirCotizacion,
  type PropuestaEnvio,
  type PrecioLista,
  type Proveedor,
  type Recepcion,
  type Respaldo,
  type Retiro,
  type RetiroTienda,
  type RecomendacionEnvio,
  type RecomendarEnvio,
  type Usuario,
  type VistaCotizaciones,
  type VistaObra,
  type Hito,
  type Panel,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { hoyEnChile } from '../../../shared/hoy.ts';
import type { Herramientas } from '../../agente/domain/herramientas.ts';
import type { Obras } from '../../especificacion/application/obras.ts';
import { confirmaCancelar, pideCancelar } from '../../especificacion/domain/cancelar.ts';
import { elegirNuevos, elegirRegistrados, RADIO_KM, repartirEnvio, resumirEnvio, sucursalCercana } from '../domain/armar-envio.ts';
import { buscarAfuera } from '../domain/afuera.ts';
import { FERRETERIAS_DEMO_SANTIAGO } from '../domain/ubicaciones-santiago.ts';
import { impedimentoCompra } from '../domain/comprable.ts';
import { cotizables } from '../domain/cotizables.ts';
import type { Punto } from '../domain/distancia.ts';
import { alertaCuenta, type Cuenta } from '../domain/cuenta.ts';
import { evaluar, segundaOferta } from '../domain/recomendar.ts';

export type Solicitud = Omit<Envio, 'id' | 'nuevos'> & Pick<Cotizacion, 'items'> & { obra: string };

export interface Enviada {
  id: string;
  /** Página de respuesta por proveedor. ASWO solo la entrega para los propios. */
  enlaces: Map<string, string | null>;
}

/** Lo que va impreso en la orden de compra. */
export interface Orden {
  compra: Compra;
  comprador: Empresa;
  pago: Cotizacion['pago'];
  cotizacion: string;
  direccion: string | null;
  fecha: string | null;
}

export interface Archivo {
  datos: Uint8Array;
  nombre: string;
  tipo: string;
}

/** ASWO no confirmó si recibió lo enviado. Repetir una solicitud podría enviarla dos veces; una orden, no. */
export class EnvioIncierto extends Error {}

/** Ferretería del reparto automático de ASWO, con las coordenadas de sus sucursales. */
export type ProveedorAutomatico = Proveedor & { sucursales: Array<{ lat: number; lon: number; direccion: string | null }> };

/** Puerto hacia el backend de ASWO. */
export interface Aswo {
  proveedores(): Promise<Proveedor[]>;
  /** Las que publican su lista de precios y reciben solicitudes. Opcional: un ASWO antiguo no las tiene. */
  automaticas?(): Promise<ProveedorAutomatico[]>;
  /** Precio según la lista de cada ferretería automática, por id. Solo lectura. */
  precioLista?(items: Array<{ nombre: string; cantidad: number; unidad: string }>): Promise<Map<string, PrecioLista>>;
  /** La clave no permite escribirle a proveedores reales. */
  soloPractica(): Promise<boolean>;
  registrar(p: { nombre: string; correo: string; telefono: string | null }): Promise<string>;
  pedir(solicitud: Solicitud): Promise<Enviada>;
  comparar(aswoId: string): Promise<Omit<Comparacion, 'recomendacion'>>;
  /** Acepta la oferta con su orden. Repetir la misma no la envía dos veces. */
  ordenar(aswoId: string, orden: { oferta: string; numero: string; total: number; pdf: Uint8Array }): Promise<void>;
  estadoOrden(aswoId: string): Promise<EstadoOrden>;
  /** Le avisa al proveedor de un pago ya hecho. false = este ASWO no recibe comprobantes. */
  informarPago(aswoId: string, monto: number, comprobante: Archivo | null): Promise<boolean>;
  /** false = este ASWO no recibe la confirmación. */
  informarRecepcion(aswoId: string, nota: string | null): Promise<boolean>;
  /** La solicitud a la que pertenece el enlace de una ferretería, si ya tiene pedido. null = no existe. */
  solicitudDe(token: string): Promise<string | null>;
  /** Sin una orden vigente no hace nada. */
  anularOrden(aswoId: string): Promise<void>;
  /** Cierra la solicitud para todos los proveedores y les avisa. Repetirlo no hace nada. */
  cancelar(aswoId: string): Promise<void>;
}

export type EstadoCobro = 'pagado' | 'pendiente' | 'fallido';

/** Puerto hacia la página de pago. La persona paga allá: aquí solo se abre y se confirma. */
export interface Pasarela {
  crear(c: { monto: number; compra: string; vuelta: string }): Promise<{ id: string; url: string }>;
  estado(id: string): Promise<EstadoCobro>;
}

/** Cobro abierto en la pasarela. */
export type Cobro = Pick<Pago, 'tipo' | 'monto' | 'por'> & { id: string; url: string };

/** Lo que recibe el proveedor por un pago en línea, que no trae un comprobante del banco. */
export type Comprobante = Cobro & { compra: Compra; fecha: string };

export interface PagoEnLinea {
  /** undefined = no está configurado. */
  pasarela: Pasarela | undefined;
  comprobante: (c: Comprobante) => Promise<Uint8Array>;
}

/** Ferreterías encontradas en fuentes públicas. */
export interface Directorio {
  cerca(punto: Punto, radioKm: number): Promise<FerreteriaNueva[]>;
  buscar(ids: string[]): Promise<FerreteriaNueva[]>;
}

export interface CotizacionGuardada extends Cotizacion {
  empresaId: string;
  /** null = cotización directa, sin obra. */
  obraId: string | null;
  aswoId: string | null;
  /** Cobro en línea sin confirmar. */
  cobro?: Cobro | null;
}

/** Cotización en curso, con las claves de lo que ya se avisó. null = anterior a los avisos. */
export type CotizacionVigilada = CotizacionGuardada & { avisos: string[] | null };

export interface RepositorioCotizaciones {
  /** false = ya existía. */
  crear(c: CotizacionGuardada): Promise<boolean>;
  terminar(id: string, fin: { aswoId: string; proveedores: Destinatario[] } | { error: string }): Promise<void>;
  listar(empresaId: string, obraId: string | null): Promise<CotizacionGuardada[]>;
  buscar(empresaId: string, id: string): Promise<CotizacionGuardada | null>;
  /** false = ya había una compra vigente. */
  comprar(cotizacion: string, compra: Compra): Promise<boolean>;
  /** Solo si esa compra sigue vigente. */
  marcarEnviada(compra: string, fecha: string): Promise<void>;
  anularCompra(compra: string, quien: string): Promise<void>;
  /** Anula también la compra vigente, si hay. */
  cancelar(id: string, quien: string): Promise<void>;
  /** false = ese pago ya estaba. */
  pagar(compra: string, pago: Pago): Promise<boolean>;
  pagoAvisado(compra: string, tipo: Pago['tipo']): Promise<void>;
  /** false = ya había un cobro abierto. */
  abrirCobro(compra: string, cobro: Cobro): Promise<boolean>;
  cerrarCobro(compra: string, id: string): Promise<void>;
  recibir(compra: string, r: Recepcion): Promise<void>;
  /** La compra vigente de esa oferta, de cualquier empresa. */
  porOferta(oferta: string): Promise<CotizacionGuardada | null>;
  guardarRetiro(compra: string, r: Retiro): Promise<void>;
  /** Cuenta un intento y entrega el código. null = no quedan intentos o ya se retiró. */
  intentarRetiro(compra: string): Promise<string | null>;
  /** Cuentas ya vistas: la primera de esta compra y la de la última compra a ese proveedor. */
  cuentas(empresaId: string, proveedor: string, compra: string): Promise<Cuenta[]>;
  /** Solo guarda la primera. */
  guardarCuenta(compra: string, cuenta: Cuenta): Promise<void>;
  /** Cierra los envíos que quedaron a medias al apagar el servidor. */
  cortarEnvios(motivo: string): Promise<void>;
  /** Las que esperan respuesta o entrega, de todas las empresas, de la más nueva a la más antigua. */
  abiertas(): Promise<CotizacionVigilada[]>;
  /** false = otro servidor ya los anotó. */
  anotarAvisos(id: string, claves: string[]): Promise<boolean>;
  olvidarAvisos(id: string, claves: string[]): Promise<void>;
}

/** Todo Chile cabe en este radio. */
const TODO_CHILE_KM = 4_500;
/** Lo que se sabe de una comuna cambia poco: no se le pregunta a ASWO en cada mensaje. */
const MEMORIA_COBERTURA_MS = 10 * 60_000;

export const INCIERTO = 'No sabemos si ASWO recibió la solicitud. Revísalo en ASWO antes de enviar otra.';

export class Cotizaciones {
  readonly #repo: RepositorioCotizaciones;
  readonly #aswo: Aswo;
  readonly #obras: Pick<Obras, 'ver' | 'anotar' | 'porCancelar' | 'contestar'>;
  readonly #directorio: Directorio;
  readonly #imprimir: (o: Orden) => Promise<Uint8Array>;
  readonly #enLinea: PagoEnLinea | undefined;

  constructor(
    repo: RepositorioCotizaciones,
    aswo: Aswo,
    obras: Pick<Obras, 'ver' | 'anotar' | 'porCancelar' | 'contestar'>,
    directorio: Directorio,
    imprimir: (o: Orden) => Promise<Uint8Array>,
    enLinea?: PagoEnLinea,
  ) {
    this.#enLinea = enLinea;
    this.#imprimir = imprimir;
    this.#repo = repo;
    this.#aswo = aswo;
    this.#obras = obras;
    this.#directorio = directorio;
  }

  /** El agente arma el envío con reglas fijas, sin gastar IA. No envía nada. */
  async armar(
    { comuna, despacho, lat: gpsLat, lon: gpsLon, tipo, obra: obraId, pago }: ArmarEnvio,
    quien?: Usuario,
  ): Promise<PropuestaEnvio> {
    const [, region, baseLat, baseLon] = COMUNAS.find(([n]) => n === comuna)!;
    const gps = gpsLat !== undefined && gpsLon !== undefined;
    const lat = gps ? gpsLat : baseLat;
    const lon = gps ? gpsLon : baseLon;
    const [proveedores, automaticas, soloPractica, cercanasDb, obra] = await Promise.all([
      this.#aswo.proveedores(),
      this.#automaticas(),
      this.#aswo.soloPractica(),
      this.#directorio.cerca({ lat, lon }, RADIO_KM),
      obraId && quien ? this.#obras.ver(quien, obraId) : null,
    ]);
    const materiales = obra?.lista ?? [];
    const precios = await this.#precios(automaticas, materiales);
    // Con la lista de referencia del catálogo se sabe si el pedido alcanza el mínimo de cada uno.
    const estimado = materiales.reduce((s, m) => s + (m.referencia ?? 0) * m.cantidad, 0) || null;
    const desde = { lat, lon };
    const conPrecio = automaticas.map((a) => ({ ...sucursalCercana(a, desde), precioLista: precios.get(a.id) ?? null }));
    const esMetropolitana = region.toLowerCase().includes('metropolitana');
    const cercanas = cercanasDb.length || !esMetropolitana ? cercanasDb : FERRETERIAS_DEMO_SANTIAGO;
    const todos = [...proveedores, ...conPrecio];
    const registrados = elegirRegistrados(todos, {
      comuna,
      region,
      despacho,
      desde,
      tipo,
      pago: pago ?? obra?.pedido.pago ?? undefined,
      estimado,
    });
    const nuevos = elegirNuevos(cercanas, desde, todos, !soloPractica, { despacho, tipo });
    return {
      origen: {
        nombre: gps ? `Tu ubicación (${comuna})` : comuna,
        comuna,
        region,
        lat,
        lon,
        gps,
      },
      registrados,
      nuevos,
      soloPractica,
      resumen: resumirEnvio(registrados, soloPractica ? [] : nuevos, comuna),
    };
  }

  /** Las dos formas de pedir que recomienda el agente. No envía nada. */
  async recomendar(d: RecomendarEnvio, quien: Usuario): Promise<RecomendacionEnvio> {
    const [rapido, calzada] = await Promise.all([
      this.armar({ ...d, tipo: 'rapido' }, quien),
      this.armar({ ...d, tipo: 'calzada' }, quien),
    ]);
    // Con proveedores de ASWO en la zona no se le escribe a empresas que no lo conocen.
    const hay = [...rapido.registrados, ...calzada.registrados].some((r) => r.elegido);
    // Y si no hay, la persona las elige una por una: son empresas reales que no nos esperan.
    const planes = hay ? repartirEnvio({ ...rapido, nuevos: [] }, { ...calzada, nuevos: [] }, d.pago) : [];
    if (planes.length) return { comuna: d.comuna, planes, afuera: null };
    const directorio = await this.#directorio.cerca(rapido.origen, TODO_CHILE_KM);
    return {
      comuna: d.comuna,
      planes,
      afuera: buscarAfuera(rapido.registrados, directorio, rapido.origen, rapido.soloPractica, d.pago),
    };
  }

  readonly #coberturas = new Map<string, { hasta: number; datos: object | null }>();

  /**
   * Lo que el agente debe saber cuando nadie llega a la comuna que nombró la persona, o a la del pedido.
   * null = alguien llega, todavía no se sabe la comuna o ya se pidió. Si ASWO no responde, se sigue sin esto.
   */
  async cobertura(quien: Usuario, obraId: string, mensaje: string, yaSePidio: boolean): Promise<object | null> {
    if (yaSePidio) return null;
    const { pedido } = await this.#obras.ver(quien, obraId);
    const comuna = comunaEn(mensaje) || pedido.comuna;
    if (!comuna) return null;
    const clave = `${comuna}|${pedido.despacho}`;
    const guardada = this.#coberturas.get(clave);
    if (guardada && guardada.hasta > Date.now()) return guardada.datos;
    try {
      const { afuera } = await this.recomendar({ comuna, despacho: pedido.despacho }, quien);
      const datos = afuera && {
        comuna,
        proveedoresQueLlegan: 0,
        alternativasDeAfuera: afuera.candidatos
          .map(({ nombre, comuna: de, km, registrado }) => ({ nombre: sinDemo(nombre), comuna: de, distanciaKm: km, yaUsaAswo: registrado })),
        ferreteriasDeLaZonaSinCorreo: afuera.sinCorreo.map((c) => c.nombre),
      };
      this.#coberturas.set(clave, { hasta: Date.now() + MEMORIA_COBERTURA_MS, datos });
      return datos;
    } catch (e) {
      console.warn('No se pudo revisar la cobertura', comuna, e instanceof Error ? e.message : e);
      return null;
    }
  }

  /** Si este ASWO todavía no las expone, se sigue sin ellas. */
  async #automaticas(): Promise<ProveedorAutomatico[]> {
    if (!this.#aswo.automaticas) return [];
    return this.#aswo.automaticas().catch((e: unknown) => {
      console.warn('ASWO: no se pudieron leer las ferreterías automáticas', e instanceof Error ? e.message : e);
      return [];
    });
  }

  async #precios(automaticas: ProveedorAutomatico[], materiales: LineaLista[]): Promise<Map<string, PrecioLista>> {
    if (!automaticas.length || !materiales.length || !this.#aswo.precioLista) return new Map();
    return this.#aswo
      .precioLista(materiales.map((m) => ({ nombre: m.nombre, cantidad: m.cantidad, unidad: m.unidad })))
      .catch((e: unknown) => {
        console.warn('ASWO: no se pudo calcular el precio de lista', e instanceof Error ? e.message : e);
        return new Map<string, PrecioLista>();
      });
  }

  async directas(quien: Usuario): Promise<VistaCotizaciones['cotizaciones']> {
    return (await this.#repo.listar(quien.empresa.id, null)).map((c) => ({ ...publica(c), impedimento: null }));
  }

  async listar(quien: Usuario, obraId: string): Promise<VistaCotizaciones> {
    const obra = await this.#obras.ver(quien, obraId);
    const cotizaciones = await this.#repo.listar(quien.empresa.id, obraId);
    return {
      partidas: cotizables(obra),
      cotizaciones: cotizaciones.map((c) => ({
        ...publica(c),
        impedimento: yaComprado(c, cotizaciones) ?? impedimentoCompra(c, obra),
      })),
    };
  }

  /** Lo que el agente puede contar del último envío: una solicitud, o las dos mientras no haya compra. Si ASWO no responde, dice lo que se sabe. */
  async situacion(quien: Usuario, obraId: string): Promise<object | null> {
    const envio = ultimoEnvio((await this.#repo.listar(quien.empresa.id, obraId)).filter((x) => x.aswoId));
    const comprada = envio.find((c) => c.compra);
    if (comprada || envio.length < 2) return comprada || envio[0] ? this.#contar(quien, comprada ?? envio[0]!) : null;
    return { solicitudes: await Promise.all(envio.map((c) => this.#contar(quien, c))) };
  }

  /** Lo que el agente puede consultar de esta compra. Solo mira: no envía ni aprueba. */
  async consultas(quien: Usuario, obraId: string): Promise<Herramientas> {
    const envio = ultimoEnvio((await this.#repo.listar(quien.empresa.id, obraId)).filter((x) => x.aswoId));
    return {
      buscar_proveedores: async () => {
        const { pedido } = await this.#obras.ver(quien, obraId);
        if (!pedido.comuna) {
          return {
            datos: { falta: 'La persona todavía no dice la comuna.' },
            titulo: 'Quiso buscar ferreterías',
            detalle: 'Falta saber la comuna',
          };
        }
        const destino = { comuna: pedido.comuna, despacho: pedido.despacho, obra: obraId, ...(pedido.pago ? { pago: pedido.pago } : {}) };
        const armado = await this.armar(destino, quien);
        const { nuevos } = armado;
        const registrados = armado.registrados.filter((p) => !p.lejos && !/^Despacha a |^No ofrece despacho/.test(p.motivo) || p.elegido);
        if (!registrados.length && !nuevos.some((n) => n.elegido)) {
          const datos = await this.cobertura(quien, obraId, '', false);
          const cuantas = (datos as { alternativasDeAfuera?: unknown[] } | null)?.alternativasDeAfuera?.length ?? 0;
          return {
            datos: datos ?? { comuna: pedido.comuna, proveedoresQueLlegan: 0 },
            titulo: `Buscó ferreterías para ${pedido.comuna}`,
            detalle: cuantas
              ? `Ninguna de las nuestras llega. Encontró ${cuantas} de otras zonas`
              : 'Ninguna puede recibir el pedido',
          };
        }
        const proveedores = registrados.slice(0, 10).map((p) => ({
          nombre: p.nombre,
          distanciaKm: p.km == null ? null : Math.round(p.km * 10) / 10,
          tiempoEstimado: p.tiempoEstimado ?? null,
          daCredito: p.credito ?? null,
          pedidoMinimo: p.minimo ?? null,
          totalSegunSuLista: p.precioLista?.total ?? null,
          noTieneEnSuLista: p.precioLista?.faltan ?? [],
        }));
        return {
          datos: { comuna: pedido.comuna, encontrados: registrados.length, proveedores, otrasCercanas: nuevos.length },
          titulo: `Buscó ferreterías para ${pedido.comuna}`,
          detalle: registrados.length
            ? `${registrados.length === 1 ? '1 puede' : `${registrados.length} pueden`} recibir el pedido: ${proveedores
                .slice(0, 3)
                .map((p) => p.nombre)
                .join(', ')}${registrados.length > 3 ? '…' : ''}`
            : 'Ninguna puede recibir el pedido',
        };
      },
      ...(envio.length
        ? {
            comparar_ofertas: async () => {
              const solicitudes = await Promise.all(
                envio.map(async (c) => {
                  const { ofertas, items, pendientes, recomendacion, ahorro } = await this.comparar(quien, c.id);
                  const nombreDe = (id: string | undefined) => ofertas.find((o) => o.id === id)?.proveedor ?? null;
                  return {
                    tipo: c.tipo,
                    ofertas: ofertas.map(({ id: _i, practica: _p, ...o }) => o),
                    preciosNetosPorMaterial: items.slice(0, 40).map(({ precios, ...i }) => ({
                      ...i,
                      precios: precios.map(({ oferta, ...p }) => ({ proveedor: nombreDe(oferta), ...p })),
                    })),
                    sinResponder: pendientes.map((p) => p.proveedor),
                    recomendada: recomendacion && { ...recomendacion, oferta: nombreDe(recomendacion.oferta) },
                    ahorroFrenteALaMasCara: ahorro,
                  };
                }),
              );
              const recibidas = solicitudes.flatMap((s) => s.ofertas);
              return {
                datos: solicitudes,
                titulo: 'Comparó las ofertas',
                detalle: recibidas.length
                  ? recibidas.map((o) => `${o.proveedor}: $${Math.round(o.total).toLocaleString('es-CL')}`).join(' · ')
                  : 'Todavía no responde ningún proveedor',
              };
            },
          }
        : {}),
    };
  }

  async #contar(quien: Usuario, c: CotizacionGuardada): Promise<object> {
    const [comparacion, orden] = await Promise.all([
      c.compra ? null : this.comparar(quien, c.id).catch(() => null),
      c.compra?.enviada ? this.estadoOrden(quien, c.id).catch(() => null) : null,
    ]);
    const nombreDe = (id: string) => comparacion?.ofertas.find((o) => o.id === id)?.proveedor;
    return {
      enviadaA: c.proveedores.map((p) => p.nombre),
      tipo: c.tipo,
      formaDePago: c.pago,
      ofertas: comparacion?.ofertas.map((o) => ({
        proveedor: o.proveedor,
        totalConIva: o.total,
        diasEntrega: o.dias,
        anticipoPorcentaje: o.anticipo,
        faltan: o.faltan,
        vigente: o.vigente,
        ...(o.sospecha ? { precioDudoso: o.sospecha } : {}),
      })),
      sinResponder: comparacion?.pendientes.map((p) => p.proveedor),
      recomendada: comparacion?.recomendacion && {
        ...comparacion.recomendacion,
        oferta: nombreDe(comparacion.recomendacion.oferta),
      },
      compra: c.compra && {
        proveedor: c.compra.oferta.proveedor,
        totalConIva: c.compra.oferta.total,
        aprobadaPor: c.compra.aprobadaPor,
        pagosInformados: c.compra.pagos.map(({ tipo, monto }) => ({ tipo, monto })),
        recibida: c.compra.recibida?.fecha ?? null,
        segundaOpcion: c.compra.respaldo ?? null,
      },
      orden: orden && { ...orden, banco: undefined },
    };
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async pedir(quien: Usuario, obraId: string, p: PedirCotizacion): Promise<Cotizacion> {
    const obra = await this.#obras.ver(quien, obraId);
    const partidas = cotizables(obra);
    const elegidos = p.materiales.map(({ clave, cantidad }): ItemCotizado => {
      const l = obra.lista.find((x) => x.clave === clave);
      if (l?.cantidad !== cantidad) {
        throw new ErrorNegocio('ocupado', 'La lista de materiales cambió. Revísala antes de enviar.');
      }
      return { partida: null, nombre: l.nombre, unidad: l.unidad, cantidad, nota: l.nota, referencia: l.referencia };
    });
    const aprobados = p.partidas.flatMap(({ partida, huella }) => {
      const actual = partidas.find((x) => x.partida === partida);
      if (!actual) throw new ErrorNegocio('no_existe', `No existe la partida ${partida}.`);
      if (actual.impedimento) throw new ErrorNegocio('invalido', `${partida}: ${actual.impedimento}`);
      if (actual.huella !== huella) {
        throw new ErrorNegocio('ocupado', `La partida ${partida} cambió. Revísala antes de enviar.`);
      }
      return actual.items;
    });
    const items = [...elegidos, ...aprobados];
    if (items.length > MAX_MATERIALES) {
      throw new ErrorNegocio('invalido', `Máximo ${MAX_MATERIALES} materiales por solicitud.`);
    }
    if (!empresaCompleta(quien.empresa)) {
      throw new ErrorNegocio('invalido', 'Completa el RUT, el giro y la dirección de tu empresa.');
    }
    const c = await this.#enviar(quien, { id: obraId, nombre: obra.nombre }, items, p);
    if (c.estado === 'enviada') {
      const cuantos = `${c.proveedores.length} ${c.proveedores.length === 1 ? 'proveedor' : 'proveedores'}`;
      await this.#anotar(quien, obraId, 'envio', `Enviaste ${NOMBRE_TIPO[p.tipo]} a ${cuantos}.`, 'ofertas');
    }
    return c;
  }

  async #enviar(
    quien: Usuario,
    obra: { id: string; nombre: string },
    items: ItemCotizado[],
    p: Envio,
  ): Promise<Cotizacion> {
    const [vitrina, automaticas] = await Promise.all([this.#aswo.proveedores(), this.#automaticas()]);
    const disponibles = [...vitrina, ...automaticas];
    const registrados = p.proveedores.map((id): Destinatario => {
      const x = disponibles.find((d) => d.id === id);
      if (!x) throw new ErrorNegocio('invalido', 'Un proveedor ya no está disponible. Actualiza la lista.');
      return { id, nombre: x.nombre, practica: x.practica };
    });
    const nuevos = await this.#nuevos(p.nuevos);

    const guardada: CotizacionGuardada = {
      id: p.id,
      empresaId: quien.empresa.id,
      obraId: obra.id,
      nombre: obra.nombre,
      aswoId: null,
      estado: 'enviando',
      error: null,
      creada: new Date().toISOString(),
      creadaPor: quien.nombre,
      items,
      proveedores: [...registrados, ...nuevos.map(({ correo: _, ...d }) => d)],
      direccion: p.direccion,
      fecha: p.fecha,
      pago: p.pago,
      tipo: p.tipo,
      compra: null,
      cancelada: null,
    };
    // Se guarda antes de enviar: si algo se corta, queda registro del intento.
    if (!(await this.#repo.crear(guardada))) throw new ErrorNegocio('repetido', 'Esta solicitud ya se envió.');
    let aswoId: string;
    let proveedores: Destinatario[];
    try {
      const inscritos = await this.#registrar(nuevos);
      proveedores = [...registrados, ...inscritos];
      const enviada = await this.#aswo.pedir({
        direccion: p.direccion,
        fecha: p.fecha,
        horas: p.horas,
        notas: p.notas,
        pago: p.pago,
        tipo: p.tipo,
        proveedores: proveedores.map((d) => d.id),
        obra: obra.nombre,
        items,
      });
      aswoId = enviada.id;
      proveedores = proveedores.map((d) => (d.nuevo ? { ...d, enlace: enviada.enlaces.get(d.id) ?? null } : d));
    } catch (e) {
      const error = e instanceof ErrorNegocio ? e.message : INCIERTO;
      if (!(e instanceof ErrorNegocio || e instanceof EnvioIncierto)) console.error('Falló el envío', p.id, e);
      await this.#repo.terminar(p.id, { error });
      return publica({ ...guardada, estado: 'error', error });
    }
    await this.#repo.terminar(p.id, { aswoId, proveedores });
    return publica({ ...guardada, estado: 'enviada', aswoId, proveedores });
  }

  async #nuevos(pedidos: Envio['nuevos']): Promise<Array<Destinatario & { correo: string }>> {
    if (!pedidos.length) return [];
    if (await this.#aswo.soloPractica()) {
      throw new ErrorNegocio('invalido', 'La clave de ASWO solo permite ferreterías de práctica.');
    }
    const fichas = await this.#directorio.buscar(pedidos.map((n) => n.id));
    return pedidos.map(({ id, correo, nombre }) => {
      const f = fichas.find((x) => x.id === id) ?? (nombre ? { nombre, telefono: null } : null);
      if (!f) throw new ErrorNegocio('invalido', 'Una ferretería ya no está disponible. Actualiza la lista.');
      return { id, nombre: f.nombre, practica: false, nuevo: true, telefono: f.telefono, enlace: null, correo };
    });
  }

  /** Registrar no le avisa al proveedor: si algo falla aquí, es seguro que no se envió nada. */
  async #registrar(nuevos: Array<Destinatario & { correo: string }>): Promise<Destinatario[]> {
    const listos: Destinatario[] = [];
    for (const { correo, ...d } of nuevos) {
      try {
        const id = await this.#aswo.registrar({ nombre: d.nombre, correo, telefono: d.telefono ?? null });
        listos.push({ ...d, id });
      } catch (e) {
        const motivo = e instanceof Error ? ` ${e.message}` : '';
        throw new ErrorNegocio('servicio_externo', `No se envió nada: no se pudo registrar a ${d.nombre}.${motivo}`);
      }
    }
    return listos;
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async comprar(quien: Usuario, id: string, { oferta: elegida, total, revisada }: ElegirOferta): Promise<Compra> {
    const c = await this.#obtener(quien, id);
    if (c.estado === 'cancelada') throw new ErrorNegocio('invalido', 'Esta solicitud está cancelada.');
    // Sin obra no hay especificación que revisar: la persona eligió los materiales.
    const impedimento =
      c.obraId &&
      (yaComprado(c, await this.#repo.listar(quien.empresa.id, c.obraId)) ??
        impedimentoCompra(c, await this.#obras.ver(quien, c.obraId)));
    if (impedimento) throw new ErrorNegocio('invalido', impedimento);
    // Se vuelve a pedir a ASWO: el precio no puede venir de la pantalla.
    const comparacion = await this.comparar(quien, id);
    const { ofertas, items } = comparacion;
    const oferta = ofertas.find((o) => o.id === elegida);
    if (!oferta) throw new ErrorNegocio('no_existe', 'Esa oferta ya no está.');
    if (!oferta.vigente) throw new ErrorNegocio('invalido', 'La oferta está vencida.');
    if (oferta.total !== total) throw new ErrorNegocio('ocupado', 'La oferta cambió. Revísala de nuevo.');
    if (oferta.sospecha && !revisada) {
      throw new ErrorNegocio('invalido', `Confirma el precio con ${oferta.proveedor} antes de aprobar: ${oferta.sospecha}.`);
    }
    const compra: Compra = {
      id: randomUUID(),
      oferta,
      items: items.flatMap(({ precios, ...i }) => {
        const p = precios.find((x) => x.oferta === elegida);
        return p && p.precio !== null ? [{ ...i, precio: p.precio, alternativa: p.alternativa }] : [];
      }),
      aprobadaPor: quien.nombre,
      fecha: new Date().toISOString(),
      enviada: null,
      pagos: [],
      recibida: null,
      respaldo: await this.#respaldo(quien, c, comparacion, oferta),
    };
    if (!compra.items.length) throw new ErrorNegocio('invalido', 'Este proveedor no tiene ninguno de los materiales.');
    if (!(await this.#repo.comprar(id, compra))) {
      throw new ErrorNegocio('repetido', 'Ya hay una compra aprobada para esta cotización.');
    }
    try {
      const hecha = await this.#ordenar(quien, c, compra);
      await this.#anotar(quien, c.obraId, 'compra', `Aprobaste la oferta de ${oferta.proveedor} por ${pesos(total)} y salió la orden de compra.`);
      return hecha;
    } catch (e) {
      // Queda aprobada sin confirmar: se puede reenviar.
      if (e instanceof EnvioIncierto) return compra;
      // ASWO la rechazó: no hay compra.
      await this.#repo.anularCompra(compra.id, quien.nombre);
      throw e;
    }
  }

  /** Con quién seguir si este proveedor falla. Al comprar todo, el otro pedido se cancela: se anota antes. */
  async #respaldo(quien: Usuario, c: CotizacionGuardada, propia: Comparacion, elegida: Oferta): Promise<Respaldo | null> {
    const gemelas = (await this.#repo.listar(quien.empresa.id, c.obraId)).filter(
      (x) => x.aswoId && x.estado === 'enviada' && !x.compra && sonGemelas(x, c),
    );
    const otras = await Promise.all(gemelas.map((x) => this.comparar(quien, x.id).catch(() => null)));
    return segundaOferta([propia, ...otras.filter((x) => x !== null)], elegida, c.fecha, hoyEnChile());
  }

  /** Cuando no se supo si la orden llegó. */
  async reenviarOrden(quien: Usuario, id: string): Promise<Compra> {
    const { c, compra } = await this.#conCompra(quien, id);
    if (compra.enviada) return compra;
    return this.#confirmado(() => this.#ordenar(quien, c, compra));
  }

  async #ordenar(quien: Usuario, c: CotizacionGuardada, compra: Compra): Promise<Compra> {
    const pdf = await this.#imprimir({
      compra,
      comprador: quien.empresa,
      pago: c.pago,
      cotizacion: c.nombre,
      direccion: c.direccion,
      fecha: c.fecha,
    });
    await this.#aswo.ordenar(c.aswoId!, {
      oferta: compra.oferta.id,
      numero: numeroOrden(compra.id),
      total: compra.oferta.total,
      pdf,
    });
    const enviada = new Date().toISOString();
    await this.#repo.marcarEnviada(compra.id, enviada);
    if (!compra.oferta.faltan.length) await this.#cerrarGemelas(quien, c);
    return { ...compra, enviada };
  }

  /**
   * Se compró todo: los otros pedidos del mismo envío ya no hacen falta. Si alguno no se puede
   * cancelar, la compra sigue en pie y ese queda bloqueado con el aviso para cancelarlo a mano.
   */
  async #cerrarGemelas(quien: Usuario, c: CotizacionGuardada): Promise<void> {
    const gemelas = (await this.#repo.listar(quien.empresa.id, c.obraId)).filter(
      (x) => x.aswoId && x.estado === 'enviada' && !x.compra && sonGemelas(x, c),
    );
    for (const x of gemelas) {
      try {
        await this.#aswo.cancelar(x.aswoId!);
        await this.#repo.cancelar(x.id, quien.nombre);
      } catch (e) {
        console.error('No se pudo cancelar el otro pedido', x.id, e instanceof Error ? e.message : e);
      }
    }
  }

  async estadoOrden(quien: Usuario, id: string): Promise<EstadoOrden> {
    // Si volvió de pagar en línea, primero se confirma ese pago.
    await this.conciliar(await this.#obtener(quien, id)).catch((e: unknown) =>
      console.warn('No se pudo confirmar el pago en línea', id, e instanceof Error ? e.message : e),
    );
    const { c, compra } = await this.#conCompra(quien, id);
    const orden = await conAlertaCuenta(
      this.#repo,
      c.empresaId,
      compra,
      sinPagosInformados(await this.#aswo.estadoOrden(c.aswoId!), compra),
    );
    if (!this.#enLinea?.pasarela || !orden.porPagar || c.pago === 'credito') return { ...orden, pagos: compra.pagos };
    return { ...orden, pagos: compra.pagos, enLinea: c.cobro ? 'abierto' : 'disponible' };
  }

  /** Abre la página de pago, o devuelve la que ya estaba abierta. Solo por una acción de la persona. */
  async pagarEnLinea(quien: Usuario, id: string, monto: number, sitio: string): Promise<{ url: string }> {
    const { porPagar, enLinea } = await this.estadoOrden(quien, id);
    const pasarela = this.#enLinea?.pasarela;
    if (!porPagar) throw new ErrorNegocio('invalido', 'No hay pagos pendientes.');
    if (!pasarela || !enLinea) throw new ErrorNegocio('invalido', 'Esta compra no se paga en línea.');
    if (porPagar.monto !== monto) throw new ErrorNegocio('ocupado', 'El monto cambió. Revísalo de nuevo.');
    const { c, compra } = await this.#conCompra(quien, id);
    if (c.cobro && c.cobro.tipo === porPagar.tipo && c.cobro.monto === monto) return { url: c.cobro.url };
    if (c.cobro) await this.#repo.cerrarCobro(compra.id, c.cobro.id);
    const vuelta = c.obraId ? `${sitio}/obras/${c.obraId}?ver=compra` : `${sitio}/cotizaciones`;
    const abierta = await pasarela.crear({ monto, compra: compra.id, vuelta });
    if (await this.#repo.abrirCobro(compra.id, { ...porPagar, ...abierta, por: quien.nombre })) return { url: abierta.url };
    // Dos toques seguidos: vale el primero, para no dejar dos páginas cobrando lo mismo.
    const primera = (await this.#obtener(quien, id)).cobro;
    if (!primera) throw new ErrorNegocio('ocupado', 'El pago cambió. Revísalo de nuevo.');
    return { url: primera.url };
  }

  /** Pregunta por el cobro abierto y, si se pagó, lo registra y le avisa al proveedor. Se puede repetir. */
  async conciliar(c: CotizacionGuardada): Promise<void> {
    const { compra, cobro } = c;
    if (!this.#enLinea?.pasarela || !compra || !cobro) return;
    const estado = await this.#enLinea.pasarela.estado(cobro.id);
    if (estado === 'pendiente') return;
    if (estado === 'pagado') {
      const { tipo, monto, por } = cobro;
      const fecha = new Date().toISOString();
      // Se registra antes de avisar: si dos revisan a la vez, avisa una sola.
      if (await this.#repo.pagar(compra.id, { tipo, monto, por, fecha, avisado: false, medio: 'fintoc_prueba' })) {
        const texto = `Se confirmó tu pago de ${pesos(monto)} con Fintoc, en modo de prueba.`;
        await this.#anotar({ empresa: { id: c.empresaId } }, c.obraId, 'compra', texto);
        if (await this.#avisarCobro(c.aswoId!, { ...cobro, compra, fecha })) await this.#repo.pagoAvisado(compra.id, tipo);
      }
    }
    await this.#repo.cerrarCobro(compra.id, cobro.id);
  }

  /** El pago ya está hecho: si el aviso falla, queda registrado y la persona ve que falta avisar. */
  async #avisarCobro(aswoId: string, c: Comprobante): Promise<boolean> {
    try {
      const datos = await this.#enLinea!.comprobante(c);
      const nombre = `comprobante-${numeroOrden(c.compra.id)}-${c.tipo}.pdf`;
      return await this.#aswo.informarPago(aswoId, c.monto, { datos, nombre, tipo: 'application/pdf' });
    } catch (e) {
      console.warn('El proveedor no recibió el comprobante', c.compra.id, e instanceof Error ? e.message : e);
      return false;
    }
  }

  /** La persona ya pagó por su banco: aquí queda el registro y el proveedor recibe el comprobante. */
  async registrarPago(quien: Usuario, id: string, monto: number, comprobante: Archivo | null): Promise<Pago> {
    const { c, compra } = await this.#conCompra(quien, id);
    const { porPagar, factura } = await this.estadoOrden(quien, id);
    if (!porPagar) {
      throw new ErrorNegocio('invalido', factura ? 'No hay pagos pendientes.' : 'Se paga cuando el proveedor sube la factura.');
    }
    if (porPagar.monto !== monto) throw new ErrorNegocio('ocupado', 'El monto cambió. Revísalo de nuevo.');
    if (c.pago !== 'credito' && !comprobante) throw new ErrorNegocio('invalido', 'Adjunta el comprobante.');
    const avisado = await this.#confirmado(() => this.#aswo.informarPago(c.aswoId!, monto, comprobante));
    const pago: Pago = { ...porPagar, por: quien.nombre, fecha: new Date().toISOString(), avisado };
    if (!(await this.#repo.pagar(compra.id, pago))) throw new ErrorNegocio('repetido', 'Ese pago ya está registrado.');
    await this.#anotar(quien, c.obraId, 'compra', `Registraste un pago de ${pesos(monto)} a ${compra.oferta.proveedor}.`);
    return pago;
  }

  async registrarRecepcion(quien: Usuario, id: string, nota: string | null): Promise<void> {
    const { c, compra } = await this.#conCompra(quien, id);
    if (compra.recibida) return;
    if (!compra.enviada) throw new ErrorNegocio('invalido', 'La orden todavía no llega al proveedor.');
    const falta = faltaParaRecibir(c.pago, await this.estadoOrden(quien, id), compra.pagos);
    if (falta) throw new ErrorNegocio('invalido', falta);
    await this.#confirmado(() => this.#aswo.informarRecepcion(c.aswoId!, nota));
    await this.#repo.recibir(compra.id, { por: quien.nombre, fecha: new Date().toISOString(), nota });
    await this.#anotar(quien, c.obraId, 'compra', `Confirmaste que recibiste el pedido de ${compra.oferta.proveedor}.`);
  }

  /** La persona elige el día y recibe el código que muestra en la tienda. Cambiar el día no cambia el código. */
  async programarRetiro(quien: Usuario, id: string, fecha: string): Promise<Retiro> {
    const { c, compra } = await this.#conCompra(quien, id);
    if (c.direccion) throw new ErrorNegocio('invalido', 'Este pedido va con despacho: no se retira en tienda.');
    if (compra.recibida) throw new ErrorNegocio('invalido', 'Este pedido ya se retiró.');
    if (fecha < hoyEnChile()) throw new ErrorNegocio('invalido', 'Elige hoy o un día que venga.');
    const falta = faltaParaRecibir(c.pago, await this.estadoOrden(quien, id), compra.pagos);
    if (falta) throw new ErrorNegocio('invalido', falta);
    const antes = compra.retiro;
    const sirve = antes && antes.intentos < MAX_INTENTOS_RETIRO;
    const retiro = sirve
      ? { ...antes, fecha }
      : { fecha, codigo: String(randomInt(1_000_000)).padStart(6, '0'), intentos: 0 };
    await this.#repo.guardarRetiro(compra.id, retiro);
    if (antes?.fecha !== fecha) {
      const dia = fecha.split('-').reverse().join('-');
      await this.#anotar(quien, c.obraId, 'compra', `Vas a retirar el pedido en ${compra.oferta.proveedor} el ${dia}.`);
    }
    return retiro;
  }

  async #compraDelEnlace(token: string) {
    const solicitud = await this.#aswo.solicitudDe(token);
    const c = solicitud ? await this.#repo.porOferta(solicitud) : null;
    return c?.compra?.retiro ? { c, compra: c.compra, retiro: c.compra.retiro } : null;
  }

  /** Para la página de la ferretería. null = no hay un retiro programado. */
  async verRetiro(token: string): Promise<RetiroTienda | null> {
    const x = await this.#compraDelEnlace(token);
    if (!x) return null;
    const retirado = x.compra.recibida?.fecha ?? null;
    return { fecha: x.retiro.fecha, retirado, bloqueado: !retirado && x.retiro.intentos >= MAX_INTENTOS_RETIRO };
  }

  /** La ferretería ingresa el código que le muestra la persona: con eso el pedido queda retirado. */
  async validarRetiro(token: string, codigo: string): Promise<void> {
    const x = await this.#compraDelEnlace(token);
    if (!x) throw new ErrorNegocio('no_existe', 'No hay un retiro programado para este pedido.');
    const { c, compra, retiro } = x;
    if (compra.recibida) return;
    const correcto = await this.#repo.intentarRetiro(compra.id);
    if (!correcto) {
      throw new ErrorNegocio('demasiados_intentos', 'Se acabaron los intentos. Pide al cliente que genere otro código.');
    }
    if (correcto !== codigo) throw new ErrorNegocio('invalido', 'El código no corresponde. Revísalo con el cliente.');
    // El código era el correcto: si ASWO falla, se puede repetir sin gastar intentos.
    await this.#repo.guardarRetiro(compra.id, { ...retiro, intentos: 0 });
    const nota = 'Retirado en tienda, validado con el código.';
    await this.#confirmado(() => this.#aswo.informarRecepcion(c.aswoId!, nota));
    await this.#repo.recibir(compra.id, { por: compra.oferta.proveedor, fecha: new Date().toISOString(), nota });
    const texto = `${compra.oferta.proveedor} validó tu código: el pedido quedó retirado.`;
    await this.#anotar({ empresa: { id: c.empresaId } }, c.obraId, 'compra', texto);
  }

  /** Estas acciones se pueden repetir: la duda se muestra como un error para intentar de nuevo. */
  async #confirmado<T>(accion: () => Promise<T>): Promise<T> {
    try {
      return await accion();
    } catch (e) {
      throw e instanceof EnvioIncierto ? new ErrorNegocio('servicio_externo', e.message) : e;
    }
  }

  async anularCompra(quien: Usuario, id: string): Promise<void> {
    const { c, compra } = await this.#conCompra(quien, id);
    if (compra.pagos.length || compra.recibida) {
      throw new ErrorNegocio('invalido', 'Ya tiene un pago o una recepción registrada: no se puede anular.');
    }
    // Primero en ASWO: si no se puede anular allá, aquí sigue vigente.
    await this.#confirmado(() => this.#aswo.anularOrden(c.aswoId!));
    await this.#repo.anularCompra(compra.id, quien.nombre);
    await this.#anotar(quien, c.obraId, 'compra', `Anulaste la compra a ${compra.oferta.proveedor}.`, 'ofertas');
  }

  /** Solo se llega aquí por una acción de la persona: el agente no conoce este método. */
  async cancelar(quien: Usuario, id: string): Promise<void> {
    const c = await this.#obtener(quien, id);
    if (c.estado === 'cancelada') return;
    if (!c.aswoId) throw new ErrorNegocio('invalido', 'Esta solicitud no se envió: no hay nada que cancelar.');
    if (c.compra?.pagos.length || c.compra?.recibida) {
      throw new ErrorNegocio('invalido', 'Ya tiene un pago o una recepción registrada: no se puede cancelar.');
    }
    // Primero en ASWO: si no se puede cancelar allá, aquí sigue vigente.
    await this.#confirmado(() => this.#aswo.cancelar(c.aswoId!));
    await this.#repo.cancelar(id, quien.nombre);
    await this.#anotar(quien, c.obraId, 'envio', `Cancelaste ${c.tipo ? NOMBRE_TIPO[c.tipo] : 'una solicitud'}.`, 'ofertas');
  }

  /**
   * «Cancela el pedido» escrito en la conversación. Lo reconoce el código, no la IA: primero dice qué se
   * cancela y recién con el «sí» de la persona lo cancela, porque no se puede deshacer. null = habló de otra cosa.
   */
  async cancelarConversando(quien: Usuario, obraId: string, mensaje: string): Promise<VistaObra | null> {
    const preguntadas = await this.#obras.porCancelar(quien, obraId);
    const confirma = preguntadas ? confirmaCancelar(mensaje) : null;
    const pide = pideCancelar(mensaje);
    if (confirma === null && !pide) return null;
    const decir = (respuesta: string, extra: { panel?: Panel; cancelar?: string[] } = {}) =>
      this.#obras.contestar(quien, obraId, { pregunta: mensaje, respuesta, ...extra });
    if (confirma === false) return decir('Listo, no cancelé nada. Tu pedido sigue igual.');

    const envio = ultimoEnvio((await this.#repo.listar(quien.empresa.id, obraId)).filter((x) => x.aswoId));
    const nombres = (cs: Cotizacion[]) =>
      new Intl.ListFormat('es').format(cs.map((c) => (c.tipo ? NOMBRE_TIPO[c.tipo] : 'la solicitud')));
    const cerradas = (c: Cotizacion) => Boolean(c.compra?.pagos.length || c.compra?.recibida);

    if (confirma) {
      // Solo lo que se le mostró: si algo cambió entremedio, no se toca nada más.
      const elegidas = envio.filter((c) => preguntadas!.includes(c.id));
      await this.#obras.contestar(quien, obraId, { pregunta: mensaje });
      const listas: Cotizacion[] = [];
      const fallas: string[] = [];
      for (const c of elegidas) {
        try {
          await this.cancelar(quien, c.id);
          listas.push(c);
        } catch (e) {
          if (!(e instanceof ErrorNegocio)) console.error('No se pudo cancelar desde la conversación', c.id, e);
          fallas.push(`No pude cancelar ${nombres([c])}: ${e instanceof ErrorNegocio ? e.message : 'intenta de nuevo.'}`);
        }
      }
      const queda = envio.length > listas.length;
      const texto = listas.length
        ? `Listo, cancelé ${nombres(listas)}. ${
            queda ? 'Lo demás sigue en marcha.' : 'Tus materiales siguen en la lista: puedes cambiarla y pedir de nuevo.'
          }`
        : fallas.length
          ? ''
          : 'Ese pedido ya no estaba vigente.';
      return this.#obras.contestar(quien, obraId, {
        respuesta: [texto, ...fallas].filter(Boolean).join(' '),
        panel: queda ? 'ofertas' : 'pedido',
      });
    }

    const elegidas = envio.filter((c) => !pide!.tipo || c.tipo === pide!.tipo);
    const vigentes = elegidas.filter((c) => !cerradas(c));
    if (!vigentes.length) {
      return decir(
        elegidas.length
          ? 'Ese pedido ya tiene un pago o una recepción registrada, así que no se puede cancelar desde aquí. Háblalo con el proveedor.'
          : 'No tienes un pedido enviado que cancelar.',
      );
    }
    const total = new Set(vigentes.flatMap((c) => c.proveedores.map((p) => p.id))).size;
    const orden = vigentes.some((c) => c.compra) ? ' y la orden de compra queda sin efecto' : '';
    return decir(
      `Voy a cancelar ${nombres(vigentes)}. Se le avisa a ${
        total === 1 ? '1 proveedor' : `${total} proveedores`
      }${orden}. No se puede deshacer. ¿Lo cancelo?`,
      { cancelar: vigentes.map((c) => c.id) },
    );
  }

  /** Historial de la conversación. Lo hecho ya está hecho: si no se puede anotar, no se devuelve un error. */
  async #anotar(quien: { empresa: { id: string } }, obra: string | null, hito: Hito, texto: string, panel: Panel = 'compra') {
    if (!obra) return;
    try {
      await this.#obras.anotar(quien, obra, hito, texto, panel);
    } catch (e) {
      console.warn('No se pudo anotar en la conversación', obra, e instanceof Error ? e.message : e);
    }
  }

  async #conCompra(quien: Usuario, id: string) {
    const c = await this.#obtener(quien, id);
    if (!c.compra) throw new ErrorNegocio('no_existe', 'Esta cotización no tiene una compra aprobada.');
    return { c, compra: c.compra };
  }

  async #obtener(quien: Usuario, id: string): Promise<CotizacionGuardada> {
    const c = await this.#repo.buscar(quien.empresa.id, id);
    if (!c) throw new ErrorNegocio('no_existe', 'La cotización no existe.');
    return c;
  }

  async comparar(quien: Usuario, id: string): Promise<Comparacion> {
    const c = await this.#obtener(quien, id);
    if (!c.aswoId) throw new ErrorNegocio('invalido', 'Esta solicitud no se envió.');
    const cuadro = await this.#aswo.comparar(c.aswoId);
    return evaluar(cuadro, c, hoyEnChile());
  }
}

/** Un pago ya informado espera la confirmación del proveedor: no se pide de nuevo. */
export const sinPagosInformados = (e: EstadoOrden, { pagos }: Compra): EstadoOrden =>
  pagos.some((p) => p.tipo === e.porPagar?.tipo || p.tipo === 'total') ? { ...e, porPagar: null } : e;

/** Compara la cuenta con las ya vistas y deja guardada la primera. */
export async function conAlertaCuenta(
  repo: Pick<RepositorioCotizaciones, 'cuentas' | 'guardarCuenta'>,
  empresaId: string,
  compra: Compra,
  orden: EstadoOrden,
): Promise<EstadoOrden> {
  if (!orden.banco.length) return orden;
  const { proveedor } = compra.oferta;
  const conocidas = await repo.cuentas(empresaId, proveedor, compra.id);
  await repo.guardarCuenta(compra.id, orden.banco);
  return { ...orden, alertaCuenta: alertaCuenta(orden.banco, proveedor, conocidas) };
}

const NOMBRE_TIPO = { rapido: 'el pedido rápido', calzada: 'la compra calzada' } as const;
const sinDemo = (nombre: string) => nombre.replace(/\s*\(Demo\)$/, '');
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

/** Los mismos materiales en el mismo envío: uno como pedido rápido y otro como compra calzada. */
function sonGemelas(a: CotizacionGuardada, b: CotizacionGuardada): boolean {
  const clave = (x: CotizacionGuardada) => JSON.stringify(x.items.map((i) => [i.partida, i.nombre, i.unidad]).sort());
  return a.id !== b.id && mismoEnvio(a, b) && clave(a) === clave(b);
}

/** Con una oferta completa ya no se compra por la otra. Si faltó algo, la otra sigue abierta para completarlo. */
function yaComprado(c: CotizacionGuardada, todas: CotizacionGuardada[]): string | null {
  if (c.compra) return null;
  const otra = todas.find(
    (x) => x.estado === 'enviada' && x.compra && !x.compra.oferta.faltan.length && sonGemelas(x, c),
  );
  return otra
    ? `Ya compraste estos materiales a ${otra.compra!.oferta.proveedor}. Cancela este pedido para que no sigan cotizando.`
    : null;
}

const publica = ({ empresaId: _e, obraId: _o, aswoId: _a, cobro: _c, ...c }: CotizacionGuardada): Cotizacion => c;
