import { describe, expect, it } from 'vitest';
import catalogo from '../catalogo/catalogo.json';
import type { Catalogo } from '../catalogo/tipi';
import { Indice, repartiCorrettiDa } from './ricette';

describe('repartiCorrettiDa', () => {
  it('legge la mappa dalle impostazioni, ignorando id senza senso', () => {
    expect(repartiCorrettiDa({ reparti_corretti: { 'ing:uova': 'carne', 'ing:latte': 42, altro: null } })).toEqual(
      new Map([['ing:uova', 'carne']]),
    );
  });

  it('senza la chiave, o senza impostazioni, una mappa vuota', () => {
    expect(repartiCorrettiDa({})).toEqual(new Map());
    expect(repartiCorrettiDa(null)).toEqual(new Map());
    expect(repartiCorrettiDa(undefined)).toEqual(new Map());
  });
});

describe('Indice: correzione del reparto', () => {
  it('un ingrediente di sistema corretto cambia reparto, gli altri restano quelli del catalogo', () => {
    const base = new Indice(catalogo as Catalogo);
    expect(base.ingrediente('ing:uova')?.reparto).toBe('latticini');

    const corretto = new Indice(catalogo as Catalogo, [], [], new Set(), new Map([['ing:uova', 'carne']]));
    expect(corretto.ingrediente('ing:uova')?.reparto).toBe('carne');
    expect(corretto.ingrediente('ing:latte')?.reparto).toBe(base.ingrediente('ing:latte')?.reparto);
  });

  it('un ingrediente della famiglia non viene toccato dalla correzione (ha già il suo reparto)', () => {
    const mio = { ...new Indice(catalogo as Catalogo).ingrediente('ing:uova')!, id: 'mio', di_sistema: false, reparto: 'carne' };
    const indice = new Indice(catalogo as Catalogo, [mio], [], new Set(), new Map([['mio', 'pesce']]));
    expect(indice.ingrediente('mio')?.reparto).toBe('carne');
  });
});
