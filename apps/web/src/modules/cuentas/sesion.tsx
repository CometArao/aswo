import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Building2, LogOut, MessagesSquare, Search } from 'lucide-react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import type { Usuario } from '@aswo/contracts';
import { api, ErrorApi } from '../../lib/api';
import { borrarCopia } from '../../lib/copia';
import { cola, soloDe, usePendientes } from '../../lib/pendientes';
import { BotonInstalar } from '../../lib/pwa';
import { useInternet } from '../../lib/red';
import { AvisoSinConexion } from '../../lib/sin-internet';
import logo from '../../ui/logo.svg';
import { Aviso, Boton, Cargando } from '../../ui/piezas';

export const SESION = ['sesion'];

const useSesion = () =>
  useQuery({
    queryKey: SESION,
    queryFn: () =>
      api.sesion().catch(async (e: unknown) => {
        if (e instanceof ErrorApi && e.estado === 401) {
          // Lo pendiente se queda: sale cuando la misma persona vuelva a entrar.
          await borrarCopia();
          return null;
        }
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
    void borrarCopia();
    void soloDe(usuario.id);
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
  { a: '/obras', texto: 'Compras', Icono: MessagesSquare },
  { a: '/catalogo', texto: 'Catálogo', Icono: Search },
  { a: '/empresa', texto: 'Empresa', Icono: Building2 },
];

export function Privado() {
  const cache = useQueryClient();
  const ir = useNavigate();
  const { pathname } = useLocation();
  const { data: usuario, isPending, error, refetch } = useSesion();
  const internet = useInternet();
  const { items } = usePendientes();
  // Lo que quedó en espera sale recién cuando se sabe quién entró.
  const quien = usuario?.id;
  useEffect(() => {
    if (quien) void cola.enviar();
  }, [quien]);
  if (isPending) return <Cargando />;
  // Sin internet se sigue con la sesión guardada en este equipo.
  if (error && !usuario) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <Aviso error={error} />
        <Boton onClick={() => void refetch()}>Intentar de nuevo</Boton>
      </main>
    );
  }
  if (!usuario) return <Navigate to="/ingresar" replace />;

  const salir = async () => {
    if (items.length && !window.confirm('Tienes cosas en espera que no se han enviado. Si cierras la sesión, se pierden. ¿Cerrar igual?')) return;
    await api.salir();
    cache.clear();
    await Promise.all([borrarCopia(), soloDe(null)]);
    void ir('/ingresar', { replace: true });
  };

  const esObra = /^\/obras\/[^/]+\/?$/.test(pathname);
  const esInicio = /^\/obras\/?$/.test(pathname);
  const conBarraMovil = !esObra && !pathname.includes('/orden');

  return (
    <div
      className={`flex flex-col ${
        esObra
          ? 'fixed inset-0 overflow-hidden'
          : esInicio
            ? 'relative min-h-dvh md:fixed md:inset-0 md:overflow-hidden'
            : 'relative min-h-dvh'
      }`}
    >
      <header className="seguro-arriba seguro-lados sticky top-0 z-20 shrink-0 bg-marca text-white md:static print:hidden">
        <div className="mx-auto flex h-14 items-center gap-2 px-3 md:h-16 md:gap-5 md:px-4">
          <Link to="/obras" aria-label="Ir a tus compras" className="shrink-0">
            <img src={logo} alt="ASWO" className="w-20 md:w-28" />
          </Link>
          <span className="min-w-0 flex-1 truncate text-xs text-sobre-marca md:hidden">{usuario.empresa.nombre}</span>
          <nav className="hidden flex-1 gap-1 md:flex" aria-label="Principal">
            {PAGINAS.map(({ a, texto, Icono }) => (
              <NavLink
                key={a}
                to={a}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors ${
                    isActive ? 'bg-white/10 text-white' : 'text-sobre-marca hover:text-white'
                  }`
                }
              >
                <Icono size={18} aria-hidden />
                {texto}
              </NavLink>
            ))}
          </nav>
          <BotonInstalar compacto />
          <p className="hidden text-right text-sm leading-tight lg:block">
            <span className="block font-semibold">{usuario.nombre}</span>
            <span className="text-xs text-sobre-marca">{usuario.empresa.nombre}</span>
          </p>
          <button
            type="button"
            onClick={() => void salir().catch(() => undefined)}
            disabled={!internet}
            aria-label="Cerrar sesión"
            title={internet ? 'Cerrar sesión' : 'Para cerrar la sesión necesitas internet'}
            className="disabled:opacity-40 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sobre-marca hover:bg-white/10 hover:text-white"
          >
            <LogOut size={20} />
          </button>
        </div>
      </header>
      <AvisoSinConexion />
      <div className={`flex min-h-0 flex-1 flex-col ${esObra ? 'overflow-hidden' : esInicio ? 'md:overflow-hidden' : ''}`}>
        <Outlet context={usuario} />
      </div>
      {conBarraMovil ? (
        <nav
          aria-label="Navegación principal"
          className="seguro-abajo seguro-lados sticky bottom-0 z-20 shrink-0 border-t border-borde bg-white md:hidden print:hidden"
        >
          <div className="grid grid-cols-3">
            {PAGINAS.map(({ a, texto, Icono }) => (
              <NavLink
                key={a}
                to={a}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
                    isActive ? 'text-marca' : 'text-tenue hover:text-marca'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-12 items-center justify-center rounded-full ${
                        isActive ? 'bg-acento-fondo text-marca' : ''
                      }`}
                    >
                      <Icono size={20} aria-hidden />
                    </span>
                    <span>{texto}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
