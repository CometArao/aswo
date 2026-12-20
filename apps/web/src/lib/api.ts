import type {
  AceptarInvitacion,
  AdjuntoLicitacion,
  AprobarCubicacion,
  CambioParametroPlano,
  BuscarProductos,
  CambioPedido,
  Comparacion,
  Compra,
  Cotizacion,
  DatoPersona,
  Descarte,
  DatosEmpresa,
  Decision,
  ElegirOferta,
  EstadoOrden,
  Panel,
  Retiro,
  Equipo,
  Ingreso,
  LineaLista,
  MaterialesPartida,
  NuevaPartida,
  Pago,
  AgenteEnCurso,
  PedirCotizacion,
  Producto,
  RecomendacionEnvio,
  Registro,
  PortadaCatalogo,
  CruceCatalogo,
  SugerenciaParecido,
  ResultadoCatalogo,
  ResumenObra,
  Usuario,
  VistaCotizaciones,
  VistaLicitacion,
  VistaObra,
} from '@aswo/contracts';
import { anotarConexion, hayInternet, revisarRed } from './red';

export class ErrorApi extends Error {
  readonly estado: number;

  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

/** Lo que lanza una consulta que la persona canceló: no es un error que mostrar. */
export const CANCELADO = 'Cancelado';

async function pedir<T>(metodo: string, ruta: string, cuerpo?: object, senal?: AbortSignal): Promise<T> {
  const mira = metodo === 'GET';
  // Sin internet no se intenta: así nada importante sale solo cuando vuelve la señal.
  if (!hayInternet()) {
    throw new ErrorApi(
      0,
      mira
        ? 'Estás sin internet y esto no está guardado en este equipo.'
        : 'Estás sin internet: no se envió nada. Hazlo cuando vuelva la señal.',
    );
  }
  const esFormulario = cuerpo instanceof FormData;
  let r: Response;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo,
      ...(senal ? { signal: senal } : {}),
      ...(cuerpo && !esFormulario ? { headers: { 'content-type': 'application/json' } } : {}),
      ...(cuerpo ? { body: esFormulario ? cuerpo : JSON.stringify(cuerpo) } : {}),
    });
  } catch {
    if (senal?.aborted) throw new ErrorApi(0, CANCELADO);
    void revisarRed();
    throw new ErrorApi(
      0,
      mira
        ? 'Se cortó la conexión. Revisa tu internet e intenta de nuevo.'
        : 'Se cortó la conexión mientras se enviaba. Cuando vuelva, revisa si quedó hecho antes de repetirlo.',
    );
  }
  anotarConexion();
  if (r.status === 204) return undefined as T;
  const datos = await r.json().catch(() => null);
  if (r.ok) return datos as T;
  if (r.status === 413) throw new ErrorApi(413, 'El archivo pesa más de 20 MB.');
  // Los 500 traen un texto técnico en inglés que no ayuda a la persona.
  const mensaje = r.status !== 500 && typeof datos?.message === 'string' ? datos.message : null;
  throw new ErrorApi(r.status, mensaje ?? 'Algo falló. Intenta de nuevo.');
}

const obra = (id: string, resto = '') => `/obras/${id}${resto}`;

/** Dónde abrir un adjunto de Compra Ágil sin pasar por el portal. */
export const urlAdjunto = (codigo: string, id: string) => `/licitaciones/${encodeURIComponent(codigo)}/adjuntos/${encodeURIComponent(id)}`;

/** Cambio a una compra que se puede repetir sin duplicar nada: por eso puede esperar a que vuelva internet. */
export interface Edicion {
  metodo: 'PUT' | 'DELETE';
  ruta: string;
  cuerpo?: object;
}
export const edicion = {
  guardarEnLista: (id: string, lineas: LineaLista[]): Edicion => ({ metodo: 'PUT', ruta: obra(id, '/lista'), cuerpo: { lineas } }),
  quitarDeLista: (id: string, clave: string): Edicion => ({ metodo: 'DELETE', ruta: obra(id, `/lista/${clave}`) }),
  pedido: (id: string, cuerpo: CambioPedido): Edicion => ({ metodo: 'PUT', ruta: obra(id, '/pedido'), cuerpo }),
  descartar: (id: string, cuerpo: Descarte): Edicion => ({ metodo: 'PUT', ruta: obra(id, '/descartes'), cuerpo }),
};

export const api = {
  estadoVoz: () => pedir<{ disponible: boolean }>('GET', '/voz'),
  transcribir(audio: Blob) {
    const f = new FormData();
    f.append('audio', audio, 'voz.webm');
    return pedir<{ texto: string }>('POST', '/voz/transcribir', f);
  },
  /** Audio MP3 con el texto leído en voz alta. */
  async hablar(texto: string): Promise<Blob> {
    const r = await fetch('/api/voz/hablar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texto }),
    }).catch(() => null);
    if (!r?.ok) {
      const motivo = (await r?.json().catch(() => null))?.message;
      throw new ErrorApi(r?.status ?? 0, typeof motivo === 'string' ? motivo : 'No pude leer la respuesta en voz alta.');
    }
    return r.blob();
  },
  sesion: () => pedir<Usuario>('GET', '/sesion'),
  registrar: (d: Registro) => pedir<Usuario>('POST', '/cuentas', d),
  ingresar: (d: Ingreso) => pedir<Usuario>('POST', '/sesion', d),
  salir: () => pedir<void>('DELETE', '/sesion'),
  guardarEmpresa: (d: DatosEmpresa) => pedir<Usuario>('PUT', '/empresa', d),
  equipo: () => pedir<Equipo>('GET', '/equipo'),
  invitar: (correo: string) => pedir<{ token: string }>('POST', '/equipo/invitaciones', { correo }),
  invitacion: (token: string) => pedir<{ empresa: string; correo: string }>('POST', '/invitacion/ver', { token }),
  aceptar: (d: AceptarInvitacion) => pedir<Usuario>('POST', '/invitacion/aceptar', d),

  obras: () => pedir<ResumenObra[]>('GET', '/obras'),
  eliminarObra: (id: string) => pedir<void>('DELETE', `/obras/${id}`),
  obra: (id: string) => pedir<VistaObra>('GET', obra(id)),
  crearObra(nombre: string, archivo: File | null) {
    const f = new FormData();
    f.set('nombre', nombre);
    if (archivo) f.set('archivo', archivo);
    return pedir<VistaObra>('POST', '/obras', f);
  },
  subirDocumento(id: string, archivo: File) {
    const f = new FormData();
    f.set('archivo', archivo);
    return pedir<VistaObra>('POST', obra(id, '/documento'), f);
  },
  leerDeNuevo: (id: string) => pedir<VistaObra>('POST', obra(id, '/lectura')),
  subirPlanos(id: string, archivos: File[]) {
    const f = new FormData();
    for (const a of archivos) f.append('archivos', a);
    return pedir<VistaObra>('POST', obra(id, '/planos'), f);
  },
  /** Código, enlace con el código o enlace «?qs=…» de la ficha del portal. */
  licitacion: (texto: string) => pedir<VistaLicitacion>('GET', `/licitaciones?texto=${encodeURIComponent(texto)}`),
  /** Adjuntos de una Compra Ágil: el portal los deja bajar sin verificación. */
  adjuntosLicitacion: (codigo: string) => pedir<AdjuntoLicitacion[]>('GET', `/licitaciones/${encodeURIComponent(codigo)}/adjuntos`),
  /** Baja un adjunto a través del servidor y lo deja como un archivo elegido por la persona. */
  async bajarAdjunto(codigo: string, a: AdjuntoLicitacion): Promise<File> {
    if (!hayInternet()) throw new ErrorApi(0, 'Estás sin internet: no se pudo bajar el archivo.');
    let r: Response;
    try {
      // La especificación en Word llega como PDF, que es lo que lee la obra.
      r = await fetch(`/api${urlAdjunto(codigo, a.id)}${a.destino === 'especificacion' ? '?pdf=1' : ''}`);
    } catch {
      void revisarRed();
      throw new ErrorApi(0, 'Se cortó la conexión. Revisa tu internet e intenta de nuevo.');
    }
    anotarConexion();
    if (!r.ok) {
      const datos = await r.json().catch(() => null);
      throw new ErrorApi(r.status, typeof datos?.message === 'string' && r.status !== 500 ? datos.message : `No pude bajar ${a.nombre}.`);
    }
    const nombre = a.destino === 'especificacion' ? a.nombre.replace(/\.docx$/i, '.pdf') : a.nombre;
    return new File([await r.blob()], nombre, { type: r.headers.get('content-type') ?? '' });
  },
  vincularLicitacion: (id: string, codigo: string, partidas: boolean) =>
    pedir<VistaObra>('POST', obra(id, '/licitacion'), { texto: codigo, partidas }),
  licitacionAPartidas: (id: string) => pedir<VistaObra>('POST', obra(id, '/licitacion/partidas')),
  parecidos: (id: string) => pedir<SugerenciaParecido[]>('GET', obra(id, '/lista/parecidos')),
  usarParecido: (id: string, clave: string, producto: number) =>
    pedir<VistaObra>('POST', obra(id, '/lista/parecidos'), { clave, producto }),
  licitacionADatos: (id: string) => pedir<VistaObra>('POST', obra(id, '/licitacion/datos')),
  licitacionALista: (id: string) => pedir<VistaObra>('POST', obra(id, '/licitacion/lista')),
  subirItemizado(id: string, archivo: File) {
    const f = new FormData();
    f.append('archivo', archivo);
    return pedir<VistaObra>('POST', obra(id, '/itemizado'), f);
  },
  cambiarParametroPlano: (id: string, d: CambioParametroPlano) =>
    pedir<VistaObra>('PUT', obra(id, '/planos/parametros'), d),
  usarCantidadesDePlano: (id: string) => pedir<VistaObra>('POST', obra(id, '/planos/cantidades')),
  pasarEspecificacionALista: (id: string) => pedir<VistaObra>('POST', obra(id, '/especificacion/lista')),
  pasarPlanosALista: (id: string) => pedir<VistaObra>('POST', obra(id, '/planos/lista')),
  guardarDato: (id: string, d: DatoPersona) => pedir<VistaObra>('PUT', obra(id, '/datos'), d),
  sumarPartida: (id: string, d: NuevaPartida) => pedir<VistaObra>('POST', obra(id, '/partidas'), d),
  editar: ({ metodo, ruta, cuerpo }: Edicion) => pedir<VistaObra>(metodo, ruta, cuerpo),
  aprobarDiseno: (id: string, partida: string) => pedir<VistaObra>('POST', obra(id, '/disenos'), { partida }),
  guardarMateriales: (id: string, d: MaterialesPartida) => pedir<VistaObra>('PUT', obra(id, '/materiales'), d),
  aprobarCubicacion: (id: string, d: AprobarCubicacion) =>
    pedir<VistaObra>('POST', obra(id, '/cubicaciones/aprobacion'), d),
  pasos: (id: string) => pedir<{ enCurso: AgenteEnCurso | null }>('GET', obra(id, '/pasos')),
  conversar: (
    id: string,
    mensaje: string,
    viendoRecomendacion = false,
    pantalla: { viendo?: Panel; sigue?: Panel } = {},
    senal?: AbortSignal,
  ) => pedir<VistaObra>('POST', obra(id, '/mensajes'), { mensaje, viendoRecomendacion, ...pantalla }, senal),
  /** Corta la respuesta que el agente está preparando: no se guarda nada de ese mensaje. */
  cancelarRespuesta: (id: string) => pedir<{ cancelada: boolean }>('POST', obra(id, '/mensajes/cancelar')),
  responder: (id: string, propuesta: string, d: Decision) =>
    pedir<VistaObra>('POST', obra(id, `/propuestas/${propuesta}/respuesta`), d),

  catalogo: (f: BuscarProductos) =>
    pedir<ResultadoCatalogo>(
      'GET',
      `/catalogo?${new URLSearchParams(Object.entries(f).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))}`,
    ),
  cruzarCatalogo: (nombres: string[]) => pedir<CruceCatalogo[]>('POST', '/catalogo/cruce', { nombres }),
  portadaCatalogo: () => pedir<PortadaCatalogo>('GET', '/catalogo/portada'),
  productosPorId: (ids: number[]) =>
    pedir<Producto[]>('GET', `/catalogo/por-id?${new URLSearchParams({ ids: ids.join(',') })}`),
  recomendarEnvio: (d: {
    comuna: string;
    despacho: boolean;
    obra: string;
    pago: 'contado' | 'credito';
    punto: { lat: number; lon: number } | null;
  }) =>
    pedir<RecomendacionEnvio>(
      'GET',
      `/envio?${new URLSearchParams({
        comuna: d.comuna,
        despacho: String(d.despacho),
        obra: d.obra,
        pago: d.pago,
        ...(d.punto ? { lat: String(d.punto.lat), lon: String(d.punto.lon) } : {}),
      })}`,
    ),
  directas: () => pedir<VistaCotizaciones['cotizaciones']>('GET', '/cotizaciones'),
  cotizaciones: (id: string) => pedir<VistaCotizaciones>('GET', obra(id, '/cotizaciones')),
  pedirCotizacion: (id: string, d: PedirCotizacion) => pedir<Cotizacion>('POST', obra(id, '/cotizaciones'), d),
  comparar: (id: string) => pedir<Comparacion>('GET', `/cotizaciones/${id}/comparacion`),
  comprar: (id: string, d: ElegirOferta) => pedir<Compra>('POST', `/cotizaciones/${id}/compra`, d),
  estadoOrden: (id: string) => pedir<EstadoOrden>('GET', `/cotizaciones/${id}/orden`),
  reenviarOrden: (id: string) => pedir<Compra>('POST', `/cotizaciones/${id}/orden`),
  pagar(id: string, monto: number, archivo: File | null) {
    const f = new FormData();
    f.set('monto', String(monto));
    if (archivo) f.set('archivo', archivo);
    return pedir<Pago>('POST', `/cotizaciones/${id}/pago`, f);
  },
  pagarEnLinea: (id: string, monto: number) => pedir<{ url: string }>('POST', `/cotizaciones/${id}/pago-en-linea`, { monto }),
  programarRetiro: (id: string, fecha: string) => pedir<Retiro>('PUT', `/cotizaciones/${id}/retiro`, { fecha }),
  recibir: (id: string, nota: string | null) => pedir<void>('POST', `/cotizaciones/${id}/recepcion`, { nota }),
  cancelarSolicitud: (id: string) => pedir<void>('DELETE', `/cotizaciones/${id}`),
  anularCompra: (id: string) => pedir<void>('DELETE', `/cotizaciones/${id}/compra`),
};
