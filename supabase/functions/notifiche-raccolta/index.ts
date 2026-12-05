// Edge Function «notifiche-raccolta»: richiamata ogni minuto da pg_cron (dentro al database), manda le
// notifiche push della raccolta differenziata a chi le ha attivate in Impostazioni, all'orario scelto. Chi e
// cosa li calcola il database (public.notifiche_raccolta_da_inviare,
// supabase/migrations/..._invio_notifiche_raccolta.sql): qui si manda solo la notifica vera (protocollo Web
// Push, chiavi VAPID del progetto) e si tolgono le iscrizioni scadute (endpoint 404/410: il browser non
// esiste più o si è disiscritto da solo).
// Con `{ prova: true, dispositivo }` (chiamata dall'app, token dell'utente) manda subito una notifica di
// prova a questo dispositivo, senza aspettare l'orario e senza toccare il calendario della raccolta.
// I nomi dei tipi sono gli stessi di src/dominio/raccolta.ts e il testo lo stesso di notificheRaccolta.ts:
// qui sono ripetuti (le Edge Function non importano da src/, come le altre di questo progetto), non derivati.
import webpush from 'npm:web-push@3.6.7';

const NOMI_TIPO: Record<string, string> = {
  organico: 'Organico',
  carta: 'Carta e cartone',
  plastica: 'Plastica e metalli',
  vetro: 'Vetro',
  indifferenziato: 'Indifferenziato',
};

function testoNotifica(tipi: string[]): { titolo: string; corpo: string } {
  const nomi = tipi.map((t) => (NOMI_TIPO[t] ?? t).toLowerCase());
  const elenco = nomi.length > 1 ? `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}` : nomi[0];
  return { titolo: 'Raccolta differenziata', corpo: elenco ? `Stasera porta fuori: ${elenco}.` : 'Niente da portare fuori stasera.' };
}

/** Intestazioni per chiamare il database come servizio: chiave segreta nuova (sb_secret_…) o service_role di prima. */
function accessoServizio(): Record<string, string> {
  try {
    const segrete = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    const chiave = segrete.default ?? Object.values(segrete)[0];
    if (chiave) return { apikey: chiave };
  } catch {
    // Formato inatteso: si prova la chiave di prima.
  }
  const vecchia = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return { apikey: vecchia, authorization: `Bearer ${vecchia}` };
}

interface RigaDovuta {
  famiglia_id: string;
  dispositivo: string;
  endpoint: string;
  chiavi: { p256dh: string; auth: string };
  tipi: string[];
  orario: string;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST' && req.method !== 'GET') return new Response(null, { status: 405 });

  const vapidPubblica = Deno.env.get('VAPID_CHIAVE_PUBBLICA');
  const vapidPrivata = Deno.env.get('VAPID_CHIAVE_PRIVATA');
  const vapidSoggetto = Deno.env.get('VAPID_SOGGETTO');
  if (!vapidPubblica || !vapidPrivata || !vapidSoggetto) {
    return new Response(JSON.stringify({ errore: 'non_configurata' }), { status: 503, headers: { 'content-type': 'application/json' } });
  }
  webpush.setVapidDetails(vapidSoggetto, vapidPubblica, vapidPrivata);

  const url = Deno.env.get('SUPABASE_URL')!;
  const rpc = (nome: string, corpo: unknown) =>
    fetch(`${url}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { ...accessoServizio(), 'content-type': 'application/json' }, body: JSON.stringify(corpo) });

  let corpoRichiesta: { prova?: boolean; dispositivo?: string } = {};
  if (req.method === 'POST') {
    try {
      corpoRichiesta = await req.json();
    } catch {
      // Niente o non JSON: è il giro periodico di pg_cron, nessun corpo.
    }
  }
  if (corpoRichiesta.prova === true) {
    const dispositivo = corpoRichiesta.dispositivo;
    if (typeof dispositivo !== 'string' || dispositivo.length === 0) {
      return new Response(JSON.stringify({ errore: 'dati_non_validi' }), { status: 400, headers: { 'content-type': 'application/json' } });
    }
    // Solo il dispositivo di chi chiama: la riga si legge con il suo accesso (RLS), come nell'app.
    const pubblica = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
    const mio = await fetch(`${url}/rest/v1/rpc/dispositivo_push_mio`, {
      method: 'POST',
      headers: { apikey: pubblica, authorization: req.headers.get('authorization') ?? '', 'content-type': 'application/json' },
      body: JSON.stringify({ p_dispositivo: dispositivo }),
    });
    const righeMio = mio.ok ? ((await mio.json()) as { endpoint: string; chiavi: { p256dh: string; auth: string } }[]) : [];
    if (!righeMio.length) return new Response(JSON.stringify({ errore: 'non_trovato' }), { status: 404, headers: { 'content-type': 'application/json' } });
    try {
      await webpush.sendNotification(
        { endpoint: righeMio[0].endpoint, keys: righeMio[0].chiavi },
        JSON.stringify({ titolo: 'Raccolta differenziata', corpo: 'Prova: se vedi questo messaggio le notifiche funzionano.', prova: true }),
      );
      return new Response(JSON.stringify({ inviata: true }), { headers: { 'content-type': 'application/json' } });
    } catch (e) {
      const stato = (e as { statusCode?: number }).statusCode;
      if (stato === 404 || stato === 410) await rpc('rimuovi_iscrizione_push_scaduta', { p_dispositivo: dispositivo });
      return new Response(JSON.stringify({ errore: 'invio', dettaglio: String(e) }), { status: 502, headers: { 'content-type': 'application/json' } });
    }
  }

  const dovuta = await rpc('notifiche_raccolta_da_inviare', { p_adesso: new Date().toISOString(), p_finestra_minuti: 15 });
  if (!dovuta.ok) {
    return new Response(JSON.stringify({ errore: 'database', dettaglio: await dovuta.text() }), { status: 502, headers: { 'content-type': 'application/json' } });
  }
  const righe = (await dovuta.json()) as RigaDovuta[];

  let inviate = 0;
  let rimosse = 0;
  let errori = 0;
  for (const r of righe) {
    const { titolo, corpo } = testoNotifica(r.tipi);
    try {
      await webpush.sendNotification(
        { endpoint: r.endpoint, keys: r.chiavi },
        JSON.stringify({ titolo, corpo, tipi: r.tipi }),
      );
      inviate++;
    } catch (e) {
      const stato = (e as { statusCode?: number }).statusCode;
      if (stato === 404 || stato === 410) {
        await rpc('rimuovi_iscrizione_push_scaduta', { p_dispositivo: r.dispositivo });
        rimosse++;
      } else {
        errori++;
      }
    }
  }

  return new Response(JSON.stringify({ dovute: righe.length, inviate, rimosse, errori }), { headers: { 'content-type': 'application/json' } });
});
