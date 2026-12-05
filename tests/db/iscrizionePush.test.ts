/**
 * Iscrizioni push: un dispositivo per famiglia, solo da chi ne è membro.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, creaFamiglia, nuovoBanco } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

describe('iscrizioni push', () => {
  it('si registra e si aggiorna; solo chi è della famiglia', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dispositivo = randomUUID();
    const chiavi = { p256dh: 'p1', auth: 'a1' };

    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/1', chiavi]);
    let riga = (await banco.sql<{ endpoint: string; chiavi: unknown }>(`select endpoint, chiavi from interno.iscrizione_push where dispositivo = $1`, [dispositivo]))[0];
    expect(riga).toEqual({ endpoint: 'https://push.esempio/1', chiavi });

    // Un'altra chiamata dello stesso dispositivo aggiorna, non duplica.
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/2', { p256dh: 'p2', auth: 'a2' }]);
    riga = (await banco.sql<{ endpoint: string; chiavi: unknown }>(`select endpoint, chiavi from interno.iscrizione_push where dispositivo = $1`, [dispositivo]))[0];
    expect(riga.endpoint).toBe('https://push.esempio/2');
    expect(await banco.sql(`select 1 from interno.iscrizione_push where dispositivo = $1`, [dispositivo])).toHaveLength(1);

    // Chi non è della famiglia non può iscrivere un dispositivo per lei.
    const estraneo = await banco.utente();
    await expect(estraneo.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, randomUUID(), 'https://push.esempio/3', chiavi])).rejects.toThrow();

    // Dati senza senso: rifiutati.
    await expect(u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/4', { p256dh: 'p1' }])).rejects.toThrow();
  });

  it('si disiscrive solo da chi è della famiglia', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dispositivo = randomUUID();
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/1', { p256dh: 'p1', auth: 'a1' }]);

    const estraneo = await banco.utente();
    await estraneo.sql('select public.rimuovi_notifica_push($1)', [dispositivo]);
    expect(await banco.sql(`select 1 from interno.iscrizione_push where dispositivo = $1`, [dispositivo])).toHaveLength(1);

    await u.sql('select public.rimuovi_notifica_push($1)', [dispositivo]);
    expect(await banco.sql(`select 1 from interno.iscrizione_push where dispositivo = $1`, [dispositivo])).toHaveLength(0);
  });

  it('una scaduta si toglie (solo per la funzione sul server)', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dispositivo = randomUUID();
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/1', { p256dh: 'p1', auth: 'a1' }]);

    await expect(u.sql('select public.rimuovi_iscrizione_push_scaduta($1)', [dispositivo])).rejects.toThrow();
    await banco.sql('select public.rimuovi_iscrizione_push_scaduta($1)', [dispositivo]);
    expect(await banco.sql(`select 1 from interno.iscrizione_push where dispositivo = $1`, [dispositivo])).toHaveLength(0);
  });

  it('la prova legge solo il proprio dispositivo (dispositivo_push_mio)', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dispositivo = randomUUID();
    const chiavi = { p256dh: 'p1', auth: 'a1' };
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo, 'https://push.esempio/1', chiavi]);

    const mio = await u.sql<{ endpoint: string; chiavi: unknown }>('select * from public.dispositivo_push_mio($1)', [dispositivo]);
    expect(mio).toEqual([{ endpoint: 'https://push.esempio/1', chiavi }]);

    // Chi non è della famiglia non vede la riga.
    const estraneo = await banco.utente();
    expect(await estraneo.sql('select * from public.dispositivo_push_mio($1)', [dispositivo])).toHaveLength(0);

    // Dispositivo inesistente: nessuna riga, nessun errore.
    expect(await u.sql('select * from public.dispositivo_push_mio($1)', [randomUUID()])).toHaveLength(0);
  });
});
