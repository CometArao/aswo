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
        name: 'ASWO Obras',
        short_name: 'ASWO Obras',
        description: 'De la especificación técnica a una compra lista para aprobar.',
        lang: 'es-CL',
        theme_color: '#0A1B38',
        background_color: '#0A1B38',
        display: 'standalone',
        start_url: '/obras',
        icons: [
          { src: 'logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'logo-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Solo se guardan los archivos de la app. Los datos de las obras, nunca.
      workbox: { navigateFallbackDenylist: [/^\/api/] },
    }),
  ],
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
});
