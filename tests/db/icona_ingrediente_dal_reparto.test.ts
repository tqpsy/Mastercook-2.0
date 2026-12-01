/**
 * L'icona di un ingrediente della famiglia segue il reparto (non si sceglie a mano): la mappa usata
 * dalla pulizia una tantum, e la pulizia stessa su un ingrediente che aveva ancora 🛒.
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

describe('emoji_reparto', () => {
  it('segue il reparto scelto, 🛒 per «altro» o uno sconosciuto', async () => {
    const emoji = async (r: string) => (await banco.sql<{ e: string }>('select interno.emoji_reparto($1) as e', [r]))[0].e;
    expect(await emoji('carne')).toBe('🥩');
    expect(await emoji('latticini')).toBe('🥛');
    expect(await emoji('pasta_riso')).toBe('🍝');
    expect(await emoji('altro')).toBe('🛒');
    expect(await emoji('bagagli')).toBe('🛒');
  });
});

describe('pulizia una tantum delle icone già a 🛒', () => {
  it('un ingrediente della famiglia con 🛒 e un reparto vero prende l’icona del reparto', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const id = randomUUID();
    await banco.sql(
      `insert into public.ingrediente (id, famiglia_id, nome, reparto, dimensione, emoji) values ($1, $2, 'Yogurt alla fragola', 'latticini', 'pezzi', '🛒')`,
      [id, famiglia],
    );
    await banco.sql(
      `update public.ingrediente set emoji = interno.emoji_reparto(reparto) where famiglia_id is not null and emoji = '🛒' and reparto <> 'altro'`,
    );
    expect((await banco.sql<{ emoji: string }>('select emoji from public.ingrediente where id = $1', [id]))[0].emoji).toBe('🥛');
  });

  it('non tocca chi è già in «altro», o ha già un’icona sua', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const inAltro = randomUUID();
    const conIcona = randomUUID();
    await banco.sql(
      `insert into public.ingrediente (id, famiglia_id, nome, reparto, dimensione, emoji) values
         ($1, $3, 'Cose varie', 'altro', 'pezzi', '🛒'),
         ($2, $3, 'Mia ricetta pronta', 'pasta_riso', 'pezzi', '🍱')`,
      [inAltro, conIcona, famiglia],
    );
    await banco.sql(
      `update public.ingrediente set emoji = interno.emoji_reparto(reparto) where famiglia_id is not null and emoji = '🛒' and reparto <> 'altro'`,
    );
    const righe = await banco.sql<{ id: string; emoji: string }>('select id, emoji from public.ingrediente where id in ($1, $2)', [inAltro, conIcona]);
    expect(righe.find((r) => r.id === inAltro)?.emoji).toBe('🛒');
    expect(righe.find((r) => r.id === conIcona)?.emoji).toBe('🍱');
  });
});
