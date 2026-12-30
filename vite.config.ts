import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Spelet ligger på egen domän, https://newyear.brobeck.it/ (public/CNAME), så base är roten '/'. Det fungerar
// också lokalt (vite, vite preview, e2e) och i Capacitor, som serverar appen från roten. Bygget fungerar
// däremot inte längre under en undermapp som github.io/nyarsmordet/.
// Manifestets färger måste vara literala värden (CSS-variabler fungerar inte där): kvällsbakgrunden ur tokens.css.
/**
 * CSP i bygget (PLAN 8): bara egna filer, Supabase-projektets domän för RPC och Realtime, wasm för den lokala
 * ansiktsigenkänningen, data:/blob: för selfies och kamerabilder. Inte i dev (Vites HMR behöver mer).
 */
function contentSecurityPolicy(supabaseUrl: string | undefined): Plugin {
  const origin = supabaseUrl ? new URL(supabaseUrl).origin : '';
  const connect = ["'self'", origin, origin.replace(/^http/, 'ws')].filter(Boolean).join(' ');
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob: mediastream:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'nm-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig(({ mode }) => ({
  base: '/',
  plugins: [
    react(),
    contentSecurityPolicy(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icons/*.png', 'stickers/*.svg', 'stickers/*.png', 'stickers/extra/*.png', 'hair/*.png', 'hair/*.svg'],
      manifest: {
        name: 'Nyårsmordet',
        short_name: 'Nyårsmordet',
        description: 'Ett mordmysterium för nyårsfesten.',
        lang: 'sv',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#100E0C',
        theme_color: '#100E0C',
        // PNG:erna ritas ur icon.svg med npm run icons (scripts/make-icons.ts).
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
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
}));
