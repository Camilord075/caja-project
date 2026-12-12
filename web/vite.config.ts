/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // injectThemeColor: false — el único <meta name="theme-color"> es el de index.html, que ajusta el tema (NFR-14.9).
      pwaAssets: { config: true, overrideManifestIcons: true, injectThemeColor: false },
      manifest: {
        name: 'Kioski',
        short_name: 'Kioski',
        description: 'Ventas y cuadre de caja',
        lang: 'es-CO',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0b0c0e',
        background_color: '#0b0c0e',
      },
      workbox: {
        navigateFallback: '/index.html',
        // NOTIF-03, NOTIF-04: push y clic en la notificación (design.md §19.6). Va en public/ y se precarga.
        importScripts: ['sw-notificaciones.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}', '**/*-latin-wght-normal-*.woff2'],
        // exceljs (~260 KB gzip) solo lo usa el admin al exportar: no se precarga en cada instalación.
        // icono.png (~600 KB) es solo la fuente de los iconos generados: no se precarga.
        globIgnores: ['**/exportar-*.js', 'icono.png'],
        runtimeCaching: [
          {
            // Fotos públicas de productos (NFR-03): CacheFirst, nombres únicos por subida.
            urlPattern: ({ url }) => url.pathname.includes('/storage/v1/object/public/productos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fotos-productos',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    // El único chunk grande es exceljs, que se carga bajo demanda en Exportar (NFR-08.2).
    chunkSizeWarningLimit: 1000,
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/pruebas/setup.ts'],
  },
});
