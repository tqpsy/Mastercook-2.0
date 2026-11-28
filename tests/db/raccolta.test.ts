/**
 * Raccolta differenziata: il calendario a regole (settimanale, a settimane alterne, mensile, per zona) più
 * le eccezioni delle festività, salvato nelle impostazioni della famiglia.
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

describe('raccolta differenziata: calendario a regole', () => {
  it('si salva nelle impostazioni, si toglie con null; solo regole ed eccezioni che hanno senso', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const raccolta = async () => (await banco.sql<{ r: unknown }>(`select impostazioni -> 'raccolta' as r from famiglia where id = $1`, [famiglia]))[0].r;

    const scelta = {
      regole: [
        { id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
        { id: 'r2', tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-12-02' },
        { id: 'r3', tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 },
      ],
      eccezioni: [
        { id: 'e1', data: '2026-12-25', azione: 'salta' },
        { id: 'e2', data: '2026-12-26', azione: 'sposta', nuovaData: '2026-12-27', tipi: ['organico'] },
        { id: 'e3', data: '2026-12-31', azione: 'aggiungi', tipi: ['vetro'] },
      ],
      zone: [],
    };
    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: scelta }))).esito).toBe('applicato');
    expect(await raccolta()).toEqual(scelta);

    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: null }))).esito).toBe('applicato');
    expect(await raccolta()).toBeNull();
  });

  it('rifiuta regole senza senso: niente è scritto', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const base = { regole: [] as unknown[], eccezioni: [] as unknown[], zone: [] as unknown[] };
    const rifiutata = async (regola: Record<string, unknown>) =>
      (await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { ...base, regole: [{ id: 'r1', tipo: 'organico', giorni: [1], frequenza: 'ogni_settimana', ...regola }] } }))).esito;

    expect(await rifiutata({ tipo: 'umido' })).toBe('rifiutato'); // tipo sconosciuto
    expect(await rifiutata({ giorni: [7] })).toBe('rifiutato'); // giorno fuori range
    expect(await rifiutata({ giorni: [] })).toBe('rifiutato'); // nessun giorno
    expect(await rifiutata({ frequenza: 'ogni_n_settimane' })).toBe('rifiutato'); // manca ogni e ancora
    expect(await rifiutata({ frequenza: 'ogni_n_settimane', ogni: 2, ancora: 'non una data' })).toBe('rifiutato');
    expect(await rifiutata({ frequenza: 'ogni_n_settimane', ogni: 1, ancora: '2026-12-02' })).toBe('rifiutato'); // ogni troppo piccolo
    expect(await rifiutata({ frequenza: 'mensile' })).toBe('rifiutato'); // manca occorrenza
    expect(await rifiutata({ frequenza: 'mensile', occorrenza: 0 })).toBe('rifiutato');
    expect(await rifiutata({ zona: 'nord' })).toBe('rifiutato'); // zona che non esiste

    // Niente di tutto questo è stato scritto.
    expect((await banco.sql<{ r: unknown }>(`select impostazioni -> 'raccolta' as r from famiglia where id = $1`, [famiglia]))[0].r).toBeNull();
  });

  it('rifiuta eccezioni senza senso, e la forma vecchia (un giorno per tipo)', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const base = { regole: [] as unknown[], zone: [] as unknown[] };
    const rifiutata = async (eccezione: Record<string, unknown>) =>
      (await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { ...base, eccezioni: [{ id: 'e1', data: '2026-12-25', azione: 'salta', ...eccezione }] } }))).esito;

    expect(await rifiutata({ azione: 'sposta' })).toBe('rifiutato'); // manca nuovaData
    expect(await rifiutata({ azione: 'sposta', nuovaData: 'non una data' })).toBe('rifiutato');
    expect(await rifiutata({ azione: 'aggiungi' })).toBe('rifiutato'); // manca tipi
    expect(await rifiutata({ tipi: ['umido'] })).toBe('rifiutato'); // tipo sconosciuto

    // La forma di prima (un giorno per tipo, senza regole/eccezioni) non si interpreta male: si rifiuta.
    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { organico: [1, 4] } }))).esito).toBe('rifiutato');
  });

  it('zone: zonaScelta deve essere una zona vera; le regole possono riferirsi solo a zone che esistono', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const zone = [{ id: 'nord', nome: 'Zona nord' }, { id: 'sud', nome: 'Zona sud' }];
    const base = { regole: [{ id: 'r1', tipo: 'organico', giorni: [1], frequenza: 'ogni_settimana', zona: 'nord' }], eccezioni: [] as unknown[], zone };

    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { ...base, zonaScelta: 'nord' } }))).esito).toBe('applicato');
    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { ...base, zonaScelta: 'est' } }))).esito).toBe('rifiutato');
    expect((await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { ...base, regole: [{ ...base.regole[0], zona: 'est' }] } }))).esito).toBe('rifiutato');
  });
});
