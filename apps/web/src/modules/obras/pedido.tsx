import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  FlaskConical,
  LocateFixed,
  MapPin,
  Send,
  Sparkles,
  Store,
  Truck,
  Zap,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  COMUNAS,
  comunaMasCercana,
  decidirTipo,
  empresaCompleta,
  FORMAS_PAGO,
  MAX_PROVEEDORES_ENVIO,
  PedirCotizacion,
  TIPOS_PEDIDO,
  type LineaLista,
  type PartidaCotizable,
  type PropuestaEnvio,
  type Proveedor,
  type TipoPedido,
  type VistaCotizaciones,
  type VistaObra,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, CAJA, Campo, Cargando, CASILLA, TARJETA } from '../../ui/piezas';
import { FormularioEmpresa } from '../cuentas/empresa';
import { useUsuario } from '../cuentas/sesion';
import { claveCotizaciones, useCotizaciones } from './flujo';
import {
  MapaFerreterias,
  textoKm,
  type PuntoFerreteria,
} from './mapa-ferreterias';
import { usePedido } from './usar-obra';

type Opcion =
  | { clase: 'aswo'; x: PropuestaEnvio['registrados'][number] }
  | { clase: 'cercana'; x: PropuestaEnvio['nuevos'][number] };

interface Grupo {
  clave: 'practica' | 'reales';
  titulo: string;
  ayuda: string;
  opciones: Opcion[];
}

const TONOS = {
  acento: 'bg-acento-fondo text-acento-texto ring-acento/40',
  gris: 'bg-suave text-tenue ring-borde',
};

function Etiqueta({ tono, children }: { tono: keyof typeof TONOS; children: string }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TONOS[tono]}`}>{children}</span>
  );
}

/** Lo que ASWO ya conoce se distingue del directorio público. */
function Confianza({ origen }: { origen: Proveedor['origen'] }) {
  return origen === 'automatica' ? (
    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
      Precio al instante
    </span>
  ) : (
    <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200">
      Validado ASWO
    </span>
  );
}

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
      className={`flex items-start gap-3 rounded-xl border border-borde p-3 text-sm transition-colors hover:border-marca/35 ${p.impedimento ? 'bg-suave' : ''}`}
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

/** Comuna, GPS opcional, despacho, fecha y pago. El agente completa los mismos datos desde la conversación. */
function Entrega({
  obra,
  gps,
  buscandoGps,
  errorGps,
  usarGps,
  limpiarGps,
}: {
  obra: VistaObra;
  gps: { lat: number; lon: number } | null;
  buscandoGps: boolean;
  errorGps: string | null;
  usarGps: () => void;
  limpiarGps: () => void;
}) {
  const { pedido: p } = obra;
  const { error, cambiar } = usePedido(obra.id);
  return (
    <section className={`${TARJETA} space-y-3 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Ubicación, entrega y pago</h3>
        <button
          type="button"
          onClick={usarGps}
          disabled={buscandoGps}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-borde bg-suave/70 px-3 text-xs font-semibold text-marca transition-all hover:border-marca/40 hover:bg-suave active:scale-[0.98] disabled:opacity-60"
        >
          <LocateFixed size={14} className={buscandoGps ? 'animate-spin' : ''} aria-hidden />
          {buscandoGps ? 'Buscando ubicación…' : gps ? 'Actualizar mi GPS' : 'Usar mi ubicación'}
        </button>
      </div>
      {gps ? (
        <p className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <MapPin size={14} className="shrink-0" aria-hidden />
          <span>Distancias calculadas desde tu ubicación GPS actual.</span>
          <button type="button" onClick={limpiarGps} className="ml-auto font-semibold underline">
            Usar centro de comuna
          </button>
        </p>
      ) : null}
      <Aviso error={errorGps} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className={CASILLA}
          checked={p.despacho}
          onChange={(e) => cambiar({ despacho: e.target.checked })}
        />
        Con despacho en obra
      </label>
      <div className="grid gap-3 @lg:grid-cols-2">
        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Comuna</span>
          <select
            value={p.comuna ?? ''}
            onChange={(e) => {
              limpiarGps();
              cambiar({ comuna: e.target.value || null });
            }}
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
                className="relative flex h-12 cursor-pointer items-center justify-center rounded-xl border border-borde bg-suave/70 text-sm transition-all has-checked:border-marca has-checked:bg-marca has-checked:font-semibold has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-acento"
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
  const { cambiar: cambiarPedido } = usePedido(obra.id);
  const completa = empresaCompleta(useUsuario().empresa);
  const [id] = useState(() => crypto.randomUUID());

  // Ubicación GPS opcional para calcular distancias reales desde el terreno.
  const [gps, setGps] = useState<{ lat: number; lon: number } | null>(null);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [errorGps, setErrorGps] = useState<string | null>(null);

  const usarGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return setErrorGps('Este navegador no entrega ubicación GPS.');
    }
    setErrorGps(null);
    setBuscandoGps(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const punto = { lat: coords.latitude, lon: coords.longitude };
        setGps(punto);
        setBuscandoGps(false);
        const cercana = comunaMasCercana(punto.lat, punto.lon);
        if (cercana && cercana !== comuna) cambiarPedido({ comuna: cercana });
      },
      () => {
        setBuscandoGps(false);
        setErrorGps('No pudimos leer tu ubicación. Revisa el permiso del navegador o elige la comuna.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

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

  // El agente decide el tipo con reglas fijas; la persona lo puede cambiar entre inmediata y a pedido.
  const decision = decidirTipo(pedido, materiales, partidas.length);
  const [otroTipo, setOtroTipo] = useState<TipoPedido | null>(null);
  const tipo = otroTipo ?? decision.tipo;
  const [otrasHoras, setOtrasHoras] = useState<number | null>(null);
  const horas = otrasHoras ?? (tipo === 'rapido' ? 4 : 24);

  /** Lo que la persona marcó o desmarcó sobre la propuesta. */
  const [cambios, setCambios] = useState<Record<string, boolean>>({});
  const [correos, setCorreos] = useState<Record<string, string>>({});
  // Si todavía no elige comuna, igualmente mostramos Santiago por defecto para explorar cobertura, sin guardar comuna hasta que elija.
  const comunaConsulta = comuna;
  const {
    data: p,
    error: falla,
    isFetching,
  } = useQuery({
    // La lista y la forma de pago cambian el precio de lista y quién calza.
    queryKey: [
      'envio',
      comunaConsulta,
      despacho,
      gps?.lat ?? null,
      gps?.lon ?? null,
      tipo,
      obra.id,
      pedido.pago,
      lista.map((m) => `${m.clave}:${m.cantidad}`).join(','),
    ],
    queryFn: () =>
      api.armarEnvio(comunaConsulta!, despacho, {
        ...(gps ? { lat: gps.lat, lon: gps.lon } : {}),
        tipo,
        obra: obra.id,
        ...(pedido.pago ? { pago: pedido.pago } : {}),
      }),
    enabled: comunaConsulta !== null && listo,
    staleTime: 5 * 60_000,
  });

  const marcado = (x: { id: string; elegido: boolean }) => cambios[x.id] ?? x.elegido;
  const registrados = p?.registrados.filter(marcado) ?? [];
  const nuevos = (p?.soloPractica ? [] : p?.nuevos.filter(marcado)) ?? [];
  const total = registrados.length + nuevos.length;
  const alternarProveedor = (idProv: string, actual: boolean) => setCambios((prev) => ({ ...prev, [idProv]: !actual }));

  const casilla = (x: { id: string; elegido: boolean }, disabled = false) => (
    <input
      type="checkbox"
      className={`${CASILLA} mt-0.5`}
      disabled={disabled}
      checked={!disabled && marcado(x)}
      onChange={(e) => setCambios({ ...cambios, [x.id]: e.target.checked })}
    />
  );

  // Todos los puntos ubicables en el mapa (registrados de ASWO con coordenadas + cercanos/demo).
  const puntosMapa: PuntoFerreteria[] = p
    ? [
        ...p.registrados
          .filter((r) => r.lat != null && r.lon != null)
          .map(
            (r): PuntoFerreteria => ({
              id: r.id,
              nombre: r.nombre,
              origenDatos: 'registrado',
              comuna: r.comuna ?? null,
              direccion: r.direccion ?? null,
              lat: r.lat!,
              lon: r.lon!,
              km: r.km ?? 0,
              modalidad: r.modalidad ?? 'ambas',
              tiempoEstimado: r.tiempoEstimado ?? null,
              rubros: r.rubros,
              zonas: r.zonas,
              despacha: r.despacha,
              practica: r.practica,
              mejorOpcion: Boolean(r.mejorOpcion),
              motivo: r.motivo,
              correo: null,
              telefono: null,
              elegido: marcado(r),
              seleccionable: true,
            }),
          ),
        ...p.nuevos.map(
          (n): PuntoFerreteria => ({
            id: n.id,
            nombre: n.nombre,
            origenDatos: 'nuevo',
            comuna: n.comuna,
            direccion: n.direccion,
            lat: n.lat,
            lon: n.lon,
            km: n.km,
            modalidad: n.modalidad ?? 'inmediata',
            tiempoEstimado: n.tiempoEstimado ?? null,
            rubros: n.rubros ?? [],
            zonas: [],
            despacha: n.despacha ?? true,
            practica: Boolean(n.practica),
            mejorOpcion: Boolean(n.mejorOpcion),
            motivo: n.motivo ?? '',
            correo: n.correo,
            telefono: n.telefono,
            elegido: !p.soloPractica && marcado(n),
            seleccionable: !p.soloPractica,
          }),
        ),
      ].sort((a, b) => Number(b.mejorOpcion) - Number(a.mejorOpcion) || a.km - b.km)
    : [];

  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [verMapa, setVerMapa] = useState(false);

  const opciones: Opcion[] = p
    ? [
        ...p.registrados.map((x): Opcion => ({ clase: 'aswo', x })),
        ...p.nuevos.map((x): Opcion => ({ clase: 'cercana', x })),
      ]
    : [];
  const bloqueada = (o: Opcion) => o.clase === 'cercana' && Boolean(p?.soloPractica);
  const propuesta = (o: Opcion) => o.x.elegido && !bloqueada(o);
  // Lo que propuso el agente va primero; después, lo más cerca.
  const orden = (a: Opcion, b: Opcion) =>
    Number(propuesta(b)) - Number(propuesta(a)) ||
    Number(Boolean(b.x.mejorOpcion)) - Number(Boolean(a.x.mejorOpcion)) ||
    (a.x.km ?? 9999) - (b.x.km ?? 9999);
  const practica = opciones.filter((o) => o.x.practica).sort(orden);
  const reales = opciones.filter((o) => !o.x.practica).sort(orden);
  const grupos: Grupo[] = [
    {
      clave: 'practica' as const,
      titulo: 'Ferreterías de práctica',
      ayuda:
        'Empresas ficticias de ASWO para probar el flujo completo: reciben la solicitud y respondes tú desde su enlace. No se compra ni se cobra nada real.',
      opciones: practica,
    },
    {
      clave: 'reales' as const,
      titulo: 'Ferreterías reales',
      ayuda: reales.some(bloqueada)
        ? 'Empresas reales cerca de tu obra. Con la clave de prueba de ASWO, a las del directorio no se les envía nada: se muestran como referencia.'
        : 'Empresas reales cerca de tu obra, registradas en ASWO o del directorio público.',
      opciones: reales,
    },
  ].filter((g) => g.opciones.length);
  // Lo que se puede enviar va arriba.
  if (!p?.soloPractica) grupos.reverse();
  const VISIBLES = 4;
  const visibles = (g: Grupo) =>
    abiertos[g.clave] ? g.opciones : g.opciones.slice(0, Math.max(VISIBLES, g.opciones.filter(propuesta).length));

  const fila = (o: Opcion) => {
    const { x } = o;
    const fija = bloqueada(o);
    const activo = !fija && marcado(x);
    const precio = o.clase === 'aswo' ? o.x.precioLista : null;
    // El precio va en su propia línea: no se repite en el motivo.
    const motivo =
      o.clase === 'aswo'
        ? o.x.motivo
            .split(' · ')
            .filter((t) => !t.startsWith('Precio de lista'))
            .join(' · ')
        : null;
    const sinCorreo = o.clase === 'cercana' && !o.x.correo;
    const sello = fija ? null : x.mejorOpcion ? 'Mejor opción' : x.elegido ? 'Recomendado' : null;
    return (
      <div
        key={x.id}
        className={`rounded-lg border px-3 py-2.5 text-sm transition-colors ${
          activo ? 'border-marca/50 bg-white' : 'border-borde bg-white'
        } ${fija ? 'opacity-60' : ''}`}
      >
        <label className="flex items-start gap-3">
          {casilla(x, fija)}
          <span className="min-w-0 flex-1 break-words">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-marca">{x.nombre.replace(/\s*\(Demo\)$/, '')}</span>
              {sello ? <Etiqueta tono="acento">{sello}</Etiqueta> : null}
              {o.clase === 'aswo' ? <Confianza origen={o.x.origen} /> : <Etiqueta tono="gris">Directorio</Etiqueta>}
            </span>
            <span className="mt-0.5 block text-xs text-tenue">
              {[x.km != null ? `A ${textoKm(x.km)}` : null, x.tiempoEstimado, x.comuna].filter(Boolean).join(' · ')}
            </span>
            {precio ? (
              <span className="mt-0.5 block text-xs font-semibold text-emerald-700">
                Precio de lista ${numero(precio.total)} · {precio.cubiertos} de {precio.pedidos} materiales
              </span>
            ) : null}
            {motivo ? <span className="mt-0.5 block text-xs text-tenue">{motivo}</span> : null}
            {sinCorreo && !fija ? <span className="mt-0.5 block text-xs text-tenue">Sin correo publicado</span> : null}
          </span>
        </label>
        {sinCorreo && activo ? (
          <input
            type="email"
            required
            maxLength={200}
            aria-label={`Correo de ${x.nombre}`}
            placeholder="Correo para cotizar"
            value={correos[x.id] ?? ''}
            onChange={(e) => setCorreos({ ...correos, [x.id]: e.target.value })}
            className={`${CAJA} mt-2 h-10`}
          />
        ) : null}
      </div>
    );
  };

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
      {/* Selector visual de modalidad: Entrega inmediata (Pedido rápido) vs A pedido (Compra calzada) */}
      <section className={`${TARJETA} space-y-3.5 p-4 text-sm`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">Modalidad del pedido</h3>
            <p className="text-xs text-tenue">
              {otroTipo ? 'Modalidad elegida por ti.' : decision.motivo}
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-texto">
            <span>Plazo:</span>
            <select
              value={horas}
              onChange={(e) => setOtrasHoras(Number(e.target.value))}
              className="h-9 rounded-lg border border-borde bg-suave/80 px-2.5 text-xs font-semibold text-marca outline-none focus:border-marca"
            >
              <option value="4">4 h hábiles</option>
              <option value="24">24 h hábiles</option>
              <option value="48">48 h hábiles</option>
            </select>
          </label>
        </div>

        <div className="grid gap-2.5 @lg:grid-cols-2">
          {(
            [
              {
                clave: 'rapido' as const,
                titulo: TIPOS_PEDIDO.rapido,
                sub: 'Entrega inmediata · stock de ferreterías cercanas',
                Icono: Zap,
                badge: 'bg-emerald-50 text-emerald-800',
              },
              {
                clave: 'calzada' as const,
                titulo: TIPOS_PEDIDO.calzada,
                sub: 'A pedido · distribuidoras, volumen o especificación',
                Icono: Truck,
                badge: 'bg-indigo-50 text-indigo-800',
              },
            ] as const
          ).map(({ clave, titulo, sub, Icono, badge }) => {
            const activo = tipo === clave;
            const sugerido = decision.tipo === clave;
            return (
              <button
                key={clave}
                type="button"
                aria-pressed={activo}
                onClick={() => {
                  setOtroTipo(clave === decision.tipo ? null : clave);
                  setOtrasHoras(null);
                }}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all active:scale-[0.99] ${
                  activo
                    ? 'border-marca bg-marca/[0.03] ring-2 ring-marca/15'
                    : 'border-borde bg-white hover:border-marca/35 hover:bg-suave/40'
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    activo ? 'bg-marca text-acento' : badge
                  }`}
                >
                  <Icono size={19} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 font-bold text-marca">
                    {titulo}
                    {sugerido ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-acento-fondo px-2 py-0.5 text-[10px] font-bold text-acento-texto">
                        <Sparkles size={10} aria-hidden /> Sugerido
                      </span>
                    ) : null}
                  </span>
                  <span className="block text-xs text-tenue">{sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <Entrega
        obra={obra}
        gps={gps}
        buscandoGps={buscandoGps}
        errorGps={errorGps}
        usarGps={usarGps}
        limpiarGps={() => setGps(null)}
      />

      <fieldset className={`${TARJETA} relative space-y-2 p-4`}>
        <legend className="sr-only">Qué cotizar</legend>
        <h3 className="mb-2 font-bold" aria-hidden>
          Qué cotizar ({materiales.length + partidas.length})
        </h3>
        {lista.map((l) => (
          <label
            key={l.clave}
            className="flex items-start gap-3 rounded-xl border border-borde p-3 text-sm transition-colors hover:border-marca/35"
          >
            <input
              type="checkbox"
              className={`${CASILLA} mt-0.5`}
              checked={marcada(l)}
              onChange={(e) => setCambiosLista({ ...cambiosLista, [l.clave]: e.target.checked })}
            />
            <span className="min-w-0 break-words">
              <span className="font-semibold">{l.nombre}</span>
              <span className="block text-xs text-tenue">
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

      <section className={`${TARJETA} space-y-4 p-4`} aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-bold">
              <Sparkles size={18} className="text-acento-texto" aria-hidden />
              Proveedores
            </h3>
            <p className="text-sm text-tenue">
              {!comuna
                ? 'Elige tu comuna o usa tu ubicación GPS para ver las ferreterías cercanas y sus distancias.'
                : 'El agente elige por distancia, cobertura y condiciones. Nada sale sin tu aprobación.'}
            </p>
          </div>
          {!comuna ? (
            <Boton estilo="borde" onClick={usarGps} cargando={buscandoGps}>
              <LocateFixed size={15} aria-hidden />
              Ubicarme
            </Boton>
          ) : null}
        </div>
        <Aviso error={falla} />
        {isFetching && !p ? <Cargando texto="Calculando distancias y buscando ferreterías…" /> : null}

        {p && listo ? (
          <>
            {/* 1. Lo que propone el agente, en una frase. */}
            <p className="flex gap-2 rounded-xl bg-suave/70 px-3.5 py-3 text-sm text-texto">
              <Sparkles size={16} className="mt-0.5 shrink-0 text-acento-texto" aria-hidden />
              <span>{p.resumen}</span>
            </p>

            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-bold text-marca">¿A quién se envía?</h4>
              <span className="text-xs text-tenue">
                {total} de {MAX_PROVEEDORES_ENVIO} seleccionados
              </span>
            </div>

            {/* 2. Un bloque por tipo: práctica y reales nunca se mezclan. */}
            {grupos.map((g) => {
              const vistos = visibles(g);
              const elegidas = g.opciones.filter((o) => !bloqueada(o) && marcado(o.x)).length;
              const demo = g.clave === 'practica';
              return (
                <fieldset
                  key={g.clave}
                  className={`space-y-2 rounded-xl p-3 ${
                    demo ? 'border border-dashed border-violet-300 bg-violet-50/50' : 'border border-borde bg-suave/30'
                  }`}
                >
                  <legend className="sr-only">{g.titulo}</legend>
                  <div className="flex items-start gap-2.5 pb-1">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        demo ? 'bg-violet-100 text-violet-700' : 'bg-marca text-white'
                      }`}
                    >
                      {demo ? <FlaskConical size={16} aria-hidden /> : <Store size={16} aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-bold text-marca">
                        {g.titulo}
                        <span className="text-xs font-normal text-tenue">
                          {elegidas} de {g.opciones.length} elegidas
                        </span>
                      </span>
                      <span className="block text-xs text-tenue">{g.ayuda}</span>
                    </span>
                  </div>
                  {vistos.map((o) => fila(o))}
                  {g.opciones.length > VISIBLES && (abiertos[g.clave] || vistos.length < g.opciones.length) ? (
                    <button
                      type="button"
                      onClick={() => setAbiertos({ ...abiertos, [g.clave]: !abiertos[g.clave] })}
                      className="inline-flex items-center gap-1 px-1 text-xs font-semibold text-marca hover:underline"
                    >
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${abiertos[g.clave] ? 'rotate-180' : ''}`}
                        aria-hidden
                      />
                      {abiertos[g.clave] ? 'Ver menos' : `Ver ${g.opciones.length - vistos.length} más`}
                    </button>
                  ) : null}
                  {!demo && g.opciones.some((o) => o.clase === 'cercana') ? (
                    <p className="px-1 text-[11px] text-tenue">
                      Distancias en línea recta. Directorio de{' '}
                      <a
                        href="https://www.openstreetmap.org/copyright"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        OpenStreetMap
                      </a>
                      .
                    </p>
                  ) : null}
                </fieldset>
              );
            })}
            {grupos.length ? null : (
              <p className="text-sm text-tenue">No encontramos proveedores para esta comuna. Prueba con otra o usa tu ubicación.</p>
            )}
            {p.registrados.some((r) => r.precioLista) ? (
              <p className="text-[11px] text-tenue">El precio de lista es referencia: el definitivo llega en la cotización.</p>
            ) : null}

            {/* 3. El mapa, a pedido. */}
            {puntosMapa.length ? (
              <div className="rounded-xl border border-borde">
                <button
                  type="button"
                  aria-expanded={verMapa}
                  onClick={() => setVerMapa(!verMapa)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left text-sm font-semibold text-marca"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={15} aria-hidden /> Ver en el mapa
                  </span>
                  <ChevronDown size={16} className={`transition-transform ${verMapa ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {verMapa ? (
                  <div className="border-t border-borde p-2">
                    <MapaFerreterias
                      origen={p.origen}
                      puntos={puntosMapa}
                      cargando={isFetching}
                      buscandoGps={buscandoGps}
                      usarGps={usarGps}
                      alternar={(pt) => alternarProveedor(pt.id, pt.elegido)}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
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
