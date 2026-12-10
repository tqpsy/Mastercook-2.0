import { describe, expect, it } from 'vitest';
import { leggiNovita } from './novita';

const LOG = [
  '1.0.4\t2026-12-09\tVersione 1.0.4 [skip ci]',
  '1.0.4\t2026-12-09\tGiorno: chiusura del blocco CSS dopo il merge con main',
  '1.0.4\t2026-12-09\tCalendario: la pagina non scorre (#202)',
  '1.0.3\t2026-12-09\tTest barra: aspetta la fine dell\'animazione',
  '1.0.3\t2026-12-08\tMerge branch \'ccr-1\'',
  '1.0.3\t2026-12-08\tRevert "Accorpa Oggi e Calendario"',
  '1.0.3\t2026-12-08\tTendina: si apre con la freccia\t204',
  '1.0.3\t2026-12-08\tScontrino: segna acquistate anche le voci (#201)',
  '1.0.2\t2026-12-08\tScontrino: segna acquistate anche le voci',
  '\t2026-12-07\tModifica di prima delle versioni automatiche',
  '',
  'riga rovinata',
].join('\n');

describe('leggiNovita', () => {
  it('toglie versioni, unioni, test e numeri di PR dal titolo, e non ripete i titoli', () => {
    expect(leggiNovita(LOG)).toEqual([
      { versione: '1.0.4', data: '2026-12-09', titolo: 'Calendario: la pagina non scorre', pr: 202 },
      { versione: '1.0.3', data: '2026-12-08', titolo: 'Tendina: si apre con la freccia', pr: 204 },
      { versione: '1.0.3', data: '2026-12-08', titolo: 'Scontrino: segna acquistate anche le voci', pr: 201 },
      { versione: '', data: '2026-12-07', titolo: 'Modifica di prima delle versioni automatiche', pr: null },
    ]);
  });

  it('si ferma al massimo richiesto', () => {
    expect(leggiNovita(LOG, 1)).toHaveLength(1);
  });

  it('senza storia (build fuori da git) non dà niente', () => {
    expect(leggiNovita('')).toEqual([]);
  });
});
