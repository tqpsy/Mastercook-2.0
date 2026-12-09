import { describe, expect, it } from 'vitest';
import { leggiNovita } from './novita';

const LOG = [
  '2026-12-09\tVersione 1.0.4 [skip ci]',
  '2026-12-09\tGiorno: chiusura del blocco CSS dopo il merge con main',
  '2026-12-09\tCalendario: la pagina non scorre (#202)',
  '2026-12-09\tTest barra: aspetta la fine dell\'animazione',
  '2026-12-08\tMerge branch \'ccr-1\'',
  '2026-12-08\tRevert "Accorpa Oggi e Calendario"',
  '2026-12-08\tScontrino: segna acquistate anche le voci (#201)',
  '2026-12-08\tScontrino: segna acquistate anche le voci',
  '',
  'riga rovinata',
].join('\n');

describe('leggiNovita', () => {
  it('toglie versioni, unioni, test e numeri di PR, e non ripete i titoli', () => {
    expect(leggiNovita(LOG)).toEqual([
      { data: '2026-12-09', titolo: 'Calendario: la pagina non scorre' },
      { data: '2026-12-08', titolo: 'Scontrino: segna acquistate anche le voci' },
    ]);
  });

  it('si ferma al massimo richiesto', () => {
    expect(leggiNovita(LOG, 1)).toHaveLength(1);
  });

  it('senza storia (build fuori da git) non dà niente', () => {
    expect(leggiNovita('')).toEqual([]);
  });
});
