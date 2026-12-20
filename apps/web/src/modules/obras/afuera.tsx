import { Mail, MapPinOff, Phone, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { MAX_PROVEEDORES_ENVIO, type Afuera, type CandidatoAfuera, type PlanEnvio } from '@aswo/contracts';
import { Boton, CAJA, Campo, CASILLA, TARJETA } from '../../ui/piezas';

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface Propio {
  id: string;
  nombre: string;
  correo: string;
}

/** A quién se le pide cuando nadie de los nuestros llega. La persona puede quitar, completar correos y sumar a los suyos. */
export function useAfuera(afuera: Afuera | null | undefined) {
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const [correos, setCorreos] = useState<Record<string, string>>({});
  const [propios, setPropios] = useState<Propio[]>([]);
  const correoDe = (c: CandidatoAfuera) => c.correo ?? (correos[c.id]?.trim().toLowerCase() || null);
  const bloqueado = (c: CandidatoAfuera) => !c.registrado && Boolean(afuera?.soloPractica);
  const elegido = (c: CandidatoAfuera) =>
    !bloqueado(c) && (c.registrado || CORREO.test(correoDe(c) ?? '')) && (marcas[c.id] ?? (c.elegido || c.correo === null));
  const elegidos = afuera ? [...afuera.candidatos, ...afuera.sinCorreo].filter(elegido) : [];
  const plan: PlanEnvio = {
    tipo: 'calzada',
    horas: 48,
    proveedores: [
      ...elegidos.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        correo: c.registrado ? null : correoDe(c),
        practica: c.practica,
        km: c.km,
        comuna: c.comuna,
        precioLista: null,
      })),
      ...propios.map((p) => ({ ...p, practica: false, km: null, comuna: null, precioLista: null, propio: true })),
    ],
  };
  return {
    plan: plan.proveedores.length ? plan : null,
    propios,
    correos,
    bloqueado,
    elegido,
    marcar: (id: string, si: boolean) => setMarcas((m) => ({ ...m, [id]: si })),
    escribir: (id: string, correo: string) => setCorreos((m) => ({ ...m, [id]: correo })),
    sumar: (nombre: string, correo: string) => setPropios((l) => [...l, { id: crypto.randomUUID(), nombre, correo }]),
    quitar: (id: string) => setPropios((l) => l.filter((p) => p.id !== id)),
    usados: new Set(plan.proveedores.map((p) => p.correo)),
  };
}

const lugar = (c: CandidatoAfuera) =>
  [c.comuna, c.km === null ? 'distancia sin confirmar' : `a ${c.km.toLocaleString('es-CL')} km`].filter(Boolean).join(' · ');

/** Alternativas de otras zonas. No envía nada: eso es el botón de siempre. */
export function PanelAfuera({
  comuna,
  despacho,
  afuera,
  seleccion,
  fijo,
}: {
  comuna: string;
  despacho: boolean;
  afuera: Afuera;
  seleccion: ReturnType<typeof useAfuera>;
  /** Ya salió, o está saliendo: no se cambia a quién. */
  fijo: boolean;
}) {
  const { propios, correos, bloqueado, elegido, marcar, escribir, sumar, quitar, usados, plan } = seleccion;
  const [problema, setProblema] = useState<string | null>(null);
  const agregar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const nombre = String(f.get('nombre')).trim();
    const correo = String(f.get('correo')).trim().toLowerCase();
    const error =
      nombre.length < 2 || !CORREO.test(correo)
        ? 'Escribe el nombre y un correo válido.'
        : usados.has(correo)
          ? 'Ese correo ya está en la lista.'
          : (plan?.proveedores.length ?? 0) >= MAX_PROVEEDORES_ENVIO
            ? `Puedes pedirle hasta a ${MAX_PROVEEDORES_ENVIO} proveedores.`
            : null;
    setProblema(error);
    if (error) return;
    sumar(nombre, correo);
    e.currentTarget.reset();
  };
  return (
    <fieldset disabled={fijo} className="space-y-4">
      <legend className="sr-only">Proveedores de otras zonas</legend>
      <section className={`${TARJETA} p-5`}>
        <h3 className="flex items-center gap-2 font-bold text-marca">
          <Mail size={18} aria-hidden /> Les escribo por correo
        </h3>
        <p className="mt-1 text-sm text-tenue">
          Cada uno responde si llega a {comuna}, con el precio, el flete y el plazo. Tienen 48 horas hábiles.
          {afuera.candidatos.some((c) => !c.registrado) && !afuera.soloPractica
            ? ' Las nuevas son empresas reales que todavía no usan ASWO: marca solo a las que quieras escribirles.'
            : ''}
          {despacho ? '' : ' Elegiste retirar en tienda: si alguno te sirve, tendrás que coordinar el envío.'}
        </p>
        {afuera.candidatos.length ? (
          <ul className="mt-3 divide-y divide-borde">
            {afuera.candidatos.map((c) => (
              <li key={c.id}>
                <label className={`flex min-h-14 items-center gap-3 py-2 ${bloqueado(c) ? 'opacity-60' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    className={CASILLA}
                    checked={elegido(c)}
                    disabled={bloqueado(c)}
                    onChange={(e) => marcar(c.id, e.target.checked)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words">{c.nombre.replace(/\s*\(Demo\)$/, '')}</span>
                    <span className="block text-sm break-words text-tenue">
                      {lugar(c)}
                      {c.correo ? ` · ${c.correo}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-suave px-2.5 py-1 text-xs font-medium text-texto">
                    {c.registrado ? 'En ASWO' : 'Nueva'}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm text-tenue">
            <MapPinOff size={16} aria-hidden /> No encontré a nadie con correo. Agrega abajo una ferretería que conozcas.
          </p>
        )}
      </section>

      {afuera.sinCorreo.length ? (
        <details className={`${TARJETA} p-5`}>
          <summary className="min-h-8 cursor-pointer font-bold text-marca">
            {afuera.sinCorreo.length === 1 ? '1 ferretería' : `${afuera.sinCorreo.length} ferreterías`} en {comuna} sin correo publicado
          </summary>
          <p className="mt-1 text-sm text-tenue">Si tienes el correo de alguna, escríbelo y también le pido.</p>
          <ul className="mt-3 space-y-3">
            {afuera.sinCorreo.map((c) => (
              <li key={c.id} className="grid items-center gap-2 text-sm @lg:grid-cols-2">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{c.nombre}</span>
                  <span className="flex flex-wrap items-center gap-x-3 text-tenue">
                    {c.direccion ?? lugar(c)}
                    {c.telefono ? (
                      <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 underline">
                        <Phone size={13} aria-hidden /> {c.telefono}
                      </a>
                    ) : null}
                  </span>
                </span>
                <input
                  type="email"
                  aria-label={`Correo de ${c.nombre}`}
                  placeholder="correo@ferreteria.cl"
                  maxLength={200}
                  disabled={bloqueado(c)}
                  value={correos[c.id] ?? ''}
                  onChange={(e) => escribir(c.id, e.target.value)}
                  className={`${CAJA} h-11`}
                />
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <section className={`${TARJETA} p-5`}>
        <h3 className="font-bold text-marca">¿Conoces una ferretería que llegue?</h3>
        {afuera.soloPractica ? (
          <p className="mt-1 text-sm text-acento-texto">
            Por ahora ASWO está en modo de práctica: solo se le puede escribir a sus ferreterías de prueba.
          </p>
        ) : (
          <>
            {propios.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {propios.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg bg-suave px-3 py-2">
                    <span className="min-w-0 break-words">
                      <strong>{p.nombre}</strong> · {p.correo}
                    </span>
                    <button type="button" aria-label={`Quitar ${p.nombre}`} onClick={() => quitar(p.id)} className="flex h-9 w-9 shrink-0 items-center justify-center">
                      <X size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <form onSubmit={agregar} className="mt-3 grid items-end gap-3 @lg:grid-cols-[1fr_1fr_auto]">
              <Campo etiqueta="Nombre" name="nombre" maxLength={120} placeholder="Ferretería del Norte" />
              <Campo etiqueta="Correo" name="correo" type="email" maxLength={200} placeholder="ventas@ferreteria.cl" />
              <Boton type="submit" estilo="borde" className="min-h-12">
                <Plus size={16} aria-hidden /> Agregar
              </Boton>
            </form>
            {problema ? (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {problema}
              </p>
            ) : null}
          </>
        )}
      </section>
    </fieldset>
  );
}
