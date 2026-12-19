import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Cargando } from '../../ui/piezas';
import { useUsuario } from './sesion';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });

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
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-2 text-xs">{invitar.data.enlace}</code>
            <Boton
              estilo="marca"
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

export function PaginaEquipo() {
  const usuario = useUsuario();
  const equipo = useQuery({ queryKey: ['equipo'], queryFn: api.equipo });
  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">Equipo de {usuario.empresa.nombre}</h1>
      {usuario.rol === 'dueno' ? <Invitar /> : null}
      <Aviso error={equipo.error} />
      {equipo.isPending ? <Cargando /> : null}
      {equipo.data ? (
        <ul className="divide-y divide-borde rounded-xl border border-borde bg-white">
          {equipo.data.usuarios.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 p-4 text-sm">
              <span className="min-w-0">
                <span className="block font-semibold">{u.nombre}</span>
                <span className="block truncate text-tenue">{u.correo}</span>
              </span>
              <span className="text-tenue">{u.rol === 'dueno' ? 'Dueño de la cuenta' : 'Miembro'}</span>
            </li>
          ))}
          {equipo.data.invitaciones.map((i) => (
            <li key={i.correo} className="flex items-center justify-between gap-3 p-4 text-sm text-tenue">
              <span className="min-w-0 truncate">{i.correo}</span>
              <span>Invitación hasta el {fecha(i.vence)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
