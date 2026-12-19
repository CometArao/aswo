import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Archivo aparte: la política de seguridad no permite scripts dentro del HTML.
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/obras',
        name: 'ASWO Obras',
        short_name: 'ASWO Obras',
        description: 'Agente de abastecimiento para cotizar, comparar y comprar materiales de obra.',
        lang: 'es-CL',
        theme_color: '#0A1B38',
        background_color: '#0A1B38',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        scope: '/',
        start_url: '/obras',
        categories: ['business', 'productivity'],
        icons: [
          { src: 'logo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'logo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'logo-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: 'Mis compras',
            short_name: 'Compras',
            url: '/obras',
            icons: [{ src: 'logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Catálogo de materiales',
            short_name: 'Catálogo',
            url: '/catalogo',
            icons: [{ src: 'logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Mi empresa',
            short_name: 'Empresa',
            url: '/empresa',
            icons: [{ src: 'logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      // Aquí van solo los archivos de la app, para abrirla sin internet. La copia de las compras la lleva lib/copia.ts.
      workbox: {
        globPatterns: ['**/*.{js,css,html}', 'assets/*.svg', 'assets/*latin*.woff2'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
});
