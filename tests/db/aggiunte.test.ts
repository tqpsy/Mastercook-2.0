/**
 * Ingredienti aggiunti a un piatto (portata.aggiunte): contano nella spesa e nel previsto come quelli della ricetta,
 * insieme a «senza per tutti». Vale solo per quella portata. Solo ingredienti veri, con l'unità giusta.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, comando, creaFamiglia, nuovoBanco, type Utente } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

const SETTIMANA = { dal: '2026-11-02', al: '2026-11-08' };

async function famiglia(): Promise<{ u: Utente; famiglia: string }> {
  const u = await banco.utente();
  const { famiglia } = await creaFamiglia(u);
  return { u, famiglia };
}

async function penne(u: Utente, famiglia: string, campi: Record<string, unknown>) {
  const id = randomUUID();
  const e = await u.applica(comando('aggiungi_portata', famiglia, { id, data: '2026-11-03', categoria: 'cena', ricetta_id: 'sys:penne_salmone', ...campi }));
  return { id, e };
}

async function spesa(u: Utente, famiglia: string) {
  await u.applica(comando('ricalcola_spesa', famiglia, SETTIMANA));
  const righe = await banco.sql<{ cosa: string; q: number }>(
    `select ingrediente_id as cosa, quantita_richiesta::float as q from voce_spesa
      where famiglia_id = $1 and eliminato_il is null and stato = 'da_acquistare'`,
    [famiglia],
  );
  return Object.fromEntries(righe.map((r) => [r.cosa, r.q]));
}

async function previsto(portata: string) {
  const righe = await banco.sql<{ cosa: string; q: number }>(`select ingrediente_id as cosa, quantita::float as q from interno.previsto_portata($1)`, [portata]);
  return Object.fromEntries(righe.map((r) => [r.cosa, r.q]));
}

describe('ingredienti aggiunti a un piatto', () => {
  it('l’aggiunta entra nella spesa e nel previsto; togliere e aggiungere insieme', async () => {
    const f = await famiglia();
    const { id, e } = await penne(f.u, f.famiglia, { aggiunte: [{ ingrediente_id: 'ing:zucchina', quantita: 100, unita: 'g' }] });
    expect(e.esito).toBe('applicato');
    expect((await spesa(f.u, f.famiglia))['ing:zucchina']).toBe(100);
    expect((await previsto(id))['ing:zucchina']).toBe(100);
    // Il resto del piatto non cambia.
    expect((await previsto(id))['ing:salmone']).toBeGreaterThan(0);

    // Tolgo la panna per tutti e cambio l'aggiunta: spesa e previsto seguono.
    const [p] = await banco.sql<{ versione: number }>(`select versione from portata where id = $1`, [id]);
    const m = await f.u.applica(
      comando('modifica_portata', f.famiglia, {
        id,
        versione_attesa: p.versione,
        campi: { senza: [{ ingrediente_id: 'ing:panna', membro_id: null }], aggiunte: [{ ingrediente_id: 'ing:zucchina', quantita: 250, unita: 'g' }] },
      }),
    );
    expect(m.esito).toBe('applicato');
    const dopo = await previsto(id);
    expect(dopo['ing:zucchina']).toBe(250);
    expect(dopo['ing:panna']).toBeUndefined();
    expect((await spesa(f.u, f.famiglia))['ing:zucchina']).toBe(250);
  });

  it('una portata confermata non chiede più l’aggiunta nella spesa', async () => {
    const f = await famiglia();
    const { id } = await penne(f.u, f.famiglia, { aggiunte: [{ ingrediente_id: 'ing:zucchina', quantita: 100, unita: 'g' }] });
    const c = await f.u.applica(comando('conferma_pasto', f.famiglia, { id: randomUUID(), portata_id: id, esito: 'saltato' }));
    expect(c.esito).toBe('applicato');
    expect((await spesa(f.u, f.famiglia))['ing:zucchina']).toBeUndefined();
  });

  it('rifiuta ingredienti inesistenti, unità sbagliate, quantità non positive e dati storti', async () => {
    const f = await famiglia();
    const voce = (v: Record<string, unknown>) => penne(f.u, f.famiglia, { aggiunte: [{ ingrediente_id: 'ing:zucchina', quantita: 100, unita: 'g', ...v }] });
    expect((await voce({ ingrediente_id: 'ing:non_esiste' })).e.dettaglio.motivo).toBe('ingrediente_non_trovato');
    expect((await voce({ unita: 'ml' })).e.dettaglio.motivo).toBe('unita_incompatibile');
    expect((await voce({ quantita: 0 })).e.dettaglio.motivo).toBe('quantita_non_valida');
    expect((await voce({ quantita: '100' })).e.esito).toBe('rifiutato');
    expect((await penne(f.u, f.famiglia, { aggiunte: { zucchina: true } })).e.esito).toBe('rifiutato');
  });

  it('cambiando ricetta le aggiunte non valgono più; ripetendo la settimana restano', async () => {
    const f = await famiglia();
    const { id } = await penne(f.u, f.famiglia, { aggiunte: [{ ingrediente_id: 'ing:zucchina', quantita: 100, unita: 'g' }] });
    const copia = randomUUID();
    expect((await f.u.applica(comando('ripeti_portate', f.famiglia, { portate: [{ da: id, id: copia, data: '2026-11-10' }] }))).esito).toBe('applicato');
    const [c] = await banco.sql<{ aggiunte: unknown }>(`select aggiunte from portata where id = $1`, [copia]);
    expect(c.aggiunte).toEqual([{ ingrediente_id: 'ing:zucchina', quantita: 100, unita: 'g' }]);

    const [p] = await banco.sql<{ versione: number }>(`select versione from portata where id = $1`, [id]);
    await f.u.applica(comando('modifica_portata', f.famiglia, { id, versione_attesa: p.versione, campi: { ricetta_id: 'sys:carbonara' } }));
    const [d] = await banco.sql<{ aggiunte: unknown }>(`select aggiunte from portata where id = $1`, [id]);
    expect(d.aggiunte).toEqual([]);
  });
});
