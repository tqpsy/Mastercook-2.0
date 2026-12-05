import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import catalogo from './catalogo.json';
import nuove from './ricette-nuove.json';
import { controllaCatalogo } from './controlli';
import type { Catalogo } from './tipi';

const c = catalogo as Catalogo;

describe('catalogo di sistema pubblicato', () => {
  it('supera i controlli d’importazione senza errori bloccanti', () => {
    expect(controllaCatalogo(c).errori).toEqual([]);
  });

  it('ha le ricette e gli ingredienti attesi dal vecchio Mastercook', () => {
    expect(c.ricette).toHaveLength(305);
    expect(c.ingredienti.length).toBeGreaterThan(400);
    expect(new Set(c.ricette.map((r) => r.categoria))).toEqual(
      new Set(['antipasto', 'primo', 'secondo', 'contorno', 'piatto_unico', 'dolce', 'colazione', 'base', 'impasto', 'condimento']),
    );
  });

  it('le ricette nate in Mastercook 2.0 sono nel catalogo e nella loro migrazione, uguali', () => {
    for (const r of nuove.ricette) expect(c.ricette.find((x) => x.id === r.id)).toEqual(r);
    // Ogni gruppo di ricette nuove ha la sua migrazione: insieme, nell'ordine, devono dare ricette-nuove.json.
    const migrazioni = [
      '20261115000000_pizze.sql',
      '20261115000100_verdure_ripiene_carne.sql',
      '20261115000200_besciamella.sql',
      '20261115001700_fagioli_cannellini_patate.sql',
      '20261205080000_brodi.sql',
      '20261205090000_brodi_e_fondi.sql',
      '20261205100000_soffritti_basi_aromatiche.sql',
      '20261205110000_salse_e_sughi.sql',
      '20261205120000_impasti_salati.sql',
      '20261205130000_dolci_impasti_base.sql',
      '20261205140000_dolci_creme_base.sql',
      '20261205150000_dolci_altre_preparazioni.sql',
      '20261205170000_salse_e_piatti_avocado.sql',
      '20261205180000_pizzeria.sql',
    ];
    const caricate = migrazioni.flatMap((f) => {
      const sql = readFileSync(resolve(import.meta.dirname, '../../supabase/migrations', f), 'utf8');
      return (JSON.parse(sql.split('$catalogo$')[1]) as { ricette: { id: string }[] }).ricette;
    });
    // Una ricetta può essere corretta da una migrazione successiva (stesso id, caricata di nuovo): vince l'ultima,
    // come fa `carica_catalogo` con l'upsert. Qui si confronta lo stato finale, non ogni versione storica.
    const finale = new Map(caricate.map((r) => [r.id, r]));
    expect(finale).toEqual(new Map(nuove.ricette.map((r) => [r.id, r])));
  });

  it('i controlli si accorgono dei problemi', () => {
    const rotto: Catalogo = structuredClone(c);
    rotto.ricette[0].ingredienti[0] = { ...rotto.ricette[0].ingredienti[0], ingrediente_id: 'ing:inesistente' };
    const uova = rotto.ricette.find((r) => r.ingredienti.some((g) => g.ingrediente_id === 'ing:uova'))!;
    uova.ingredienti.find((g) => g.ingrediente_id === 'ing:uova')!.unita = 'g';
    rotto.ricette[2].categoria = 'merenda' as never;
    const { errori } = controllaCatalogo(rotto);
    expect(errori.map((e) => e.cosa)).toEqual(
      expect.arrayContaining(['ingrediente non presente nella tassonomia', 'unità g incompatibile con pezzi', 'categoria non prevista: merenda']),
    );
  });
});
