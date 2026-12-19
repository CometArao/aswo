import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { Usuario } from '@aswo/contracts';
import { api } from '../../lib/api';
import logo from '../../ui/logo.svg';
import { Aviso, Boton, Campo, Cargando } from '../../ui/piezas';
import { useEntrar } from './sesion';

function Marco({ titulo, children, pie }: { titulo: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-marca px-4 py-10">
      <img src={logo} alt="ASWO" className="mb-6 w-44" />
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <h1 className="mb-5 text-center text-xl font-bold">{titulo}</h1>
        {children}
      </div>
      {pie ? <p className="mt-5 text-sm text-sobre-marca">{pie}</p> : null}
    </main>
  );
}

/** Formulario que envía sus campos por nombre y entra a la cuenta. */
function Formulario({
  boton,
  enviar,
  children,
}: {
  boton: string;
  enviar: (datos: Record<string, string>) => Promise<Usuario>;
  children: ReactNode;
}) {
  const entrar = useEntrar();
  const envio = useMutation({ mutationFn: enviar, onSuccess: entrar });
  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    envio.mutate(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
  };
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      {children}
      <Aviso error={envio.error} />
      <Boton type="submit" cargando={envio.isPending} className="h-12 w-full">
        {boton}
      </Boton>
    </form>
  );
}

const ClaveNueva = () => (
  <Campo
    etiqueta="Contraseña"
    name="clave"
    type="password"
    autoComplete="new-password"
    minLength={10}
    maxLength={128}
    ayuda="Al menos 10 caracteres."
    required
  />
);

const Enlace = ({ a, children }: { a: string; children: ReactNode }) => (
  <Link to={a} className="font-semibold text-white underline underline-offset-4">
    {children}
  </Link>
);

export function Ingresar() {
  return (
    <Marco
      titulo="Inicia sesión"
      pie={
        <>
          ¿No tienes cuenta? <Enlace a="/registro">Crea la de tu empresa</Enlace>
        </>
      }
    >
      <Formulario boton="Entrar" enviar={(d) => api.ingresar({ correo: d.correo!, clave: d.clave! })}>
        <Campo etiqueta="Correo" name="correo" type="email" autoComplete="email" required />
        <Campo etiqueta="Contraseña" name="clave" type="password" autoComplete="current-password" required />
      </Formulario>
    </Marco>
  );
}

export function Registrar() {
  return (
    <Marco
      titulo="Crea la cuenta de tu empresa"
      pie={
        <>
          ¿Ya tienes cuenta? <Enlace a="/ingresar">Inicia sesión</Enlace>
        </>
      }
    >
      <Formulario
        boton="Crear cuenta"
        enviar={(d) => api.registrar({ empresa: d.empresa!, nombre: d.nombre!, correo: d.correo!, clave: d.clave! })}
      >
        <Campo etiqueta="Empresa" name="empresa" autoComplete="organization" minLength={2} maxLength={80} required />
        <Campo etiqueta="Tu nombre" name="nombre" autoComplete="name" minLength={2} maxLength={80} required />
        <Campo etiqueta="Correo" name="correo" type="email" autoComplete="email" required />
        <ClaveNueva />
      </Formulario>
    </Marco>
  );
}

/** El token viene después del #: el navegador no lo manda al servidor al abrir el enlace. */
export function Invitacion() {
  const [token] = useState(useLocation().hash.slice(1));
  const invitacion = useQuery({
    queryKey: ['invitacion', token],
    queryFn: () => api.invitacion(token),
    retry: false,
    staleTime: Infinity,
  });
  if (invitacion.isPending) return <Cargando />;
  if (invitacion.error) {
    return (
      <Marco titulo="No se pudo abrir la invitación" pie={<Enlace a="/ingresar">Ir al inicio de sesión</Enlace>}>
        <Aviso error={invitacion.error} />
      </Marco>
    );
  }
  const { empresa, correo } = invitacion.data;
  return (
    <Marco titulo={`Únete a ${empresa}`}>
      <Formulario boton="Unirme" enviar={(d) => api.aceptar({ token, nombre: d.nombre!, clave: d.clave! })}>
        <Campo etiqueta="Correo" type="email" autoComplete="username" value={correo} readOnly />
        <Campo etiqueta="Tu nombre" name="nombre" autoComplete="name" minLength={2} maxLength={80} required />
        <ClaveNueva />
      </Formulario>
    </Marco>
  );
}
