/** «Come la conti?»: la scelta a pezzi o a confezione sta nelle impostazioni della famiglia (`modi_conteggio`). */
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

const letti = async (famiglia: string) => (await banco.sql<{ r: unknown }>(`select impostazioni -> 'modi_conteggio' as r from famiglia where id = $1`, [famiglia]))[0].r;

describe('imposta_modo_conteggio', () => {
  it('si salva, si cambia e si toglie con null', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:mozzarella', modo: 'pezzi' }))).esito).toBe('applicato');
    expect(await letti(famiglia)).toEqual({ 'ing:mozzarella': 'pezzi' });
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:latte', modo: 'confezione' }))).esito).toBe('applicato');
    expect(await letti(famiglia)).toEqual({ 'ing:mozzarella': 'pezzi', 'ing:latte': 'confezione' });
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:mozzarella', modo: 'confezione' }))).esito).toBe('applicato');
    expect(await letti(famiglia)).toEqual({ 'ing:mozzarella': 'confezione', 'ing:latte': 'confezione' });
    await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:mozzarella', modo: null }));
    await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:latte', modo: null }));
    expect(await letti(famiglia)).toBeNull();
  });

  it('vale anche per un ingrediente della famiglia; rifiuta modi e ingredienti che non esistono', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const mioId = randomUUID();
    await u.applica(comando('crea_ingrediente', famiglia, { id: mioId, nome: 'Mio ingrediente', dimensione: 'massa' }));
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: mioId, modo: 'pezzi' }))).esito).toBe('applicato');
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:mozzarella', modo: 'a_occhio' }))).esito).toBe('rifiutato');
    expect((await u.applica(comando('imposta_modo_conteggio', famiglia, { ingrediente_id: 'ing:non_esiste', modo: 'pezzi' }))).esito).toBe('rifiutato');
    expect(await letti(famiglia)).toEqual({ [mioId]: 'pezzi' });
  });
});
