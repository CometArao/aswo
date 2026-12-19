import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Sparkles, Truck, Zap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  COMUNAS,
  decidirTipo,
  empresaCompleta,
  FORMAS_PAGO,
  MAX_PROVEEDORES_ENVIO,
  PedirCotizacion,
  TIPOS_PEDIDO,
  type LineaLista,
  type PartidaCotizable,
  type TipoPedido,
  type VistaCotizaciones,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, CASILLA, Practica, TARJETA } from '../../ui/piezas';
import { FormularioEmpresa } from '../cuentas/empresa';
import { useUsuario } from '../cuentas/sesion';
import { claveCotizaciones, useCotizaciones } from './flujo';
import { usePedido } from './usar-obra';

/** Para reconocer lo que ya se pidió antes. */
const firma = (x: { nombre: string; unidad: string }) => `${x.nombre}|${x.unidad}`;

const alternar = (s: Set<string>, v: string) => {
  const n = new Set(s);
  if (!n.delete(v)) n.add(v);
  return n;
};

const OPCIONES = [...new Set(COMUNAS.map(([, region]) => region))].map((region) => (
  <optgroup key={region} label={region}>
    {COMUNAS.filter(([, r]) => r === region).map(([n]) => (
      <option key={n}>{n}</option>
    ))}
  </optgroup>
));

function Partidas({
  partidas,
  elegidas,
  alternar,
}: {
  partidas: PartidaCotizable[];
  elegidas: Set<string>;
  alternar: (partida: string) => void;
}) {
  return partidas.map((p) => (
    <label
      key={p.partida}
      className={`flex items-start gap-3 rounded-lg border border-borde p-3 text-sm ${p.impedimento ? 'bg-suave' : ''}`}
    >
      <input
        type="checkbox"
        className={`${CASILLA} mt-0.5`}
        disabled={p.impedimento !== null}
        checked={!p.impedimento && elegidas.has(p.partida)}
        onChange={() => alternar(p.partida)}
      />
      <span className="min-w-0 break-words">
        <span className="font-semibold">
          {p.partida} · {p.nombre}
        </span>
        {p.impedimento ? (
          <span className="block text-acento-texto">{p.impedimento}</span>
        ) : (
          p.items.map((i, n) => (
            <span key={n} className="block text-tenue">
              {numero(i.cantidad)} × {i.unidad}, {i.nombre}
            </span>
          ))
        )}
      </span>
    </label>
  ));
}

function Empresa() {
  const { empresa } = useUsuario();
  const completa = empresaCompleta(empresa);
  const [editando, setEditando] = useState(!completa);
  return (
    <section className={`${TARJETA} space-y-3 p-4 text-sm`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold">Tu empresa</h3>
          <p className="break-words text-tenue">
            {completa
              ? [empresa.nombre, empresa.rut, empresa.giro, empresa.direccion].join(' · ')
              : 'El proveedor los necesita para cotizar y facturar. Se piden una sola vez.'}
          </p>
        </div>
        {completa ? (
          <Boton estilo="borde" onClick={() => setEditando(!editando)}>
            {editando ? 'Cerrar' : 'Cambiar'}
          </Boton>
        ) : null}
      </div>
      {editando ? <FormularioEmpresa listo={() => setEditando(false)} /> : null}
    </section>
  );
}

/** Comuna, despacho, fecha y pago. El agente completa los mismos datos desde la conversación. */
function Entrega({ obra }: { obra: VistaObra }) {
  const { pedido: p } = obra;
  const { error, cambiar } = usePedido(obra.id);
  return (
    <section className={`${TARJETA} space-y-3 p-4`}>
      <h3 className="font-bold">Entrega y pago</h3>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className={CASILLA}
          checked={p.despacho}
          onChange={(e) => cambiar({ despacho: e.target.checked })}
        />
        Con despacho
      </label>
      <div className="grid gap-3 @lg:grid-cols-2">
        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Comuna</span>
          <select
            value={p.comuna ?? ''}
            onChange={(e) => cambiar({ comuna: e.target.value || null })}
            required
            className={`${CAJA} h-12 font-normal`}
          >
            <option value="">Elige la comuna</option>
            {OPCIONES}
          </select>
        </label>
        {p.despacho ? (
          <Campo
            // Si el agente anota otra dirección, el campo la muestra.
            key={p.calle}
            etiqueta="Calle y número"
            name="calle"
            defaultValue={p.calle ?? ''}
            minLength={3}
            maxLength={250}
            required
            onBlur={(e) => {
              const calle = e.target.value.trim();
              if (calle !== (p.calle ?? '') && (!calle || calle.length >= 3)) cambiar({ calle: calle || null });
            }}
          />
        ) : null}
        <Campo
          etiqueta="Fecha requerida (opcional)"
          type="date"
          value={p.fecha ?? ''}
          onChange={(e) => cambiar({ fecha: e.target.value || null })}
        />
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-texto">Forma de pago</legend>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(FORMAS_PAGO).map(([clave, nombre]) => (
              <label
                key={clave}
                className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-borde bg-suave text-sm has-checked:border-marca has-checked:bg-marca has-checked:font-semibold has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-acento"
              >
                <input
                  type="radio"
                  name="pago"
                  className="sr-only"
                  required
                  checked={p.pago === clave}
                  onChange={() => cambiar({ pago: clave as keyof typeof FORMAS_PAGO })}
                />
                {nombre}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <Aviso error={error} />
    </section>
  );
}

function Formulario({ obra, vista, enviada }: { obra: VistaObra; vista: VistaCotizaciones; enviada: () => void }) {
  const cache = useQueryClient();
  const { lista, pedido } = obra;
  const { comuna, despacho } = pedido;
  const completa = empresaCompleta(useUsuario().empresa);
  const [id] = useState(() => crypto.randomUUID());

  // Lo que ya va en otra solicitud parte sin marcar.
  const pedidos = vista.cotizaciones.filter((c) => c.estado === 'enviada').flatMap((c) => c.items);
  const cotizados = new Set(pedidos.map(firma));
  const listas = vista.partidas.filter((p) => !p.impedimento);
  const [sinPartida, setSinPartida] = useState(() => new Set(pedidos.flatMap((i) => i.partida ?? [])));
  const [cambiosLista, setCambiosLista] = useState<Record<string, boolean>>({});
  const marcada = (l: LineaLista) => cambiosLista[l.clave] ?? !cotizados.has(firma(l));
  const materiales = lista.filter(marcada);
  const partidas = listas.filter((p) => !sinPartida.has(p.partida));
  const listo = materiales.length + partidas.length > 0;

  // El agente decide el tipo con reglas fijas; la persona lo puede cambiar.
  const decision = decidirTipo(pedido, materiales, partidas.length);
  const [otroTipo, setOtroTipo] = useState<TipoPedido | null>(null);
  const tipo = otroTipo ?? decision.tipo;
  const [otrasHoras, setOtrasHoras] = useState<number | null>(null);
  const horas = otrasHoras ?? (tipo === 'rapido' ? 4 : 24);

  /** Lo que la persona marcó o desmarcó sobre la propuesta. */
  const [cambios, setCambios] = useState<Record<string, boolean>>({});
  const [correos, setCorreos] = useState<Record<string, string>>({});
  const {
    data: p,
    error: falla,
    isFetching,
  } = useQuery({
    queryKey: ['envio', comuna, despacho],
    queryFn: () => api.armarEnvio(comuna!, despacho),
    enabled: comuna !== null && listo,
    staleTime: 5 * 60_000,
  });
  const marcado = (x: { id: string; elegido: boolean }) => cambios[x.id] ?? x.elegido;
  const registrados = p?.registrados.filter(marcado) ?? [];
  const nuevos = (p?.soloPractica ? [] : p?.nuevos.filter(marcado)) ?? [];
  const total = registrados.length + nuevos.length;
  const casilla = (x: { id: string; elegido: boolean }, disabled = false) => (
    <input
      type="checkbox"
      className={`${CASILLA} mt-0.5`}
      disabled={disabled}
      checked={!disabled && marcado(x)}
      onChange={(e) => setCambios({ ...cambios, [x.id]: e.target.checked })}
    />
  );

  const [problema, setProblema] = useState<string | null>(null);
  const enviar = useMutation({
    mutationFn: (d: PedirCotizacion) => api.pedirCotizacion(obra.id, d),
    // También si falla: la solicitud pudo quedar registrada o la lista pudo cambiar.
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: claveCotizaciones(obra.id) }),
        cache.invalidateQueries({ queryKey: ['obra', obra.id] }),
        cache.invalidateQueries({ queryKey: ['obras'] }),
      ]),
    onSuccess: enviada,
  });
  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const r = PedirCotizacion.safeParse({
      id,
      partidas: partidas.map(({ partida, huella }) => ({ partida, huella })),
      materiales: materiales.map(({ clave, cantidad }) => ({ clave, cantidad })),
      proveedores: registrados.map((x) => x.id),
      nuevos: nuevos.map((n) => ({ id: n.id, correo: n.correo ?? correos[n.id] ?? '' })),
      direccion: despacho ? `${f.calle?.trim()}, ${comuna}` : null,
      fecha: pedido.fecha,
      horas,
      notas: f.notas || null,
      pago: pedido.pago,
      tipo,
    });
    if (r.success) enviar.mutate(r.data);
    setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
  };

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <section className={`${TARJETA} space-y-3 p-4 text-sm`}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-acento-fondo text-acento-texto">
            {tipo === 'rapido' ? <Zap size={20} aria-hidden /> : <Truck size={20} aria-hidden />}
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold">{TIPOS_PEDIDO[tipo]}</h3>
            <p className="text-tenue">{otroTipo ? 'Lo elegiste tú.' : decision.motivo}</p>
          </div>
        </div>
        <div className="grid gap-3 @lg:grid-cols-2">
          <label className="block font-semibold text-texto">
            <span className="mb-1.5 block">Tipo de pedido</span>
            <select
              value={otroTipo ?? ''}
              onChange={(e) => setOtroTipo((e.target.value || null) as TipoPedido | null)}
              className={`${CAJA} h-12 font-normal`}
            >
              <option value="">Que decida el agente</option>
              {Object.entries(TIPOS_PEDIDO).map(([clave, nombre]) => (
                <option key={clave} value={clave}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-semibold text-texto">
            <span className="mb-1.5 block">Plazo para responder</span>
            <select value={horas} onChange={(e) => setOtrasHoras(Number(e.target.value))} className={`${CAJA} h-12 font-normal`}>
              <option value="4">4 horas hábiles</option>
              <option value="24">24 horas hábiles</option>
              <option value="48">48 horas hábiles</option>
            </select>
          </label>
        </div>
      </section>

      <fieldset className={`${TARJETA} space-y-2 p-4`}>
        <legend className="sr-only">Qué cotizar</legend>
        <h3 className="mb-2 font-bold" aria-hidden>
          Qué cotizar
        </h3>
        {lista.map((l) => (
          <label key={l.clave} className="flex items-start gap-3 rounded-lg border border-borde p-3 text-sm">
            <input
              type="checkbox"
              className={`${CASILLA} mt-0.5`}
              checked={marcada(l)}
              onChange={(e) => setCambiosLista({ ...cambiosLista, [l.clave]: e.target.checked })}
            />
            <span className="min-w-0 break-words">
              <span className="font-semibold">{l.nombre}</span>
              <span className="block text-tenue">
                {numero(l.cantidad)} × {l.unidad}
                {cotizados.has(firma(l)) ? ' · Ya lo cotizaste' : ''}
              </span>
            </span>
          </label>
        ))}
        {vista.partidas.length ? (
          <>
            {lista.length ? <h4 className="pt-2 text-sm font-semibold">De la especificación</h4> : null}
            <Partidas
              partidas={vista.partidas}
              elegidas={new Set(partidas.map((x) => x.partida))}
              alternar={(x) => setSinPartida(alternar(sinPartida, x))}
            />
          </>
        ) : null}
        {listo ? null : <p className="text-sm text-tenue">Marca al menos un material para buscar proveedores.</p>}
      </fieldset>

      <Entrega obra={obra} />

      <section className={`${TARJETA} space-y-4 p-4`} aria-live="polite">
        <div>
          <h3 className="flex items-center gap-2 font-bold">
            <Sparkles size={18} className="text-acento-texto" aria-hidden />
            Proveedores que encontró el agente
          </h3>
          <p className="text-sm text-tenue">
            {!comuna
              ? 'Con la comuna, el agente busca a quién enviarlo.'
              : 'Reciben la solicitud por correo o WhatsApp. No se envía nada hasta que lo apruebes.'}
          </p>
        </div>
        <Aviso error={falla} />
        {isFetching && !p ? <Cargando texto="Buscando proveedores…" /> : null}

        {p && listo ? (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Registrados en ASWO</legend>
              {p.registrados.length ? null : (
                <p className="text-sm text-tenue">No hay proveedores disponibles en ASWO.</p>
              )}
              <div className="grid gap-2 @lg:grid-cols-2">
                {p.registrados.map((r) => (
                  <label key={r.id} className="flex items-start gap-3 rounded-lg border border-borde p-3 text-sm">
                    {casilla(r)}
                    <span className="min-w-0 break-words">
                      <span className="font-semibold">{r.nombre}</span> {r.practica ? <Practica /> : null}
                      <span className="block text-xs text-tenue">{[r.motivo, ...r.rubros].join(' · ')}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Nuevos, cerca de {comuna}</legend>
              {p.soloPractica && p.nuevos.length ? (
                <p className="mb-2 rounded-lg bg-acento-fondo p-3 text-sm">
                  La clave de prueba de ASWO no permite escribirles todavía.
                </p>
              ) : null}
              {p.nuevos.length ? null : (
                <p className="text-sm text-tenue">No encontramos ferreterías nuevas a menos de 50 km.</p>
              )}
              <div className="grid gap-2 @lg:grid-cols-2">
                {p.nuevos.map((n) => (
                  <div key={n.id} className="space-y-2 rounded-lg border border-borde p-3 text-sm">
                    <label className="flex items-start gap-3">
                      {casilla(n, p.soloPractica)}
                      <span className="min-w-0 break-words">
                        <span className="font-semibold">{n.nombre}</span>
                        <span className="block text-xs text-tenue">
                          {[n.km < 1 ? 'A menos de 1 km' : `A ${n.km} km`, n.direccion].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block text-xs text-tenue">
                          {[n.correo ?? 'Sin correo publicado', n.telefono].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </label>
                    {!n.correo && !p.soloPractica && marcado(n) ? (
                      <input
                        type="email"
                        required
                        maxLength={200}
                        aria-label={`Correo de ${n.nombre}`}
                        placeholder="Correo para cotizar"
                        value={correos[n.id] ?? ''}
                        onChange={(e) => setCorreos({ ...correos, [n.id]: e.target.value })}
                        className={`${CAJA} h-11`}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
              {p.nuevos.length ? (
                <p className="mt-2 text-xs text-tenue">
                  Datos públicos de{' '}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">
                    OpenStreetMap
                  </a>{' '}
                  y de sus sitios. Pueden estar desactualizados.
                </p>
              ) : null}
            </fieldset>
          </>
        ) : null}

        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Nota para los proveedores (opcional)</span>
          <textarea name="notas" rows={2} maxLength={1800} className={`${CAJA} py-2.5 font-normal`} />
        </label>
        {total > MAX_PROVEEDORES_ENVIO ? <Aviso error={`Elige hasta ${MAX_PROVEEDORES_ENVIO} proveedores.`} /> : null}
        <Aviso error={problema ?? enviar.error ?? (enviar.data?.estado === 'error' ? enviar.data.error : null)} />
        {completa ? null : <p className="text-sm text-acento-texto">Antes de enviar, guarda los datos de tu empresa.</p>}
        <Boton
          type="submit"
          cargando={enviar.isPending}
          disabled={!listo || !completa || !total || total > MAX_PROVEEDORES_ENVIO}
          className="w-full"
        >
          <Send size={16} aria-hidden />
          {total ? `Aprobar y enviar a ${total} ${total === 1 ? 'proveedor' : 'proveedores'}` : 'Aprobar y enviar'}
        </Boton>
      </section>
    </form>
  );
}

export function PanelPedido({ obra, enviada }: { obra: VistaObra; enviada: () => void }) {
  const { data: vista, error } = useCotizaciones(obra.id);
  if (!vista) return error ? <Aviso error={error} /> : <Cargando />;
  if (!obra.lista.length && !vista.partidas.length) {
    return (
      <p className="rounded-xl border border-dashed border-borde bg-white p-10 text-center text-sm text-tenue">
        Primero dime qué materiales necesitas.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <Empresa />
      {/* Con otro envío empieza un formulario nuevo: así no repite el anterior. */}
      <Formulario key={vista.cotizaciones.length} obra={obra} vista={vista} enviada={enviada} />
    </div>
  );
}
