import { z } from 'zod';
import type { Comparacion, EstadoOrden, PrecioLista, Proveedor } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import {
  EnvioIncierto,
  type Archivo,
  type Aswo,
  type Enviada,
  type ProveedorAutomatico,
  type Solicitud,
} from '../application/cotizaciones.ts';

const ESPERA_MS = 30_000;
const URL_ASWO = 'https://api.aswo.cl/api/partner/v1';

const Proveedores = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    sectors: z.array(z.string()),
    delivery_regions: z.array(z.string()),
    offers_delivery: z.boolean(),
    offers_credit: z.boolean().optional(),
    min_order_amount: z.number().nullish(),
    is_sandbox: z.boolean(),
    can_send: z.boolean(),
  }),
);

const Automaticas = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    sectors: z.array(z.string()),
    delivery_regions: z.array(z.string()),
    offers_delivery: z.boolean(),
    offers_credit: z.boolean(),
    min_order_amount: z.number().nullable(),
    is_sandbox: z.boolean(),
    reachable: z.boolean(),
    can_send: z.boolean(),
    branches: z.array(
      z.object({ address: z.string().nullable(), lat: z.number().nullable(), lng: z.number().nullable() }),
    ),
  }),
);

const Precios = z.object({
  offers: z.array(
    z.object({
      store_id: z.string(),
      lines: z.array(z.unknown()),
      missing: z.array(z.string()),
      total: z.number(),
    }),
  ),
});

const Creada = z.object({
  budget_id: z.uuid(),
  requests: z.array(z.object({ store_id: z.string(), share_url: z.string().nullish() })),
});
const Propio = z.object({ id: z.uuid(), email: z.string().nullable() });
/** Lo que ASWO acepta como teléfono. */
const TELEFONO = /^\+?[\d\s()-]{8,20}$/;

const Cuadro = z.object({
  offers: z.array(
    z.object({
      store_request_id: z.string(),
      supplier_name: z.string(),
      is_sandbox: z.boolean(),
      net: z.number(),
      tax: z.number(),
      total: z.number(),
      missing_items: z.array(z.string()),
      estimated_days: z.number().nullable(),
      deposit_pct: z.number().nullable(),
      terms: z.string().nullable(),
      valid_until: z.string().nullable(),
      quote_is_valid: z.boolean(),
    }),
  ),
  pending: z.array(z.object({ supplier_name: z.string(), expires_at: z.string(), opened_at: z.string().nullish() })),
  items: z.array(
    z.object({
      product_name: z.string(),
      quantity: z.number(),
      unit: z.string(),
      quotes: z.array(
        z.object({
          store_request_id: z.string(),
          unit_price: z.number(),
          available: z.boolean(),
          alternative: z.string().nullable(),
        }),
      ),
    }),
  ),
  best: z.object({ cheapest_complete: z.string().nullable(), fastest_complete: z.string().nullable() }),
  savings_vs_most_expensive: z.number().nullable(),
});

const Pedido = z.object({
  order: z
    .object({
      purchase_order: z
        .object({ status: z.enum(['submitted', 'accepted', 'rejected']).nullable(), reject_reason: z.string().nullable() })
        .nullable(),
      invoice: z.object({ number: z.string() }).nullable(),
      status: z.string(),
      payment_released: z.boolean(),
      is_credit: z.boolean(),
      total: z.number(),
      deposit_amount: z.number(),
      balance_amount: z.number(),
      paid_amount: z.number(),
      payments: z.array(z.object({ status: z.string() })),
    })
    .nullable(),
  bank_details: z.record(z.string(), z.unknown()).nullable(),
});
type PedidoAswo = NonNullable<z.infer<typeof Pedido>['order']>;

const Avance = z
  .object({
    milestones: z.array(z.object({ label: z.string(), occurred_at: z.string(), note: z.string().nullable() })),
  })
  .nullable();

const CUENTA = {
  bank: 'Banco',
  account_type: 'Tipo de cuenta',
  account_number: 'Número de cuenta',
  holder_name: 'Titular',
  holder_tax_id: 'RUT',
  email: 'Correo',
};

/** Qué toca pagar según ASWO. Un pago por confirmar no se pide otra vez. */
function porPagar(o: PedidoAswo | null): EstadoOrden['porPagar'] {
  if (!o?.payment_released || !['awaiting_payment', 'deposit_paid'].includes(o.status)) return null;
  if (o.payments.some((p) => p.status === 'pending')) return null;
  if (o.status === 'deposit_paid') return { tipo: 'saldo', monto: o.balance_amount };
  return o.deposit_amount > 0 && !o.is_credit
    ? { tipo: 'anticipo', monto: o.deposit_amount }
    : { tipo: 'total', monto: o.total };
}

/** Cómo debe cotizar el proveedor según el tipo de pedido. */
const NOTA_TIPO = {
  rapido: 'Pedido rápido: cotiza lo que tengas en stock, con la entrega más pronta.',
  calzada: 'Compra calzada: puedes cotizar a pedido. Confirma el producto exacto y el plazo.',
};
const ESTADOS = { submitted: 'enviada', accepted: 'aceptada', rejected: 'rechazada' } as const;

const MOTIVOS: Record<number, string> = {
  401: 'La clave de ASWO no es válida o venció.',
  404: 'ASWO no encontró lo pedido, o su API de integraciones está apagada.',
  429: 'Se alcanzó el límite de consultas a ASWO. Intenta en un minuto.',
};

const fallo = (mensaje: string) => new ErrorNegocio('servicio_externo', mensaje);

/** 404: no existe, o esta versión de ASWO no tiene esa función. */
class NoEsta extends ErrorNegocio {
  constructor() {
    super('servicio_externo', MOTIVOS[404]!);
  }
}
/** Se cayó o no contestó. Una consulta se puede repetir; un envío no. */
class SinRespuesta extends ErrorNegocio {
  constructor() {
    super('servicio_externo', 'ASWO no responde en este momento. Lo que ya enviaste sigue en pie. Intenta de nuevo en unos minutos.');
  }
}
const REINTENTO_MS = 700;
/** Si ya hizo esperar tanto, no se le hace esperar otra vez a la persona. */
const LENTO_MS = 5_000;

const siEsta = <T>(pedido: Promise<T>): Promise<T | null> =>
  pedido.catch((e: unknown) => {
    if (e instanceof NoEsta) return null;
    throw e;
  });

/** Adaptador de la API de integraciones de ASWO. La clave vive solo en el servidor. */
export class AswoPartner implements Aswo {
  readonly #clave: string | undefined;
  readonly #url: string;
  /** De quién es cada enlace ya verificado: no cambia, y la página de la ferretería pregunta seguido. */
  readonly #tokens = new Map<string, string>();

  constructor(config: { clave: string | undefined; url?: string | undefined }) {
    this.#clave = config.clave;
    this.#url = (config.url || URL_ASWO).replace(/\/+$/, '');
  }

  async proveedores(): Promise<Proveedor[]> {
    // Los proveedores propios son de la cuenta dueña de la clave, no de cada empresa registrada aquí.
    const lista = await this.#pedir('GET', '/suppliers?includeOwn=false&limit=100', Proveedores);
    return lista
      .filter((p) => p.can_send)
      .map((p) => ({
        id: p.id,
        nombre: p.name,
        rubros: p.sectors,
        zonas: p.delivery_regions,
        despacha: p.offers_delivery,
        practica: p.is_sandbox,
        origen: 'aswo' as const,
        confianza: 'validado' as const,
        ...(p.offers_credit === undefined ? {} : { credito: p.offers_credit }),
        minimo: p.min_order_amount ?? null,
      }));
  }

  async automaticas(): Promise<ProveedorAutomatico[]> {
    const lista = await this.#pedir('GET', '/suppliers/automatic', Automaticas);
    return lista
      .filter((p) => p.can_send && p.reachable)
      .map((p) => ({
        id: p.id,
        nombre: p.name,
        rubros: p.sectors,
        zonas: p.delivery_regions,
        despacha: p.offers_delivery,
        practica: p.is_sandbox,
        origen: 'automatica' as const,
        confianza: 'validado' as const,
        credito: p.offers_credit,
        minimo: p.min_order_amount,
        sucursales: p.branches.flatMap((b) =>
          b.lat === null || b.lng === null ? [] : [{ lat: b.lat, lon: b.lng, direccion: b.address }],
        ),
      }));
  }

  async precioLista(items: Array<{ nombre: string; cantidad: number; unidad: string }>): Promise<Map<string, PrecioLista>> {
    const r = await this.#pedir('POST', '/catalog/quote', Precios, {
      items: items.map((i) => ({ name: i.nombre.slice(0, 200), quantity: i.cantidad, unit: i.unidad.slice(0, 20) })),
    });
    return new Map(
      r.offers.map((o) => [
        o.store_id,
        { total: o.total, cubiertos: o.lines.length, pedidos: items.length, faltan: o.missing },
      ]),
    );
  }

  async soloPractica(): Promise<boolean> {
    return (await this.#pedir('GET', '/me', z.object({ sandbox_only: z.boolean() }))).sandbox_only;
  }

  /** Lo deja como proveedor propio de la cuenta de ASWO; si ya estaba con ese correo, usa ese. */
  async registrar(p: { nombre: string; correo: string; telefono: string | null }): Promise<string> {
    const propios = await this.#pedir('GET', '/my-suppliers', z.array(Propio));
    const ya = propios.find((x) => x.email?.toLowerCase() === p.correo);
    if (ya) return ya.id;
    const telefono = p.telefono && TELEFONO.test(p.telefono) ? { phone: p.telefono } : {};
    return (await this.#pedir('POST', '/my-suppliers', Propio, { name: p.nombre, email: p.correo, ...telefono })).id;
  }

  async pedir(s: Solicitud): Promise<Enviada> {
    const r = await this.#pedir('POST', '/requests', Creada, {
      projectName: s.obra.slice(0, 160),
      items: s.items.map((i) => ({
        name: i.nombre.slice(0, 200),
        unit: i.unidad.slice(0, 20),
        // ASWO acepta hasta tres decimales.
        quantity: Math.max(0.001, Math.round(i.cantidad * 1000) / 1000),
        specNote: i.nota.slice(0, 1000),
      })),
      recipients: s.proveedores.map((storeId) => ({ storeId })),
      needsDelivery: s.direccion !== null,
      ...(s.direccion ? { deliveryAddress: s.direccion } : {}),
      ...(s.fecha ? { requiredBy: s.fecha } : {}),
      notes: [NOTA_TIPO[s.tipo], s.notas].filter(Boolean).join('\n'),
      paymentPreference: s.pago === 'credito' ? 'credit' : 'cash',
      responseHours: s.horas,
    });
    return { id: r.budget_id, enlaces: new Map(r.requests.map((x) => [x.store_id, x.share_url ?? null])) };
  }

  async comparar(aswoId: string): Promise<Omit<Comparacion, 'recomendacion'>> {
    const c = await this.#pedir('GET', `/requests/${aswoId}/comparison`, Cuadro);
    return {
      ofertas: c.offers.map((o) => ({
        id: o.store_request_id,
        proveedor: o.supplier_name,
        practica: o.is_sandbox,
        neto: o.net,
        iva: o.tax,
        total: o.total,
        faltan: o.missing_items,
        dias: o.estimated_days,
        anticipo: o.deposit_pct,
        condiciones: o.terms,
        validaHasta: o.valid_until,
        vigente: o.quote_is_valid,
      })),
      pendientes: c.pending.map((p) => ({
        proveedor: p.supplier_name,
        vence: p.expires_at,
        vista: Boolean(p.opened_at),
      })),
      items: c.items.map((i) => ({
        nombre: i.product_name,
        cantidad: i.quantity,
        unidad: i.unit,
        precios: i.quotes.map((q) => ({
          oferta: q.store_request_id,
          precio: q.available ? q.unit_price : null,
          alternativa: q.alternative,
        })),
      })),
      masBarata: c.best.cheapest_complete,
      masRapida: c.best.fastest_complete,
      ahorro: c.savings_vs_most_expensive,
    };
  }

  async ordenar(aswoId: string, o: Parameters<Aswo['ordenar']>[1]): Promise<void> {
    const f = new FormData();
    f.set('poNumber', o.numero);
    f.set('expectedTotal', String(o.total));
    f.set('file', new Blob([Uint8Array.from(o.pdf)], { type: 'application/pdf' }), `orden-${o.numero}.pdf`);
    await this.#pedir('POST', `/requests/${aswoId}/recipients/${o.oferta}/purchase-order`, z.unknown(), f);
  }

  async estadoOrden(aswoId: string): Promise<EstadoOrden> {
    const [{ order, bank_details: cuenta }, avance] = await Promise.all([
      this.#pedir('GET', `/requests/${aswoId}`, Pedido),
      siEsta(this.#pedir('GET', `/requests/${aswoId}/fulfillment`, Avance)),
    ]);
    const oc = order?.purchase_order;
    return {
      estado: oc?.status ? ESTADOS[oc.status] : 'sin_orden',
      motivo: oc?.reject_reason ?? null,
      factura: order?.invoice?.number ?? null,
      porPagar: porPagar(order),
      pagado: order?.paid_amount ?? 0,
      banco: Object.entries(CUENTA).flatMap(([clave, nombre]) => {
        const valor = cuenta?.[clave];
        return typeof valor === 'string' && valor.trim() ? [{ nombre, valor }] : [];
      }),
      entrega: avance?.milestones.map((m) => ({ nombre: m.label, fecha: m.occurred_at, nota: m.note })) ?? null,
    };
  }

  async informarPago(aswoId: string, monto: number, comprobante: Archivo | null): Promise<boolean> {
    const f = new FormData();
    f.set('expectedAmount', String(monto));
    if (comprobante) {
      const { datos, tipo, nombre } = comprobante;
      f.set('file', new Blob([Uint8Array.from(datos)], { type: tipo }), nombre);
    }
    return (await siEsta(this.#pedir('POST', `/requests/${aswoId}/payment`, z.object({}), f))) !== null;
  }

  async informarRecepcion(aswoId: string, nota: string | null): Promise<boolean> {
    const cuerpo = nota ? { note: nota } : {};
    return (await siEsta(this.#pedir('POST', `/requests/${aswoId}/receipt`, z.object({}), cuerpo))) !== null;
  }

  async solicitudDe(token: string): Promise<string | null> {
    const ya = this.#tokens.get(token);
    if (ya) return ya;
    let r: Response;
    try {
      r = await fetch(`${this.#url.replace(/\/partner\/v1$/, '')}/store-requests/public/${token}/fulfillment`, {
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch {
      throw new SinRespuesta();
    }
    if (r.status >= 500 || r.status === 429) throw new SinRespuesta();
    const leido = z.object({ data: z.object({ store_request_id: z.string() }) }).safeParse(await r.json().catch(() => null));
    if (!r.ok || !leido.success) return null;
    const id = leido.data.data.store_request_id;
    this.#tokens.set(token, id);
    return id;
  }

  async anularOrden(aswoId: string): Promise<void> {
    await this.#pedir('POST', `/requests/${aswoId}/undo-acceptance`, z.unknown());
  }

  async cancelar(aswoId: string): Promise<void> {
    await this.#pedir('POST', `/requests/${aswoId}/cancel`, z.unknown());
  }

  async #pedir<T>(metodo: 'GET' | 'POST', ruta: string, formato: z.ZodType<T>, cuerpo?: object | FormData): Promise<T> {
    const inicio = Date.now();
    try {
      return await this.#llamar(metodo, ruta, formato, cuerpo);
    } catch (e) {
      if (!(e instanceof SinRespuesta) || Date.now() - inicio > LENTO_MS) throw e;
      await new Promise((ok) => setTimeout(ok, REINTENTO_MS));
      return this.#llamar(metodo, ruta, formato, cuerpo);
    }
  }

  async #llamar<T>(metodo: 'GET' | 'POST', ruta: string, formato: z.ZodType<T>, cuerpo?: object | FormData): Promise<T> {
    if (!this.#clave) throw fallo('Falta configurar ASWO_API_KEY en el servidor.');
    // Un POST sin respuesta clara pudo haberse enviado igual.
    const incierto = (mensaje: string) => (metodo === 'POST' ? new EnvioIncierto(mensaje) : fallo(mensaje));
    const archivo = cuerpo instanceof FormData;
    let r: Response;
    let datos: unknown;
    try {
      r = await fetch(this.#url + ruta, {
        method: metodo,
        headers: { 'x-api-key': this.#clave, ...(cuerpo && !archivo ? { 'content-type': 'application/json' } : {}) },
        ...(cuerpo ? { body: archivo ? cuerpo : JSON.stringify(cuerpo) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      datos = await r.json().catch(() => null);
    } catch {
      throw metodo === 'GET' ? new SinRespuesta() : incierto('No se pudo conectar con ASWO. Intenta de nuevo.');
    }
    if (r.status >= 500) throw metodo === 'GET' ? new SinRespuesta() : incierto('ASWO no está respondiendo. Intenta de nuevo.');
    if (r.status === 404) throw new NoEsta();
    if (!r.ok) {
      // Las reglas de negocio de ASWO vienen como texto; las de formato, como lista técnica.
      const m = z.object({ message: z.string() }).safeParse(datos);
      throw fallo(MOTIVOS[r.status] ?? (m.success ? `ASWO respondió: ${m.data.message}` : 'ASWO rechazó los datos.'));
    }
    const ok = z.object({ data: formato }).safeParse(datos);
    if (!ok.success) throw incierto('ASWO respondió algo que no se pudo leer.');
    return ok.data.data;
  }
}
