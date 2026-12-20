import '@fontsource-variable/inter';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ErrorApi } from './lib/api';
import { mantenerCopia } from './lib/copia';
import { iniciarPendientes } from './lib/pendientes';
import { hayInternet } from './lib/red';
import { mantenerVersion } from './lib/version';
import { PaginaCatalogo } from './modules/catalogo/pagina';
import { PaginaCotizaciones } from './modules/cotizaciones/directa';
import { PaginaOrden } from './modules/cotizaciones/orden';
import { PaginaEmpresa } from './modules/cuentas/empresa';
import { Ingresar, Invitacion, Registrar } from './modules/cuentas/ingreso';
import { Privado, SoloSinSesion } from './modules/cuentas/sesion';
import { PaginaInicio } from './modules/obras/inicio';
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
      // Sin internet falla al tiro y se ve lo guardado: en pausa quedaría cargando para siempre.
      networkMode: 'always',
      refetchOnReconnect: true,
      // Reintentar solo sirve si falló la conexión o el servidor.
      retry: (veces, e) => hayInternet() && veces < 2 && !(e instanceof ErrorApi && e.estado >= 400 && e.estado < 500),
    },
    // En pausa, aprobar o pagar saldrían solos al volver la señal. Lo que sí espera está en lib/pendientes.ts.
    mutations: { networkMode: 'always' },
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
      { path: '/obras', element: <PaginaInicio /> },
      { path: '/obras/:id', element: <PaginaObra /> },
      { path: '/obras/:id/orden/:cotizacion', element: <PaginaOrden /> },
      { path: '/cotizaciones', element: <PaginaCotizaciones /> },
      { path: '/cotizaciones/:cotizacion/orden', element: <PaginaOrden /> },
      { path: '/catalogo', element: <PaginaCatalogo /> },
      { path: '/empresa', element: <PaginaEmpresa /> },
    ],
  },
  { path: '*', element: <Navigate to="/obras" replace /> },
]);

mantenerVersion(cache, rutas);

// La copia de este equipo se lee antes de dibujar. Si el navegador no responde, se abre igual.
await Promise.race([
  mantenerCopia(cache).then(() => iniciarPendientes(cache)),
  new Promise((ok) => setTimeout(ok, 2_000)),
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <RouterProvider router={rutas} />
    </QueryClientProvider>
  </StrictMode>,
);
