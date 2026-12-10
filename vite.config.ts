import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pacchetto from './package.json';
import { leggiNovita } from './src/ui/novita';

/** Data e ora di questa costruzione: la stessa nella pagina (`__COSTRUITA_IL__`) e in `versione.json`. */
const costruitaIl = new Date().toISOString();

function git(argomenti: string): string {
  return execSync(`git ${argomenti}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

/**
 * Gli ultimi aggiornamenti, dai titoli dei commit. A ogni pubblicazione il robot mette un commit «Versione X»
 * e l'app si costruisce da lì: le modifiche tra un commit di versione e il precedente sono quelle della versione.
 * Il numero della PR è nel titolo (squash) o nel commit di unione «Merge pull request #N». Senza git la lista è vuota.
 */
function novita() {
  try {
    const versioni = git('log --grep="^Versione [0-9]" --format=%H%x09%s -n 60')
      .split('\n')
      .map((riga) => {
        const [hash = '', titolo = ''] = riga.split('\t');
        return { hash, versione: /^Versione (\d+\.\d+\.\d+)/.exec(titolo)?.[1] ?? '' };
      })
      .filter((v) => v.hash && v.versione)
      // Dal più recente: ogni commit di versione parte da quello precedente, quindi l'ordine dei numeri è anche quello della storia.
      .sort((a, b) => b.versione.localeCompare(a.versione, 'en', { numeric: true }));
    const righe: string[] = [];
    // Dopo l'ultimo commit di versione (solo in sviluppo): modifiche non ancora pubblicate, senza numero.
    const tratti = [{ versione: '', fine: 'HEAD', inizio: versioni[0]?.hash }];
    // Il tratto più vecchio non ha un commit di versione prima: con una storia tagliata sarebbe una versione sbagliata, meglio nessun numero.
    versioni.forEach((v, i) => tratti.push({ versione: versioni[i + 1] ? v.versione : '', fine: v.hash, inizio: versioni[i + 1]?.hash }));
    for (const { versione, fine, inizio } of tratti) {
      const intervallo = inizio ? `${inizio}..${fine}` : fine;
      const prDelleUnioni = new Map<string, string>();
      for (const unione of git(`log --merges --format=%H%x09%s ${intervallo}`).split('\n')) {
        const [hash = '', titolo = ''] = unione.split('\t');
        const pr = /^Merge pull request #(\d+)/.exec(titolo)?.[1];
        if (!pr) continue;
        for (const commit of git(`rev-list ${hash}^1..${hash}^2`).split('\n')) if (commit) prDelleUnioni.set(commit, pr);
      }
      for (const riga of git(`log --no-merges --format=%H%x09%cs%x09%s -n 60 ${intervallo}`).split('\n')) {
        const [hash = '', data = '', ...titolo] = riga.split('\t');
        if (hash) righe.push([versione, data, titolo.join('\t'), prDelleUnioni.get(hash) ?? ''].join('\t'));
      }
      if (righe.length >= 60) break;
    }
    return leggiNovita(righe.join('\n'));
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
