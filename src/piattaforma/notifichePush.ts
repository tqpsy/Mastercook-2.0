/**
 * Notifiche push della raccolta differenziata: iscrizione di questo dispositivo (API Push del browser) e
 * disiscrizione. Il permesso lo chiede il browser; quanti orari e quali li scelgono in Impostazioni (comando
 * imposta_notifiche_raccolta, src/dominio/notificheRaccolta.ts). L'invio vero lo fa il server
 * (supabase/functions/notifiche-raccolta): qui c'è solo l'iscrizione, niente da fare per riceverle davvero.
 */
import { VAPID_CHIAVE_PUBBLICA } from '../config';
import { idDispositivo } from '../dati/contesto';
import { supabase } from './supabase';

export function pushSupportato(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** La chiave pubblica VAPID (base64url) come bytes, per applicationServerKey. */
function chiaveServerBytes(chiave: string): Uint8Array {
  const base64 = (chiave + '='.repeat((4 - (chiave.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const grezzo = atob(base64);
  return Uint8Array.from(grezzo, (c) => c.charCodeAt(0));
}

/** Il permesso del browser e se questo dispositivo è davvero iscritto (senza chiedere niente). */
export async function statoNotifichePush(): Promise<{ permesso: NotificationPermission; iscritto: boolean }> {
  if (!pushSupportato()) return { permesso: 'denied', iscritto: false };
  const registrazione = await navigator.serviceWorker.ready.catch(() => null);
  const iscrizione = registrazione ? await registrazione.pushManager.getSubscription().catch(() => null) : null;
  return { permesso: Notification.permission, iscritto: !!iscrizione };
}

/** Chiede il permesso (se non già dato o negato) e iscrive questo dispositivo per questa famiglia. */
export async function abilitaNotifichePush(famiglia: string): Promise<'attivata' | 'negata' | 'non_supportata'> {
  if (!pushSupportato()) return 'non_supportata';
  let permesso = Notification.permission;
  if (permesso === 'default') permesso = await Notification.requestPermission();
  if (permesso !== 'granted') return 'negata';

  const registrazione = await navigator.serviceWorker.ready;
  let iscrizione = await registrazione.pushManager.getSubscription();
  iscrizione ??= await registrazione.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveServerBytes(VAPID_CHIAVE_PUBBLICA) as BufferSource });

  const chiavi = iscrizione.toJSON().keys as { p256dh: string; auth: string };
  const { error } = await supabase().rpc('registra_notifica_push', {
    p_famiglia: famiglia,
    p_dispositivo: idDispositivo(),
    p_endpoint: iscrizione.endpoint,
    p_chiavi: chiavi,
  });
  if (error) throw error;
  return 'attivata';
}

/** Manda subito una notifica di prova a questo dispositivo, senza aspettare l'orario scelto. */
export async function provaNotificaPush(): Promise<'inviata' | 'non_iscritto' | 'errore'> {
  const { data, error } = await supabase().functions.invoke('notifiche-raccolta', { body: { prova: true, dispositivo: idDispositivo() } });
  if (error) return (error as { context?: Response }).context?.status === 404 ? 'non_iscritto' : 'errore';
  return (data as { inviata?: boolean })?.inviata ? 'inviata' : 'errore';
}

/** Disiscrive questo dispositivo: toglie l'iscrizione sul server e quella del browser. */
export async function disabilitaNotifichePush(): Promise<void> {
  try {
    await supabase().rpc('rimuovi_notifica_push', { p_dispositivo: idDispositivo() });
  } catch {
    // tolta solo sul browser: va bene lo stesso, non resterà iscritta
  }
  if (!pushSupportato()) return;
  const registrazione = await navigator.serviceWorker.ready.catch(() => null);
  const iscrizione = registrazione ? await registrazione.pushManager.getSubscription().catch(() => null) : null;
  await iscrizione?.unsubscribe().catch(() => false);
}
