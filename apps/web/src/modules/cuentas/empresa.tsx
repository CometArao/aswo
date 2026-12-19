import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { DatosEmpresa, empresaCompleta } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Cargando } from '../../ui/piezas';
import { SESION, useUsuario } from './sesion';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });

/** Los ve el proveedor al cotizar y van en la orden de compra. */
export function FormularioEmpresa({ listo }: { listo?: () => void }) {
  const cache = useQueryClient();
  const { empresa } = useUsuario();
  const [problema, setProblema] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: api.guardarEmpresa,
    onSuccess: (usuario) => {
      cache.setQueryData(SESION, usuario);
      listo?.();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const r = DatosEmpresa.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
        setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
        if (r.success) guardar.mutate(r.data);
      }}
    >
      <div className="grid gap-3 @lg:grid-cols-2">
        <Campo etiqueta="Razón social" name="nombre" defaultValue={empresa.nombre} maxLength={80} required />
        <Campo etiqueta="RUT" name="rut" defaultValue={empresa.rut ?? ''} placeholder="76.123.456-7" maxLength={20} required />
        <Campo etiqueta="Giro" name="giro" defaultValue={empresa.giro ?? ''} placeholder="Construcción de viviendas" maxLength={120} required />
        <Campo etiqueta="Dirección" name="direccion" defaultValue={empresa.direccion ?? ''} maxLength={200} required />
      </div>
      <Aviso error={problema ?? guardar.error} />
      <div className="flex flex-wrap items-center gap-3">
        <Boton type="submit" cargando={guardar.isPending}>
          Guardar
        </Boton>
        {guardar.isSuccess && !listo ? <span className="text-sm text-emerald-800">Guardado.</span> : null}
      </div>
    </form>
  );
}

function Invitar() {
  const cache = useQueryClient();
  const [copiado, setCopiado] = useState(false);
  const invitar = useMutation({
    mutationFn: async (correo: string) => {
      const { token } = await api.invitar(correo);
      return { correo, enlace: `${location.origin}/invitacion#${token}` };
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['equipo'] }),
  });
  return (
    <section className="space-y-4 rounded-xl border border-borde bg-white p-5">
      <h2 className="font-bold">Invitar a alguien</h2>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setCopiado(false);
          const form = e.currentTarget;
          invitar.mutate(String(new FormData(form).get('correo')), { onSuccess: () => form.reset() });
        }}
      >
        <Campo etiqueta="Correo" name="correo" type="email" required className="flex-1" />
        <Boton type="submit" cargando={invitar.isPending} className="h-12">
          Crear enlace
        </Boton>
      </form>
      <Aviso error={invitar.error} />
      {invitar.data ? (
        <div className="rounded-lg bg-acento-fondo p-3 text-sm">
          <p>
            Envía este enlace a <strong>{invitar.data.correo}</strong>. Sirve una vez, por 7 días, y no se vuelve a
            mostrar.
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2.5 py-2 text-xs">{invitar.data.enlace}</code>
            <Boton
              estilo="marca"
              className="w-full sm:w-auto"
              onClick={() => void navigator.clipboard.writeText(invitar.data.enlace).then(() => setCopiado(true))}
            >
              {copiado ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
              {copiado ? 'Copiado' : 'Copiar'}
            </Boton>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function PaginaEmpresa() {
  const usuario = useUsuario();
  const equipo = useQuery({ queryKey: ['equipo'], queryFn: api.equipo });
  return (
    <main className="anim-entrar @container mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
      <h1 className="text-xl font-bold sm:text-2xl">{usuario.empresa.nombre}</h1>
      <section className="space-y-4 rounded-xl border border-borde bg-white p-4 sm:p-5">
        <div>
          <h2 className="font-bold">Datos de la empresa</h2>
          <p className="text-sm text-tenue">
            {empresaCompleta(usuario.empresa)
              ? 'Van en cada solicitud y en la orden de compra.'
              : 'Complétalos para poder cotizar. Van en cada solicitud y en la orden de compra.'}
          </p>
        </div>
        <FormularioEmpresa />
      </section>
      <h2 className="text-lg font-bold">Equipo</h2>
      {usuario.rol === 'dueno' ? <Invitar /> : null}
      <Aviso error={equipo.error} />
      {equipo.isPending ? <Cargando /> : null}
      {equipo.data ? (
        <ul className="divide-y divide-borde rounded-xl border border-borde bg-white">
          {equipo.data.usuarios.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <span className="min-w-0">
                <span className="block font-semibold">{u.nombre}</span>
                <span className="block truncate text-tenue">{u.correo}</span>
              </span>
              <span className="shrink-0 text-xs text-tenue sm:text-sm">
                {u.rol === 'dueno' ? 'Dueño de la cuenta' : 'Miembro'}
              </span>
            </li>
          ))}
          {equipo.data.invitaciones.map((i) => (
            <li key={i.correo} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-tenue">
              <span className="min-w-0 truncate">{i.correo}</span>
              <span className="shrink-0 text-xs sm:text-sm">Invitación hasta el {fecha(i.vence)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
