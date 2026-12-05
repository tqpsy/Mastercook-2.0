import { describe, expect, it } from 'vitest';
import catalogo from '../catalogo/catalogo.json';
import type { Catalogo } from '../catalogo/tipi';
import { condimentiDisponibili, dosePerPizza, impastiDisponibili, pizzeDiDefault, titoloPizza } from './pizzeria';
import { Indice } from './ricette';

const indice = new Indice(catalogo as Catalogo, [], []);

describe('Pizzeria', () => {
  it('l’impasto per pizza e focaccia è tra gli impasti; le basi e le ricette normali no', () => {
    const ids = impastiDisponibili(indice).map((r) => r.id);
    expect(ids).toContain('sys:pasta_pizza_focaccia');
    expect(ids).not.toContain('sys:besciamella');
    expect(ids).not.toContain('sys:carbonara');
  });

  it('i condimenti delle pizze bianche sono tra i condimenti; gli impasti e le ricette normali no', () => {
    const ids = condimentiDisponibili(indice).map((r) => r.id);
    expect(ids).toContain('sys:pizza_margherita');
    expect(ids).toContain('sys:pizza_zucchine');
    expect(ids).not.toContain('sys:pasta_pizza_focaccia');
    expect(ids).not.toContain('sys:carbonara');
  });

  it('di base, tante pizze quante ne fa l’impasto scelto, per le dosi scelte', () => {
    const impasto = indice.perId.get('sys:pasta_pizza_focaccia')!; // fa 4 pizze a dose 1
    expect(pizzeDiDefault(impasto, 1)).toBe(4);
    expect(pizzeDiDefault(impasto, 1.5)).toBe(6);
    expect(pizzeDiDefault(impasto, 0.5)).toBe(2);
  });

  it('la quota d’impasto per pizza: le dosi totali divise sul numero di pizze', () => {
    expect(dosePerPizza(1, 4)).toBe(0.25);
    expect(dosePerPizza(1.5, 6)).toBe(0.25);
    expect(dosePerPizza(1, 3)).toBe(0.33);
  });

  it('il titolo della pizza è quello del condimento, o «Pizza bianca» senza condimento', () => {
    expect(titoloPizza(indice.perId.get('sys:pizza_margherita')!)).toBe('Pizza margherita fatta in casa');
    expect(titoloPizza(null)).toBe('Pizza bianca');
  });
});
