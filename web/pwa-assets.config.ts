import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Iconos de la PWA generados desde public/icono.png al compilar (NFR-02.1).
// La imagen es un cuadrado oscuro sin esquinas: cada sistema aplica su propio redondeo.
const FONDO = '#17132a'; // el mismo azul noche del icono, para que el relleno no se note

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    // Android recorta el maskable en círculo o "squircle": el margen deja el nombre dentro de la zona segura.
    maskable: { ...minimal2023Preset.maskable, padding: 0.15, resizeOptions: { background: FONDO } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: FONDO } },
  },
  images: ['public/icono.png'],
});
