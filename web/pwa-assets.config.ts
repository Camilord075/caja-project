import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Iconos de la PWA generados desde public/icono.svg al compilar (NFR-02.1).
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: minimal2023Preset,
  images: ['public/icono.svg'],
});
