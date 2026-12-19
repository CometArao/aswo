import { useQuery } from '@tanstack/react-query';
import { Send, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { COMUNAS, MAX_PROVEEDORES_ENVIO, type Envio } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, CAJA, Campo, Cargando, CASILLA, Practica, TARJETA } from '../../ui/piezas';

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** La especificación puede decir "Comuna de Natales, Magallanes": se busca el nombre adentro. */
export const comunaEn = (texto: string) => {
  const t = ` ${plano(texto).replace(/[^a-z]+/g, ' ')} `;
  return (
    COMUNAS.map(([n]) => n)
      .filter((n) => t.includes(` ${plano(n).replace(/[^a-z]+/g, ' ')} `))
      .sort((a, b) => t.indexOf(plano(a)) - t.indexOf(plano(b)) || b.length - a.length)[0] ?? ''
  );
};

const OPCIONES = [...new Set(COMUNAS.map(([, region]) => region))].map((region) => (
  <optgroup key={region} label={region}>
    {COMUNAS.filter(([, r]) => r === region).map(([n]) => (
      <option key={n}>{n}</option>
    ))}
  </optgroup>
));

/** Entrega y destinatarios: igual para una obra que para una lista suelta. */
export function FormularioEnvio({
  comuna: inicial = '',
  listo,
  enviando,
  error,
  enviar,
}: {
  comuna?: string;
  /** false = todavía no hay nada que cotizar. */
  listo: boolean;
  enviando: boolean;
  error: Error | string | null;
  enviar: (envio: Envio) => void;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [comuna, setComuna] = useState(inicial);
  const [despacho, setDespacho] = useState(true);
  /** Lo que la persona marcó o desmarcó sobre la propuesta. */
  const [cambios, setCambios] = useState<Record<string, boolean>>({});
  const [correos, setCorreos] = useState<Record<string, string>>({});
  const {
    data: p,
    error: falla,
    isFetching,
  } = useQuery({
    queryKey: ['envio', comuna, despacho],
    queryFn: () => api.armarEnvio(comuna, despacho),
    enabled: comuna !== '' && listo,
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

  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    enviar({
      id,
      proveedores: registrados.map((r) => r.id),
      nuevos: nuevos.map((n) => ({ id: n.id, correo: n.correo ?? correos[n.id] ?? '' })),
      direccion: despacho ? `${f.direccion?.trim()}, ${comuna}` : null,
      fecha: f.fecha || null,
      horas: Number(f.horas) as Envio['horas'],
      notas: f.notas || null,
    });
  };

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <fieldset className={`${TARJETA} space-y-3 p-4`}>
        <legend className="sr-only">Entrega</legend>
        <h2 className="font-bold" aria-hidden>
          Entrega
        </h2>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className={CASILLA} checked={despacho} onChange={(e) => setDespacho(e.target.checked)} />
          Con despacho
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Comuna</span>
            <select
              value={comuna}
              onChange={(e) => setComuna(e.target.value)}
              required
              className={`${CAJA} h-12 font-normal`}
            >
              <option value="">Elige la comuna</option>
              {OPCIONES}
            </select>
          </label>
          {despacho ? (
            <Campo etiqueta="Calle y número" name="direccion" minLength={3} maxLength={250} required />
          ) : null}
          <Campo etiqueta="Fecha requerida (opcional)" name="fecha" type="date" />
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Plazo para responder</span>
            <select name="horas" defaultValue="24" className={`${CAJA} h-12 font-normal`}>
              <option value="4">4 horas hábiles</option>
              <option value="24">24 horas hábiles</option>
              <option value="48">48 horas hábiles</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-semibold text-texto">
          <span className="mb-1.5 block">Notas (opcional)</span>
          <textarea name="notas" rows={2} maxLength={2000} className={`${CAJA} py-2.5 font-normal`} />
        </label>
      </fieldset>

      <section className={`${TARJETA} space-y-4 p-4`} aria-live="polite">
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <Sparkles size={18} className="text-acento-texto" aria-hidden />
            Envío que arma el agente
          </h2>
          <p className="text-sm text-tenue">
            {!listo
              ? 'Elige qué cotizar y el agente busca a quién enviarlo.'
              : !comuna
                ? 'Elige la comuna y el agente busca a quién enviarlo.'
                : 'Cambia lo que quieras. No se envía nada hasta que lo apruebes.'}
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
              <div className="grid gap-2 sm:grid-cols-2">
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
              <div className="grid gap-2 sm:grid-cols-2">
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

        {total > MAX_PROVEEDORES_ENVIO ? <Aviso error={`Elige hasta ${MAX_PROVEEDORES_ENVIO} proveedores.`} /> : null}
        <Aviso error={error} />
        <Boton
          type="submit"
          cargando={enviando}
          disabled={!listo || !total || total > MAX_PROVEEDORES_ENVIO}
          className="w-full"
        >
          <Send size={16} aria-hidden />
          {total ? `Aprobar y enviar a ${total} ${total === 1 ? 'proveedor' : 'proveedores'}` : 'Aprobar y enviar'}
        </Boton>
      </section>
    </form>
  );
}
