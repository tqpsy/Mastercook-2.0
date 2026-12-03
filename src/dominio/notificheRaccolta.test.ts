import { describe, expect, it } from 'vitest';
import { MAX_ORARI_NOTIFICA_RACCOLTA, NOTIFICHE_RACCOLTA_VUOTE, notificheRaccoltaDa, testoNotificaRaccolta } from './notificheRaccolta';

describe('notifiche della raccolta differenziata', () => {
  it('senza impostazioni: nessun orario', () => {
    expect(notificheRaccoltaDa(undefined)).toEqual(NOTIFICHE_RACCOLTA_VUOTE);
    expect(notificheRaccoltaDa({ notifiche: { raccolta: {} } })).toEqual(NOTIFICHE_RACCOLTA_VUOTE);
  });

  it('orari: solo quelli validi, ordinati, senza doppioni', () => {
    const r = notificheRaccoltaDa({ notifiche: { raccolta: { orari: ['21:30', '08:00', '20:00', '20:00', '24:00', '8:00', 'ore venti'] } } });
    expect(r).toEqual({ orari: ['08:00', '20:00', '21:30'] });
  });

  it('al più MAX_ORARI_NOTIFICA_RACCOLTA orari', () => {
    const tanti = Array.from({ length: 10 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
    const r = notificheRaccoltaDa({ notifiche: { raccolta: { orari: tanti } } });
    expect(r.orari).toHaveLength(MAX_ORARI_NOTIFICA_RACCOLTA);
  });

  it('testo: un solo tipo', () => {
    expect(testoNotificaRaccolta(['indifferenziato'])).toEqual({ titolo: 'Raccolta differenziata', corpo: 'Stasera porta fuori: indifferenziato.' });
  });

  it('testo: più tipi', () => {
    expect(testoNotificaRaccolta(['carta', 'plastica', 'vetro'])).toEqual({
      titolo: 'Raccolta differenziata',
      corpo: 'Stasera porta fuori: carta e cartone, plastica e metalli e vetro.',
    });
  });

  it('testo: nessun tipo', () => {
    expect(testoNotificaRaccolta([])).toEqual({ titolo: 'Raccolta differenziata', corpo: 'Niente da portare fuori stasera.' });
  });
});
