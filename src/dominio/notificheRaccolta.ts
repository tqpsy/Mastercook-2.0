/**
 * Notifiche della raccolta differenziata: quante e a che ora riceverle (Impostazioni → Raccolta differenziata).
 * Si salvano in famiglia.impostazioni.notifiche.raccolta (comando imposta_notifiche_raccolta): un orario in più
 * o in meno è un'altra notifica alla sera prima, con cosa portare fuori per il giorno dopo (dominio/raccolta.ts,
 * promemoriaRaccolta con quando === 'domani'). L'invio vero (chi ha un dispositivo iscritto, a quell'ora, nel
 * fuso dell'Italia) è calcolato sul server: qui c'è solo cosa salvare e il testo della notifica.
 */
import { TIPI_RACCOLTA, type TipoRaccolta } from './raccolta';

export interface ImpostazioniNotificheRaccolta {
  /** Orari "HH:MM" (fuso Italia), ordinati e senza doppioni: uno per ogni notifica che si vuole ricevere. */
  orari: string[];
}

export const NOTIFICHE_RACCOLTA_VUOTE: ImpostazioniNotificheRaccolta = { orari: [] };

/** Oltre non ha senso: sono già promemoria per la stessa sera. */
export const MAX_ORARI_NOTIFICA_RACCOLTA = 4;

const orarioValido = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Le impostazioni salvate, solo gli orari che hanno senso: ordinati, senza doppioni, al più `MAX_ORARI_NOTIFICA_RACCOLTA`. */
export function notificheRaccoltaDa(impostazioni: unknown): ImpostazioniNotificheRaccolta {
  const notifiche = ((impostazioni ?? {}) as Record<string, unknown>).notifiche as Record<string, unknown> | undefined;
  const raccolta = notifiche?.raccolta as Record<string, unknown> | undefined;
  const grezzi = Array.isArray(raccolta?.orari) ? raccolta.orari : [];
  const orari = [...new Set(grezzi.filter(orarioValido))].sort().slice(0, MAX_ORARI_NOTIFICA_RACCOLTA);
  return orari.length ? { orari } : NOTIFICHE_RACCOLTA_VUOTE;
}

/** Titolo e corpo della notifica della sera, dati i tipi da portare fuori per il giorno dopo. */
export function testoNotificaRaccolta(tipi: TipoRaccolta[]): { titolo: string; corpo: string } {
  const nomi = tipi.map((t) => (TIPI_RACCOLTA.find((x) => x.valore === t)?.nome ?? t).toLowerCase());
  const elenco = nomi.length > 1 ? `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}` : nomi[0];
  return { titolo: 'Raccolta differenziata', corpo: elenco ? `Stasera porta fuori: ${elenco}.` : 'Niente da portare fuori stasera.' };
}
