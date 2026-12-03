/**
 * Il riso della famiglia nel reparto «Pasta, riso e farine» aveva preso 🍝 (emoji del reparto, non distingue
 * pasta da riso) dalla pulizia una tantum di 20261201120000: questa migrazione lo corregge guardando il nome.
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

describe('riso dal nome nel reparto pasta_riso', () => {
  it('corregge in 🍚 chi ha 🍝 e il riso nel nome', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const riso = randomUUID();
    const risotto = randomUUID();
    const pasta = randomUUID();
    await banco.sql(
      `insert into public.ingrediente (id, famiglia_id, nome, reparto, dimensione, emoji) values
         ($1, $4, 'Riso Carnaroli Iper', 'pasta_riso', 'massa', '🍝'),
         ($2, $4, 'Risotto Carnaroli Le stagioni d''Italia', 'pasta_riso', 'massa', '🍝'),
         ($3, $4, 'Trivelline n 47 Sgambaro', 'pasta_riso', 'massa', '🍝')`,
      [riso, risotto, pasta, famiglia],
    );
    await banco.sql(
      `update public.ingrediente set emoji = '🍚'
        where famiglia_id is not null and reparto = 'pasta_riso' and emoji = '🍝'
          and nome ~* '\\y(riso|risotto|basmati|carnaroli|arborio|vialone|parboiled|venere|jasmine|originario)\\y'`,
    );
    const righe = await banco.sql<{ id: string; emoji: string }>('select id, emoji from public.ingrediente where id in ($1, $2, $3)', [riso, risotto, pasta]);
    expect(righe.find((r) => r.id === riso)?.emoji).toBe('🍚');
    expect(righe.find((r) => r.id === risotto)?.emoji).toBe('🍚');
    expect(righe.find((r) => r.id === pasta)?.emoji).toBe('🍝');
  });

  it('non tocca chi è già stato corretto o ha un’altra icona', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const giaRiso = randomUUID();
    const altraIcona = randomUUID();
    await banco.sql(
      `insert into public.ingrediente (id, famiglia_id, nome, reparto, dimensione, emoji) values
         ($1, $3, 'Riso per sushi Yamamotoyama', 'pasta_riso', 'massa', '🍚'),
         ($2, $3, 'Riso Carnaroli Iper', 'pasta_riso', 'massa', '🍱')`,
      [giaRiso, altraIcona, famiglia],
    );
    await banco.sql(
      `update public.ingrediente set emoji = '🍚'
        where famiglia_id is not null and reparto = 'pasta_riso' and emoji = '🍝'
          and nome ~* '\\y(riso|risotto|basmati|carnaroli|arborio|vialone|parboiled|venere|jasmine|originario)\\y'`,
    );
    const righe = await banco.sql<{ id: string; emoji: string }>('select id, emoji from public.ingrediente where id in ($1, $2)', [giaRiso, altraIcona]);
    expect(righe.find((r) => r.id === giaRiso)?.emoji).toBe('🍚');
    expect(righe.find((r) => r.id === altraIcona)?.emoji).toBe('🍱');
  });
});
