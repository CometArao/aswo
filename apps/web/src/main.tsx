import '@fontsource-variable/inter';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ErrorApi } from './lib/api';
import { PaginaCatalogo } from './modules/catalogo/buscador';
import { PaginaCotizaciones, PaginaNueva } from './modules/cotizaciones/directa';
import { PaginaOrden } from './modules/cotizaciones/orden';
import { PaginaEquipo } from './modules/cuentas/equipo';
import { Ingresar, Invitacion, Registrar } from './modules/cuentas/ingreso';
import { Privado, SoloSinSesion } from './modules/cuentas/sesion';
import { PaginaCotizar } from './modules/obras/cotizar';
import { PaginaObras } from './modules/obras/lista';
import { PaginaObra } from './modules/obras/obra';
import './ui/estilos.css';

/** Si la sesión venció a mitad de camino, se vuelve a preguntar y la app lleva al ingreso. */
const siVencio = (e: Error) => {
  if (e instanceof ErrorApi && e.estado === 401) void cache.invalidateQueries({ queryKey: ['sesion'] });
};

const cache: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: siVencio }),
  mutationCache: new MutationCache({ onError: siVencio }),
  defaultOptions: {
    queries: {
      // Reintentar solo sirve si falló la conexión o el servidor.
      retry: (veces, e) => veces < 2 && !(e instanceof ErrorApi && e.estado >= 400 && e.estado < 500),
    },
  },
});

const rutas = createBrowserRouter([
  {
    element: <SoloSinSesion />,
    children: [
      { path: '/ingresar', element: <Ingresar /> },
      { path: '/registro', element: <Registrar /> },
    ],
  },
  { path: '/invitacion', element: <Invitacion /> },
  {
    element: <Privado />,
    children: [
      { path: '/obras', element: <PaginaObras /> },
      { path: '/obras/:id', element: <PaginaObra /> },
      { path: '/obras/:id/cotizar', element: <PaginaCotizar /> },
      { path: '/obras/:id/orden/:cotizacion', element: <PaginaOrden /> },
      { path: '/cotizaciones', element: <PaginaCotizaciones /> },
      { path: '/cotizaciones/nueva', element: <PaginaNueva /> },
      { path: '/cotizaciones/:cotizacion/orden', element: <PaginaOrden /> },
      { path: '/catalogo', element: <PaginaCatalogo /> },
      { path: '/equipo', element: <PaginaEquipo /> },
    ],
  },
  { path: '*', element: <Navigate to="/obras" replace /> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <RouterProvider router={rutas} />
    </QueryClientProvider>
  </StrictMode>,
);
