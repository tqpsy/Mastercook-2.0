/**
 * Correzione del reparto di un ingrediente di sistema: sta nelle impostazioni della famiglia
 * (`reparti_corretti`), senza toccare il catalogo né l'ingrediente stesso.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, comando, creaFamiglia, nuovoBanco } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

describe('correggi il reparto di un ingrediente di sistema', () => {
  it('si salva nelle impostazioni, si toglie con null', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const corretti = async () => (await banco.sql<{ r: unknown }>(`select impostazioni -> 'reparti_corretti' as r from famiglia where id = $1`, [famiglia]))[0].r;

    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:uova', reparto: 'carne' }))).esito).toBe('applicato');
    expect(await corretti()).toEqual({ 'ing:uova': 'carne' });

    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:latte', reparto: 'bevande' }))).esito).toBe('applicato');
    expect(await corretti()).toEqual({ 'ing:uova': 'carne', 'ing:latte': 'bevande' });

    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:uova', reparto: null }))).esito).toBe('applicato');
    expect(await corretti()).toEqual({ 'ing:latte': 'bevande' });

    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:latte', reparto: null }))).esito).toBe('applicato');
    expect(await corretti()).toBeNull();
  });

  it('rifiuta un reparto che non esiste, un ingrediente di sistema inesistente e uno della famiglia', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);

    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:uova', reparto: 'bagagli' }))).esito).toBe('rifiutato');
    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: 'ing:non_esiste', reparto: 'carne' }))).esito).toBe('rifiutato');

    const mioId = randomUUID();
    await u.applica(comando('crea_ingrediente', famiglia, { id: mioId, nome: 'Mio ingrediente', dimensione: 'massa' }));
    expect((await u.applica(comando('imposta_reparto_ingrediente', famiglia, { ingrediente_id: mioId, reparto: 'carne' }))).esito).toBe('rifiutato');

    expect((await banco.sql<{ r: unknown }>(`select impostazioni -> 'reparti_corretti' as r from famiglia where id = $1`, [famiglia]))[0].r).toBeNull();
  });
});
