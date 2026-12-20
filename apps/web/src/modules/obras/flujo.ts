import { queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import {
  empresaCompleta,
  faltaEnPedido,
  mejorOferta,
  pideObraCompleta,
  ultimoEnvio,
  type Comparacion,
  type EstadoOrden,
  type Panel,
  type VistaCotizaciones,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, pesos } from '../../ui/formato';
import { useUsuario } from '../cuentas/sesion';

export type SolicitudVista = VistaCotizaciones['cotizaciones'][number];

/** null = cotizaciones antiguas, sin obra. */
export const claveCotizaciones = (obra: string | null) => ['cotizaciones', obra];

export const useCotizaciones = (obra: string) =>
  useQuery({ queryKey: claveCotizaciones(obra), queryFn: () => api.cotizaciones(obra) });

/** Respuestas de los proveedores. Se vuelve a preguntar mientras falte alguna. */
const respuestas = (c: SolicitudVista, activa: boolean) =>
  queryOptions({
    queryKey: ['comparacion', c.id],
    queryFn: () => api.comparar(c.id),
    enabled: activa && c.estado === 'enviada',
    refetchInterval: (q) => (!c.compra && q.state.data?.pendientes.length ? 30_000 : false),
  });
export const useComparacion = (c: SolicitudVista, activa = true) => useQuery(respuestas(c, activa));

/** Qué pasó con la orden después de enviarla: aceptación, factura, pago y entrega. */
export const useOrden = (c: SolicitudVista | undefined, activa = true) =>
  useQuery({
    queryKey: ['estado-orden', c?.compra?.id],
    queryFn: () => api.estadoOrden(c!.id),
    enabled: activa && Boolean(c?.compra?.enviada),
    // Mientras el proveedor no acepta o no sube la factura, se pregunta seguido para verlo al tiro.
    refetchInterval: (q) => {
      const o = q.state.data;
      const esperando = !o || o.estado === 'enviada' || (o.estado === 'aceptada' && !o.factura) || o.enLinea === 'abierto';
      return esperando ? 4_000 : 60_000;
    },
  });

/** La compra partió (o siguió) con un documento: la especificación pasa a ser la primera etapa. */
export const conEspecificacion = (o: VistaObra) =>
  o.paginas > 0 || o.estado === 'leyendo' || o.estado === 'error' || Boolean(o.planos) || Boolean(o.itemizado) || Boolean(o.licitacion);

export interface Paso {
  /** Etapa en que va la compra. */
  panel: Panel;
  texto: string;
  boton: string;
  /** El pedido está completo: se abre directo la recomendación. */
  recomendar?: boolean;
  /** Se responde con un botón en la conversación. */
  faltaPago?: boolean;
}

/** Dónde está la persona: un panel y, en Pedido, si ya ve la recomendación. */
export interface Lugar {
  panel: Panel;
  recomendar: boolean;
}

const y = (lista: string[]) => new Intl.ListFormat('es').format(lista);
const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function pasoCompra(c: SolicitudVista, o: EstadoOrden | undefined): Omit<Paso, 'panel'> {
  const { compra } = c;
  const quien = compra!.oferta.proveedor;
  if (!compra!.enviada) return { texto: 'No sabemos si el proveedor recibió la orden. Reenviarla no la duplica.', boton: 'Revisar la orden' };
  if (!o) return { texto: `La orden de compra está con ${quien}.`, boton: 'Ver la compra' };
  if (o.estado === 'rechazada') return { texto: `${quien} rechazó la orden. Anúlala para elegir otra oferta.`, boton: 'Revisar la orden' };
  if (o.porPagar) return { texto: `Llegó la factura ${o.factura ?? ''} de ${quien}. Toca pagar ${pesos(o.porPagar.monto)}.`, boton: 'Ver cómo pagar' };
  if (compra!.recibida) return { texto: `Compra terminada: recibiste el pedido de ${quien}.`, boton: 'Ver el resumen' };
  const ultimo = o.entrega?.at(-1);
  const cierre = c.direccion ? 'Confirma cuando te llegue.'
    : compra!.retiro ? `Lo retiras el ${dia(compra!.retiro.fecha)}: muestra tu código en la tienda.` : 'Elige qué día lo retiras.';
  if (ultimo && o.factura) return { texto: `${quien} informó: ${ultimo.nombre.toLowerCase()}. ${cierre}`, boton: 'Seguir la entrega' };
  if ((o.pagos ?? compra!.pagos).length || o.pagado)
    return c.direccion || o.porPagar
      ? { texto: 'El pago está registrado. Ahora sigo la entrega.', boton: 'Seguir la entrega' }
      : { texto: `El pago está registrado. ${cierre}`, boton: 'Ver el retiro' };
  if (o.factura && c.pago === 'credito') return { texto: `Llegó la factura ${o.factura}. Es a crédito: no pagas ahora. ${cierre}`, boton: 'Ver la compra' };
  if (o.estado === 'aceptada') return { texto: `${quien} aceptó la orden. Falta su factura${c.pago === 'credito' ? '' : ' para pagar'}.`, boton: 'Ver la compra' };
  return { texto: `La orden de compra está con ${quien}. Falta que la acepte.`, boton: 'Ver la compra' };
}

/** Lo que toca hacer ahora. Sale de reglas fijas sobre los datos, sin IA. */
function siguientePaso(
  obra: VistaObra,
  completa: boolean,
  vista: VistaCotizaciones,
  envio: SolicitudVista[],
  comparaciones: Comparacion[],
  orden: EstadoOrden | undefined,
): Paso | null {
  const comprada = envio.find((c) => c.compra);
  if (comprada) return { panel: 'compra', ...pasoCompra(comprada, orden) };
  if (envio.length) {
    const mejor = mejorOferta(comparaciones);
    if (mejor) {
      const { oferta, motivos } = mejor;
      const respondieron = comparaciones.reduce((s, c) => s + c.ofertas.length, 0);
      return {
        panel: 'ofertas',
        texto: `${contar(respondieron, 'proveedor respondió', 'proveedores respondieron')}. ${
          oferta.sospecha
            ? `El precio de ${oferta.proveedor} puede ser un error: ${oferta.sospecha}. Confírmalo antes de aprobar.`
            : `Recomiendo ${oferta.proveedor} por ${pesos(oferta.total)} con IVA. ${motivos.join(' ')}`
        }`,
        boton: 'Revisar y aprobar',
      };
    }
    return {
      panel: 'ofertas',
      texto: `Tu pedido está con ${contar(
        envio.reduce((s, c) => s + c.proveedores.length, 0),
        'proveedor',
        'proveedores',
      )}. Comparo las ofertas apenas respondan.`,
      boton: 'Ver respuestas',
    };
  }
  if (obra.estado === 'leyendo') {
    return { panel: 'especificacion', texto: `Estoy leyendo la especificación, ${contar(obra.paginas, 'página', 'páginas')}. Puede tardar unos minutos.`, boton: 'Ver el avance' };
  }
  const aprobadas = vista.partidas.filter((p) => !p.impedimento).length;
  const sinCantidad = obra.ficha.partidas.filter((p) => p.datos.cantidad.estado === 'falta').length;
  if (!obra.lista.length && !aprobadas && obra.planos?.materiales.length) {
    const medidas = obra.planos.partidas.filter((p) => p.cantidad !== null).length;
    return {
      panel: 'especificacion',
      texto: `Medí los planos: ${contar(medidas, 'partida', 'partidas')} y ${contar(obra.planos.materiales.length, 'material', 'materiales')} con ${obra.planos.margen * 100} % de margen. Revísalos y pásalos a la lista.`,
      boton: 'Revisar la cubicación',
    };
  }
  const especificados = obra.especificados?.materiales.length ?? 0;
  if (!obra.lista.length && !aprobadas && especificados) {
    const faltan = obra.especificados!.pendientes.length;
    return {
      panel: 'especificacion',
      texto: `Calculé ${contar(especificados, 'material', 'materiales')} de la especificación${
        faltan ? `; faltan datos en ${contar(faltan, 'partida', 'partidas')}` : ''
      }. Revísalos y pásalos a la lista.`,
      boton: 'Revisar los materiales',
    };
  }
  if (!obra.ficha.partidas.length && !obra.lista.length && obra.licitacion) {
    return {
      panel: 'especificacion',
      texto: `${pideObraCompleta(obra.licitacion) ? 'La licitación pide la obra completa en un solo ítem. ' : ''}Sube su especificación técnica, el itemizado y los planos para armar la lista.`,
      boton: 'Subir los archivos',
    };
  }
  if (!obra.lista.length && !aprobadas) {
    return obra.ficha.partidas.length
      ? {
          panel: 'especificacion',
          texto: `Encontré ${contar(obra.ficha.partidas.length, 'partida', 'partidas')} con materiales. ${
            sinCantidad
              ? `De ${sinCantidad === 1 ? 'una' : sinCantidad} el documento no dice la cantidad: complétalas al lado, o elige los materiales tú.`
              : 'Revísalas y aprueba las cantidades, o elige los materiales tú.'
          }`,
          boton: 'Revisar la especificación',
        }
      : null;
  }
  const faltan = [...faltaEnPedido(obra.pedido), completa ? '' : 'los datos de tu empresa'].filter(Boolean);
  const tienes = obra.lista.length
    ? `Tienes ${contar(obra.lista.length, 'material', 'materiales')} en la lista.`
    : `Tienes ${contar(aprobadas, 'partida lista', 'partidas listas')} para cotizar.`;
  return {
    panel: 'pedido',
    texto: faltan.length
      ? `${tienes} Para cotizar falta ${y(faltan)}. Puedes decírmelo aquí o completarlo al lado.`
      : `${tienes} Confirma la ubicación, la fecha y el pago, y te recomiendo cómo pedirlo.`,
    boton: faltan.length ? 'Completar el pedido' : 'Ver la recomendación',
    recomendar: !faltan.length,
    faltaPago: !obra.pedido.pago,
  };
}

export function useFlujo(obra: VistaObra) {
  const { empresa } = useUsuario();
  const { data: vista } = useCotizaciones(obra.id);
  const envio = ultimoEnvio(vista?.cotizaciones ?? []);
  const comprada = envio.find((c) => c.compra);
  const comparaciones = useQueries({ queries: envio.map((c) => respuestas(c, !comprada)) }).flatMap((q) => q.data ?? []);
  const { data: orden } = useOrden(comprada);
  const compra = comprada?.compra;
  return {
    paso: vista ? siguientePaso(obra, empresaCompleta(empresa), vista, envio, comparaciones, orden) : null,
    hechas: {
      materiales: obra.lista.length > 0 || Boolean(vista?.partidas.some((p) => !p.impedimento)),
      especificacion: obra.avance.listaPara !== null,
      pedido: envio.length > 0,
      ofertas: Boolean(compra),
      compra: Boolean(compra?.recibida && (comprada?.pago === 'credito' || (orden?.pagos ?? compra.pagos).length || orden?.pagado)),
    } satisfies Record<Panel, boolean>,
  };
}
