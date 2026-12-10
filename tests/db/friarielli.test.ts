/**
 * I friarielli sono un ingrediente a parte (non un sinonimo delle cime di rapa): la ricetta
 * «Salsiccia e friarielli» li usa, così in spesa compaiono «Friarielli» e non «Cime di rapa».
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, nuovoBanco } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

describe('friarielli', () => {
  it('esistono come ingrediente e non sono più un sinonimo delle cime di rapa', async () => {
    const righe = await banco.sql<{ id: string; nome: string; sinonimi: string[] }>(
      `select id, nome, sinonimi from public.ingrediente where id in ('ing:friarielli', 'ing:cime_rapa') order by id`,
    );
    expect(righe.map((r) => r.nome)).toEqual(['Cime di rapa', 'Friarielli']);
    expect(righe[0].sinonimi).not.toContain('friarielli');
  });

  it('«Salsiccia e friarielli» usa i friarielli, le orecchiette le cime di rapa', async () => {
    const ingrediente = async (ricetta: string) =>
      (
        await banco.sql<{ ingrediente_id: string }>(
          `select ingrediente_id from public.ricetta_ingrediente where ricetta_id = $1 and ingrediente_id in ('ing:friarielli', 'ing:cime_rapa')`,
          [ricetta],
        )
      ).map((r) => r.ingrediente_id);
    expect(await ingrediente('sys:salsiccia_friarielli')).toEqual(['ing:friarielli']);
    expect(await ingrediente('sys:orecchiette_cime')).toEqual(['ing:cime_rapa']);
  });
});
