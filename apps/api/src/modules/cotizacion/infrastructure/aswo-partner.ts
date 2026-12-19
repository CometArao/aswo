import { z } from 'zod';
import type { Comparacion, EstadoOrden, Proveedor } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { EnvioIncierto, type Aswo, type Enviada, type Solicitud } from '../application/cotizaciones.ts';

const ESPERA_MS = 30_000;
const URL_ASWO = 'https://api.aswo.cl/api/partner/v1';

const Proveedores = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    sectors: z.array(z.string()),
    delivery_regions: z.array(z.string()),
    offers_delivery: z.boolean(),
    is_sandbox: z.boolean(),
    can_send: z.boolean(),
  }),
);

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
  pending: z.array(z.object({ supplier_name: z.string(), expires_at: z.string() })),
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
    })
    .nullable(),
});
const ESTADOS = { submitted: 'enviada', accepted: 'aceptada', rejected: 'rechazada' } as const;

const MOTIVOS: Record<number, string> = {
  401: 'La clave de ASWO no es válida o venció.',
  404: 'ASWO no encontró lo pedido, o su API de integraciones está apagada.',
  429: 'Se alcanzó el límite de consultas a ASWO. Intenta en un minuto.',
};

const fallo = (mensaje: string) => new ErrorNegocio('servicio_externo', mensaje);

/** Adaptador de la API de integraciones de ASWO. La clave vive solo en el servidor. */
export class AswoPartner implements Aswo {
  readonly #clave: string | undefined;
  readonly #url: string;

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
      }));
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
      projectName: s.obra,
      items: s.items.map((i) => ({ name: i.nombre, unit: i.unidad, quantity: i.cantidad, specNote: i.nota })),
      recipients: s.proveedores.map((storeId) => ({ storeId })),
      needsDelivery: s.direccion !== null,
      ...(s.direccion ? { deliveryAddress: s.direccion } : {}),
      ...(s.fecha ? { requiredBy: s.fecha } : {}),
      ...(s.notas ? { notes: s.notas } : {}),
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
      pendientes: c.pending.map((p) => ({ proveedor: p.supplier_name, vence: p.expires_at })),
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
    const { order } = await this.#pedir('GET', `/requests/${aswoId}`, Pedido);
    const oc = order?.purchase_order;
    return {
      estado: oc?.status ? ESTADOS[oc.status] : 'sin_orden',
      motivo: oc?.reject_reason ?? null,
      factura: order?.invoice?.number ?? null,
    };
  }

  async anularOrden(aswoId: string): Promise<void> {
    await this.#pedir('POST', `/requests/${aswoId}/undo-acceptance`, z.unknown());
  }

  async #pedir<T>(metodo: 'GET' | 'POST', ruta: string, formato: z.ZodType<T>, cuerpo?: object | FormData): Promise<T> {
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
      throw incierto('No se pudo conectar con ASWO. Intenta de nuevo.');
    }
    if (r.status >= 500) throw incierto('ASWO no está respondiendo. Intenta de nuevo.');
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
