/**
 * Punto di partenza delle statistiche: si segna e si toglie nelle impostazioni della famiglia.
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

describe('inizio delle statistiche', () => {
  it('si salva nelle impostazioni, si toglie con null, rifiuta una data non valida', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const inizio = async () => (await banco.sql<{ v: string | null }>(`select impostazioni ->> 'statistiche_da' as v from famiglia where id = $1`, [famiglia]))[0].v;

    expect(await inizio()).toBeNull();
    expect((await u.applica(comando('imposta_inizio_statistiche', famiglia, { quando: '2026-12-03T10:00:00.000Z' }))).esito).toBe('applicato');
    expect(await inizio()).toBe('2026-12-03T10:00:00.000Z');

    expect((await u.applica(comando('imposta_inizio_statistiche', famiglia, { quando: 'non una data' }))).esito).toBe('rifiutato');
    expect(await inizio()).toBe('2026-12-03T10:00:00.000Z');

    expect((await u.applica(comando('imposta_inizio_statistiche', famiglia, { quando: null }))).esito).toBe('applicato');
    expect(await inizio()).toBeNull();
  });
});
