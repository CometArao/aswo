import { mejorOferta, type Comparacion, type Compra, type Cotizacion, type EstadoOrden, type Panel } from '@aswo/contracts';

/** Algo que pasó y que la persona querría saber. La clave evita avisarlo dos veces. */
export interface Hecho {
  cotizacion: string;
  clave: string;
  texto: string;
  panel: Panel;
}

export interface Respuestas {
  cotizacion: Pick<Cotizacion, 'id' | 'tipo'>;
  comparacion: Comparacion;
  /** Claves ya avisadas. */
  avisados: string[];
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const dia = (f: string) => f.slice(0, 10).split('-').reverse().join('-');
const y = (lista: string[]) => new Intl.ListFormat('es').format(lista);
const manana = (hoy: string) => new Date(Date.parse(hoy) + 86_400_000).toISOString().slice(0, 10);
const NOMBRE = { rapido: 'el pedido rápido', calzada: 'la compra calzada' } as const;

/** A quién recurrir si el proveedor no cumple. */
const planB = ({ respaldo: r }: Compra) =>
  r ? ` Tu segunda opción era ${r.proveedor} por ${pesos(r.total)}${r.disponible ? '' : ': habría que pedirle de nuevo'}.` : '';
const ACEPTAR_MS = 24 * 60 * 60_000;

const entrega = (dias: number | null) =>
  dias === null ? '' : dias === 0 ? ' Entrega el mismo día.' : ` Entrega en ${dias === 1 ? '1 día' : `${dias} días`}.`;

/** Ofertas nuevas o por vencer, y pedidos que nadie respondió. Sale de reglas fijas, sin IA. */
export function hechosDeOfertas(envio: Respuestas[], hoy: string, ahora: number): Hecho[] {
  const mejor = mejorOferta(envio.map((e) => e.comparacion));
  const espera = (c: Comparacion) => c.ofertas.length > 0 || c.pendientes.some((p) => Date.parse(p.vence) > ahora);
  return envio.flatMap(({ cotizacion, comparacion, avisados }) => {
    const hecho = (clave: string, texto: string, panel: Panel = 'ofertas'): Hecho => ({
      cotizacion: cotizacion.id,
      clave,
      texto,
      panel,
    });
    if (!espera(comparacion)) {
      const queda = envio.some((e) => espera(e.comparacion));
      return [
        hecho(
          'nadie',
          `Nadie cotizó ${cotizacion.tipo ? NOMBRE[cotizacion.tipo] : 'tu pedido'} dentro del plazo. ${
            queda ? 'Sigo con los demás proveedores.' : 'Puedes volver a enviarlo desde Pedido.'
          }`,
          queda ? 'ofertas' : 'pedido',
        ),
      ];
    }
    return comparacion.ofertas.flatMap((o) => {
      if (!o.vigente) return [];
      const antes = avisados.some((a) => a.startsWith(`oferta:${o.id}:`));
      const tiene = o.faltan.length ? `No tiene: ${y(o.faltan)}.` : 'Tiene todos los materiales.';
      const hechos = [
        hecho(
          `oferta:${o.id}:${o.total}`,
          `${o.proveedor} ${antes ? 'cambió su oferta' : 'respondió'}: ${pesos(o.total)} con IVA. ${tiene}${entrega(o.dias)}${
            o.sospecha ? ` Ojo con el precio: ${o.sospecha}. Puede ser un error, confírmalo antes de aprobar.` : ''
          }`,
        ),
      ];
      const vence = o.validaHasta?.slice(0, 10);
      if (vence && o.id === mejor?.oferta.id && vence <= manana(hoy)) {
        hechos.push(hecho(`vence:${o.id}`, `La oferta de ${o.proveedor} vale hasta el ${dia(vence)}. Si te sirve, apruébala antes.`));
      }
      return hechos;
    });
  });
}

/** Con cuál conviene quedarse ahora, para cerrar el aviso de una oferta nueva. */
export function consejo(envio: Array<Pick<Respuestas, 'comparacion'>>): string | null {
  const comparaciones = envio.map((e) => e.comparacion);
  const mejor = mejorOferta(comparaciones);
  if (!mejor) return null;
  const total = comparaciones.reduce((s, c) => s + c.ofertas.filter((o) => o.vigente).length, 0);
  const faltan = comparaciones.reduce((s, c) => s + c.pendientes.length, 0);
  const pendiente = faltan ? ` ${faltan === 1 ? 'Falta 1 respuesta' : `Faltan ${faltan} respuestas`}.` : '';
  if (mejor.oferta.sospecha) return `No apruebes todavía: confirma el precio con ${mejor.oferta.proveedor}.${pendiente}`;
  return total === 1
    ? `Es la única oferta por ahora.${pendiente}`
    : `Te recomiendo ${mejor.oferta.proveedor} por ${pesos(mejor.oferta.total)}.${pendiente}`;
}

/** Lo que pasó con la orden después de comprar. */
export function hechosDeCompra(
  c: Pick<Cotizacion, 'id' | 'fecha' | 'pago'> & { compra: Compra; direccion?: string | null },
  orden: EstadoOrden,
  hoy: string,
  ahora: number,
): Hecho[] {
  const quien = c.compra.oferta.proveedor;
  const hecho = (clave: string, texto: string): Hecho => ({
    cotizacion: c.id,
    clave: `${c.compra.id}:${clave}`,
    texto,
    panel: 'compra',
  });
  if (orden.estado === 'rechazada') {
    const motivo = orden.motivo ? ` Motivo: ${orden.motivo.replace(/\.$/, '')}.` : '';
    return [hecho('rechazada', `${quien} rechazó la orden.${motivo} Anúlala para elegir otra oferta.${planB(c.compra)}`)];
  }
  const hechos: Hecho[] = [];
  if (orden.estado === 'enviada' && c.compra.enviada && ahora - Date.parse(c.compra.enviada) > ACEPTAR_MS) {
    hechos.push(hecho('sin-aceptar', `${quien} lleva más de un día sin aceptar la orden. Llámalo.${planB(c.compra)}`));
  }
  if (orden.factura) {
    const pago = orden.porPagar
      ? ` Toca pagar ${pesos(orden.porPagar.monto)}.`
      : c.pago === 'credito'
        ? ` Es a crédito: no tienes que pagar ahora. ${
            c.direccion === null ? 'Elige en la compra qué día los retiras.' : 'Cuando tengas los materiales, confírmalo en la compra.'
          }`
        : '';
    hechos.push(hecho(`factura:${orden.factura}`, `${quien} subió la factura ${orden.factura}.${pago}`));
  } else if (orden.estado === 'aceptada') {
    hechos.push(hecho('aceptada', `${quien} aceptó la orden de compra. Falta su factura.`));
  }
  if (orden.porPagar && c.pago !== 'credito' && orden.alertaCuenta) {
    hechos.push(hecho(`cuenta:${orden.alertaCuenta}`, `${orden.alertaCuenta} No transfieras sin llamar antes a ${quien}.`));
  }
  if (orden.pagado) hechos.push(hecho(`pagado:${orden.pagado}`, `${quien} confirmó que recibió ${pesos(orden.pagado)}.`));
  for (const h of orden.entrega ?? []) {
    hechos.push(hecho(`entrega:${h.nombre}`, `${quien} informó: ${h.nombre.toLowerCase()}.${h.nota ? ` ${h.nota}` : ''}`));
  }
  if (c.compra.retiro?.fecha === hoy) {
    hechos.push(hecho(`retiro:${hoy}`, `Hoy retiras el pedido en ${quien}. El código que debes mostrar está en la compra.`));
  }
  if (!c.compra.retiro && c.fecha && c.fecha >= hoy && c.fecha <= manana(hoy) && orden.estado === 'aceptada' && !orden.entrega?.length) {
    const cuando = c.fecha === hoy ? 'hoy' : 'mañana';
    hechos.push(
      hecho(
        `por-llegar:${cuando}`,
        `El pedido es para ${cuando} y ${quien} todavía no informa la entrega. Llámalo para confirmar.${planB(c.compra)}`,
      ),
    );
  }
  if (c.fecha && c.fecha < hoy && orden.estado === 'aceptada') {
    hechos.push(
      hecho('atraso', `El pedido era para el ${dia(c.fecha)} y no está confirmado que llegó. Si no ha llegado, llama a ${quien}.${planB(c.compra)}`),
    );
  }
  return hechos;
}
