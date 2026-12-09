import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pacchetto from './package.json';
import { leggiNovita } from './src/ui/novita';

/** Data e ora di questa costruzione: la stessa nella pagina (`__COSTRUITA_IL__`) e in `versione.json`. */
const costruitaIl = new Date().toISOString();

/** Gli ultimi aggiornamenti, dai titoli dei commit; senza git (o senza storia) la lista resta vuota e la tendina non si mostra. */
function novita() {
  try {
    return leggiNovita(execSync('git log --no-merges -n 80 --format=%cs%x09%s', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    return [];
  }
}

export default defineConfig({
  base: '/Mastercook-2.0/',
  // PGlite carica da sé i suoi file (wasm e dati): Vite non deve preimpacchettarlo.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  // I motori caricati per indirizzo (pdf.js per i PDF, onnxruntime per PaddleOCR) escono come .js e non .mjs: un .mjs servito
  // con un tipo diverso da JavaScript il browser non lo esegue, e la lettura del PDF o della foto non parte.
  build: {
    rollupOptions: {
      output: { assetFileNames: (asset) => (asset.names?.[0] ?? asset.name ?? '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]' },
    },
  },
  // Numero di versione (da package.json) e data della versione, mostrati in Impostazioni accanto a «Aggiorna l’app».
  define: {
    __COSTRUITA_IL__: JSON.stringify(costruitaIl), __VERSIONE_PACCHETTO__: JSON.stringify(pacchetto.version),
    __NOVITA__: JSON.stringify(novita()),
  },
  plugins: [
    react(),
    // Il tasto «Aggiorna l’app» chiede al server questa data per capire se la pagina aperta è rimasta indietro
    // (il service worker nuovo si attiva da solo all'apertura, ma la pagina resta la vecchia finché non si ricarica).
    // È un .json: non entra nella cache del service worker (globPatterns), così si legge sempre quella pubblicata.
    {
      name: 'versione-pubblicata',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'versione.json', source: JSON.stringify({ costruita_il: costruitaIl }) });
      },
    },
    VitePWA({
      // L'app nuova si attiva da sola alla riapertura; il blocco di versione del server impedisce
      // comunque a una versione vecchia di scrivere.
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icona.svg'],
      manifest: {
        name: 'Mastercook',
        short_name: 'Mastercook',
        description: 'Pasti, spesa, casa e scadenze della famiglia',
        lang: 'it',
        // Colore della barra di sistema in basso su Android (app installata): antracite come la barra delle schede.
        theme_color: '#2b2c2e',
        // Sfondo petrolio come l'icona: se il telefono mette l'icona su un fondo, il fondo è dello stesso colore.
        background_color: '#12656f',
        display: 'fullscreen',
        start_url: '/Mastercook-2.0/',
        scope: '/Mastercook-2.0/',
        icons: [
          // Icone piene fino ai bordi (niente angoli trasparenti): Android le ritaglia nella sua forma
          // invece di rimpicciolirle su un fondo bianco o nero.
          { src: 'icona-192.png?v=3', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icona-512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icona-maschera-192.png?v=3', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icona-maschera-512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Notifiche push della raccolta differenziata (public/notifiche-sw.js): il service worker generato
        // non ha un suo modo di ascoltare push e click, quindi lo importa.
        importScripts: ['notifiche-sw.js'],
        // Il database delle famiglie tenute sul telefono (PGlite, circa 17 MB): non si scarica in anticipo per tutti,
        // ma la prima volta che serve resta in cache, così poi funziona anche senza rete.
        // I caratteri (Outfit e Figtree) stanno nell'app: niente richieste a Google, e funzionano anche senza rete.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['**/anteprima-link.png', '**/pglite*', '**/initdb*', '**/motore.worker*', '**/modelli-ocr/**', '**/ort-wasm*', '**/pdf.worker*', '**/assets/pdf-*.js'],
        runtimeCaching: [
          // Lettura degli scontrini (PaddleOCR): modelli e motore si scaricano alla prima foto, poi restano in cache.
          {
            urlPattern: ({ url }) => /\/modelli-ocr\/|\/assets\/ort-wasm[^/]*\.wasm$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'mastercook-lettura-scontrini', expiration: { maxEntries: 8 } },
          },
          // Scontrino come PDF (pdf.js): il motore che legge il PDF si scarica la prima volta che serve, poi resta in cache.
          {
            urlPattern: ({ url }) => /\/assets\/pdf(\.worker)?[-.][^/]*\.m?js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'mastercook-lettura-pdf', expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => /\/assets\/((pglite|initdb)[^/]*\.(wasm|data)|motore\.worker[^/]*\.js)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'mastercook-database-locale', expiration: { maxEntries: 6 } },
          },
        ],
      },
    }),
  ],
});
