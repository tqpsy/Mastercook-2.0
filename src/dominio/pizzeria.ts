/**
 * Pizza fatta in casa: nella finestra «Pizzeria» del menu si scelgono l'impasto, quante dosi farne,
 * in quante pizze dividerle e il condimento di ciascuna. L'impasto si collega come una base (una quota
 * d'impasto per pizza, con lo stesso meccanismo della besciamella); il condimento si copia da un modello,
 * come gli ingredienti di una ricetta qualsiasi. Qui solo i calcoli, senza effetti: la pagina fa il resto.
 */
import type { Indice, Ricetta } from './ricette';

/** Gli impasti (di sistema o della famiglia) da scegliere per la pizza. */
export function impastiDisponibili(indice: Indice): Ricetta[] {
  return indice.ricette.filter((r) => r.categoria === 'impasto' && !r.archiviata);
}

/** I condimenti (modelli, di sistema o della famiglia) da copiare in una pizza, o da cui partire. */
export function condimentiDisponibili(indice: Indice): Ricetta[] {
  return indice.ricette.filter((r) => r.categoria === 'condimento' && !r.archiviata);
}

/** Quante pizze fa di base un impasto con queste dosi: le porzioni dell'impasto (= pizze a dose 1) per le dosi scelte. */
export function pizzeDiDefault(impasto: Ricetta, doseTotale: number): number {
  return Math.max(1, Math.round(impasto.porzioni * doseTotale));
}

/** La quota d'impasto di ogni pizza: le dosi totali divise sul numero di pizze, arrotondate al centesimo. */
export function dosePerPizza(doseTotale: number, numeroPizze: number): number {
  return Math.round((doseTotale / numeroPizze) * 100) / 100;
}

/** Il titolo di una pizza: quello del condimento scelto, o «Pizza bianca» se è solo impasto. */
export function titoloPizza(condimento: Ricetta | null): string {
  return condimento?.titolo ?? 'Pizza bianca';
}
