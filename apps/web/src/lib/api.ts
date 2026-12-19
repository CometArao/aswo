import type {
  AceptarInvitacion,
  AprobarCubicacion,
  BuscarProductos,
  CambioPedido,
  Comparacion,
  Compra,
  Cotizacion,
  DatoPersona,
  DatosEmpresa,
  Decision,
  ElegirOferta,
  EstadoOrden,
  Equipo,
  Ingreso,
  LineaLista,
  MaterialesPartida,
  NuevaPartida,
  Pago,
  PedirCotizacion,
  Producto,
  PropuestaEnvio,
  Registro,
  PortadaCatalogo,
  ResultadoCatalogo,
  ResumenObra,
  Usuario,
  VistaCotizaciones,
  VistaObra,
} from '@aswo/contracts';

export class ErrorApi extends Error {
  readonly estado: number;

  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

async function pedir<T>(metodo: string, ruta: string, cuerpo?: object): Promise<T> {
  const esFormulario = cuerpo instanceof FormData;
  let r: Response;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo,
      ...(cuerpo && !esFormulario ? { headers: { 'content-type': 'application/json' } } : {}),
      ...(cuerpo ? { body: esFormulario ? cuerpo : JSON.stringify(cuerpo) } : {}),
    });
  } catch {
    throw new ErrorApi(0, 'Sin conexión. Revisa tu internet e intenta de nuevo.');
  }
  if (r.status === 204) return undefined as T;
  const datos = await r.json().catch(() => null);
  if (r.ok) return datos as T;
  if (r.status === 413) throw new ErrorApi(413, 'El archivo pesa más de 20 MB.');
  // Los 500 traen un texto técnico en inglés que no ayuda a la persona.
  const mensaje = r.status !== 500 && typeof datos?.message === 'string' ? datos.message : null;
  throw new ErrorApi(r.status, mensaje ?? 'Algo falló. Intenta de nuevo.');
}

const obra = (id: string, resto = '') => `/obras/${id}${resto}`;

export const api = {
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
  guardarDato: (id: string, d: DatoPersona) => pedir<VistaObra>('PUT', obra(id, '/datos'), d),
  sumarPartida: (id: string, d: NuevaPartida) => pedir<VistaObra>('POST', obra(id, '/partidas'), d),
  guardarEnLista: (id: string, lineas: LineaLista[]) => pedir<VistaObra>('PUT', obra(id, '/lista'), { lineas }),
  guardarPedido: (id: string, d: CambioPedido) => pedir<VistaObra>('PUT', obra(id, '/pedido'), d),
  quitarDeLista: (id: string, clave: string) => pedir<VistaObra>('DELETE', obra(id, `/lista/${clave}`)),
  aprobarDiseno: (id: string, partida: string) => pedir<VistaObra>('POST', obra(id, '/disenos'), { partida }),
  guardarMateriales: (id: string, d: MaterialesPartida) => pedir<VistaObra>('PUT', obra(id, '/materiales'), d),
  aprobarCubicacion: (id: string, d: AprobarCubicacion) =>
    pedir<VistaObra>('POST', obra(id, '/cubicaciones/aprobacion'), d),
  conversar: (id: string, mensaje: string) => pedir<VistaObra>('POST', obra(id, '/mensajes'), { mensaje }),
  responder: (id: string, propuesta: string, d: Decision) =>
    pedir<VistaObra>('POST', obra(id, `/propuestas/${propuesta}/respuesta`), d),

  catalogo: (f: BuscarProductos) =>
    pedir<ResultadoCatalogo>(
      'GET',
      `/catalogo?${new URLSearchParams(Object.entries(f).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))}`,
    ),
  portadaCatalogo: () => pedir<PortadaCatalogo>('GET', '/catalogo/portada'),
  productosPorId: (ids: number[]) =>
    pedir<Producto[]>('GET', `/catalogo/por-id?${new URLSearchParams({ ids: ids.join(',') })}`),
  armarEnvio: (
    comuna: string,
    despacho: boolean,
    extra?: { lat?: number; lon?: number; tipo?: 'rapido' | 'calzada'; obra?: string; pago?: 'contado' | 'credito' },
  ) =>
    pedir<PropuestaEnvio>(
      'GET',
      `/envio?${new URLSearchParams({
        comuna,
        despacho: String(despacho),
        ...(extra?.lat !== undefined && extra?.lon !== undefined
          ? { lat: String(extra.lat), lon: String(extra.lon) }
          : {}),
        ...(extra?.tipo ? { tipo: extra.tipo } : {}),
        ...(extra?.obra ? { obra: extra.obra } : {}),
        ...(extra?.pago ? { pago: extra.pago } : {}),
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
  recibir: (id: string, nota: string | null) => pedir<void>('POST', `/cotizaciones/${id}/recepcion`, { nota }),
  cancelarSolicitud: (id: string) => pedir<void>('DELETE', `/cotizaciones/${id}`),
  anularCompra: (id: string) => pedir<void>('DELETE', `/cotizaciones/${id}/compra`),
};
