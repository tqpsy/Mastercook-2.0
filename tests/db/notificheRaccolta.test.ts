/**
 * Notifiche della raccolta differenziata: quanti orari e quali, salvati nelle impostazioni della famiglia.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, comando, creaFamiglia, nuovoBanco } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

describe('notifiche della raccolta differenziata', () => {
  it('si salvano nelle impostazioni, sotto notifiche.raccolta; un elenco vuoto le toglie', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const notifiche = async () => (await banco.sql<{ r: unknown }>(`select impostazioni -> 'notifiche' as r from famiglia where id = $1`, [famiglia]))[0].r;

    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00', '21:30'] }))).esito).toBe('applicato');
    expect(await notifiche()).toEqual({ raccolta: { orari: ['20:00', '21:30'] } });

    // Un'altra chiave sotto `notifiche` (futura) non deve sparire quando si toglie `raccolta`.
    await banco.sql(`update famiglia set impostazioni = jsonb_set(impostazioni, '{notifiche,altro}', '"x"') where id = $1`, [famiglia]);
    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: [] }))).esito).toBe('applicato');
    expect(await notifiche()).toEqual({ altro: 'x' });
  });

  it('rifiuta orari fuori formato o troppi', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00', '25:00'] }))).esito).toBe('rifiutato'); // ora fuori range
    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:60'] }))).esito).toBe('rifiutato'); // minuti fuori range
    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00', 1] }))).esito).toBe('rifiutato'); // non testo
    expect((await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00', '20:30', '21:00', '21:30', '22:00'] }))).esito).toBe('rifiutato'); // troppi

    // Niente di tutto questo è stato scritto.
    expect((await banco.sql<{ r: unknown }>(`select impostazioni -> 'notifiche' as r from famiglia where id = $1`, [famiglia]))[0].r).toBeNull();
  });
});
