// Notifiche push della raccolta differenziata (src/piattaforma/notifichePush.ts, Impostazioni): caricato nel
// service worker generato da vite-plugin-pwa con workbox.importScripts (vite.config.ts), perché il service
// worker normale (workbox, strategia generateSW) non ha un suo modo per ascoltare push e click.
// Il testo (titolo, corpo) arriva già pronto dalla funzione «notifiche-raccolta»: qui solo si mostra e, al
// tocco, si apre l'app (o si va in primo piano se è già aperta in una scheda).
self.addEventListener('push', (event) => {
  let dati = { titolo: 'Raccolta differenziata', corpo: '' };
  try {
    if (event.data) dati = event.data.json();
  } catch {
    // testo non valido: resta il titolo di base
  }
  event.waitUntil(
    self.registration.showNotification(dati.titolo, {
      body: dati.corpo,
      // Un'icona dedicata (bidone bianco su sfondo verde petrolio, icona-raccolta.svg), non quella dell'app:
      // la notifica è sempre della raccolta differenziata, mai di qualcos'altro.
      icon: 'icona-raccolta-192.png',
      // Il badge (barra di stato di Android) vuole una sagoma bianca su trasparente: il sistema la ricolora
      // da solo. L'icona a colori usata qui prima diventava un quadratino teal pieno, poco riconoscibile.
      badge: 'icona-badge-192.png',
      tag: 'raccolta-differenziata',
      data: { url: self.registration.scope },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((finestre) => {
      const aperta = finestre.find((f) => f.url.startsWith(url));
      return aperta ? aperta.focus() : self.clients.openWindow(url);
    }),
  );
});
