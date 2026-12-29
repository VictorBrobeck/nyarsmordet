import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relativ base så att samma bygge fungerar på GitHub Pages (/repo/), lokalt och i Capacitor.
// Manifestets färger måste vara literala värden (CSS-variabler fungerar inte där): kvällsbakgrunden ur tokens.css.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'stickers/*.svg', 'stickers/*.png', 'stickers/extra/*.png'],
      manifest: {
        name: 'Nyårsmordet',
        short_name: 'Nyårsmordet',
        description: 'Ett mordmysterium för nyårsfesten.',
        lang: 'sv',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#100E0C',
        theme_color: '#100E0C',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ttf,woff2,json}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  build: { target: 'es2022' },
  // Värdens fallgenerering körs i en modul-Worker som laddar världen lazy.
  worker: { format: 'es' },
});
