import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ClipboardList, LogOut, Search, Users } from 'lucide-react';
import { Link, Navigate, NavLink, Outlet, useNavigate, useOutletContext } from 'react-router';
import type { Usuario } from '@aswo/contracts';
import { api, ErrorApi } from '../../lib/api';
import logo from '../../ui/logo.svg';
import { Aviso, Boton, Cargando } from '../../ui/piezas';

const SESION = ['sesion'];

const useSesion = () =>
  useQuery({
    queryKey: SESION,
    queryFn: () =>
      api.sesion().catch((e: unknown) => {
        if (e instanceof ErrorApi && e.estado === 401) return null;
        throw e;
      }),
    staleTime: 5 * 60_000,
  });

/** Guarda la sesión recién abierta y descarta lo que hubiera de otra cuenta. */
export function useEntrar() {
  const cache = useQueryClient();
  const ir = useNavigate();
  return (usuario: Usuario) => {
    cache.clear();
    cache.setQueryData(SESION, usuario);
    void ir('/obras', { replace: true });
  };
}

export const useUsuario = () => useOutletContext<Usuario>();

/** Páginas de ingreso: con sesión abierta no tienen sentido. */
export function SoloSinSesion() {
  const { data, isPending } = useSesion();
  if (isPending) return <Cargando />;
  return data ? <Navigate to="/obras" replace /> : <Outlet />;
}

const PAGINAS = [
  { a: '/obras', texto: 'Obras', Icono: Building2 },
  { a: '/cotizaciones', texto: 'Cotizar', Icono: ClipboardList },
  { a: '/catalogo', texto: 'Catálogo', Icono: Search },
  { a: '/equipo', texto: 'Equipo', Icono: Users },
];

export function Privado() {
  const cache = useQueryClient();
  const ir = useNavigate();
  const { data: usuario, isPending, error, refetch } = useSesion();
  if (isPending) return <Cargando />;
  if (error) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <Aviso error={error} />
        <Boton onClick={() => void refetch()}>Intentar de nuevo</Boton>
      </main>
    );
  }
  if (!usuario) return <Navigate to="/ingresar" replace />;

  const salir = async () => {
    await api.salir();
    cache.clear();
    void ir('/ingresar', { replace: true });
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-marca text-white print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-3 sm:gap-6 sm:px-4">
          <Link to="/obras" aria-label="Ir a las obras">
            <img src={logo} alt="ASWO" className="w-16 sm:w-28" />
          </Link>
          <nav className="flex flex-1 gap-1" aria-label="Principal">
            {PAGINAS.map(({ a, texto, Icono }) => (
              <NavLink
                key={a}
                to={a}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-sm font-semibold sm:px-3 ${
                    isActive ? 'bg-white/10 text-white' : 'text-sobre-marca hover:text-white'
                  }`
                }
              >
                <Icono size={18} className="hidden sm:block" aria-hidden />
                {texto}
              </NavLink>
            ))}
          </nav>
          <p className="hidden text-right text-sm leading-tight md:block">
            <span className="block font-semibold">{usuario.nombre}</span>
            <span className="text-xs text-sobre-marca">{usuario.empresa.nombre}</span>
          </p>
          <button
            type="button"
            onClick={() => void salir()}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-sobre-marca hover:text-white"
          >
            <LogOut size={20} />
          </button>
        </div>
      </header>
      <Outlet context={usuario} />
    </div>
  );
}
