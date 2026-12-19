import { useQuery } from '@tanstack/react-query';
import { empresaCompleta, faltaEnPedido, type EstadoOrden, type Comparacion, type Panel, type VistaCotizaciones, type VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { pesos } from '../../ui/formato';
import { useUsuario } from '../cuentas/sesion';

export type SolicitudVista = VistaCotizaciones['cotizaciones'][number];

/** null = cotizaciones antiguas, sin obra. */
export const claveCotizaciones = (obra: string | null) => ['cotizaciones', obra];

export const useCotizaciones = (obra: string) =>
  useQuery({ queryKey: claveCotizaciones(obra), queryFn: () => api.cotizaciones(obra) });

/** Respuestas de los proveedores. Se vuelve a preguntar mientras falte alguna. */
export const useComparacion = (c: SolicitudVista | undefined, activa = true) =>
  useQuery({
    queryKey: ['comparacion', c?.id],
    queryFn: () => api.comparar(c!.id),
    enabled: activa && c?.estado === 'enviada',
    refetchInterval: (q) => (q.state.data?.pendientes.length ? 30_000 : false),
  });

/** Qué pasó con la orden después de enviarla: aceptación, factura, pago y entrega. */
export const useOrden = (c: SolicitudVista | undefined, activa = true) =>
  useQuery({
    queryKey: ['estado-orden', c?.compra?.id],
    queryFn: () => api.estadoOrden(c!.id),
    enabled: activa && Boolean(c?.compra?.enviada),
    refetchInterval: 60_000,
  });

/** La compra partió (o siguió) con un documento: la especificación pasa a ser la primera etapa. */
export const conEspecificacion = (o: VistaObra) => o.paginas > 0 || o.estado === 'leyendo' || o.estado === 'error';

export interface Paso {
  /** Etapa en que va la compra. */
  panel: Panel;
  texto: string;
  boton: string;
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
  if (ultimo) return { texto: `${quien} informó: ${ultimo.nombre.toLowerCase()}. Confirma cuando te llegue.`, boton: 'Seguir la entrega' };
  if (compra!.pagos.length || o.pagado) return { texto: 'El pago está registrado. Ahora sigo la entrega.', boton: 'Seguir la entrega' };
  if (o.estado === 'aceptada') return { texto: `${quien} aceptó la orden. Falta su factura para pagar.`, boton: 'Ver la compra' };
  return { texto: `La orden de compra está con ${quien}. Falta que la acepte.`, boton: 'Ver la compra' };
}

/** Lo que toca hacer ahora. Sale de reglas fijas sobre los datos, sin IA. */
function siguientePaso(
  obra: VistaObra,
  completa: boolean,
  vista: VistaCotizaciones,
  ultima: SolicitudVista | undefined,
  comparacion: Comparacion | undefined,
  orden: EstadoOrden | undefined,
): Paso | null {
  if (ultima?.compra) return { panel: 'compra', ...pasoCompra(ultima, orden) };
  if (ultima) {
    const r = comparacion?.recomendacion;
    const oferta = comparacion?.ofertas.find((o) => o.id === r?.oferta);
    if (r && oferta) {
      return {
        panel: 'ofertas',
        texto: `${contar(comparacion!.ofertas.length, 'proveedor respondió', 'proveedores respondieron')}. Recomiendo ${oferta.proveedor} por ${pesos(oferta.total)} con IVA. ${r.motivos.join(' ')}`,
        boton: 'Revisar y aprobar',
      };
    }
    return {
      panel: 'ofertas',
      texto: `La solicitud está con ${contar(ultima.proveedores.length, 'proveedor', 'proveedores')}. Comparo las ofertas apenas respondan.`,
      boton: 'Ver respuestas',
    };
  }
  if (obra.estado === 'leyendo') {
    return { panel: 'especificacion', texto: `Estoy leyendo la especificación, ${contar(obra.paginas, 'página', 'páginas')}. Puede tardar unos minutos.`, boton: 'Ver el avance' };
  }
  const aprobadas = vista.partidas.filter((p) => !p.impedimento).length;
  const sinCantidad = obra.ficha.partidas.filter((p) => p.datos.cantidad.estado === 'falta').length;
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
      : `${tienes} Ya busqué proveedores: revisa a quién se envía y apruébalo.`,
    boton: faltan.length ? 'Completar el pedido' : 'Revisar y enviar',
  };
}

export function useFlujo(obra: VistaObra) {
  const { empresa } = useUsuario();
  const { data: vista } = useCotizaciones(obra.id);
  const ultima = vista?.cotizaciones.find((c) => c.estado === 'enviada');
  const { data: comparacion } = useComparacion(ultima, !ultima?.compra);
  const { data: orden } = useOrden(ultima);
  const compra = ultima?.compra;
  return {
    paso: vista ? siguientePaso(obra, empresaCompleta(empresa), vista, ultima, comparacion, orden) : null,
    hechas: {
      materiales: obra.lista.length > 0 || Boolean(vista?.partidas.some((p) => !p.impedimento)),
      especificacion: obra.avance.listaPara !== null,
      pedido: Boolean(ultima),
      ofertas: Boolean(compra),
      compra: Boolean(compra?.recibida && (compra.pagos.length || orden?.pagado)),
    } satisfies Record<Panel, boolean>,
  };
}
