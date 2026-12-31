import { describe, expect, it } from 'vitest';
import type { VoceCoda } from './archivio';
import { attive, vistaConAnteprima } from './anteprima';

const F = 'fam';
const voce = (tipo: string, dati: Record<string, unknown>, stato: VoceCoda['stato'] = 'in_attesa'): VoceCoda => ({
  id: crypto.randomUUID(),
  famiglia_id: F,
  comando: { id: crypto.randomUUID(), famiglia_id: F, tipo, dati, versione_app: 1 },
  stato,
  tentativi: 0,
  creato_il: '2026-10-27T10:00:00Z',
});

describe('anteprima della coda', () => {
  const membro = { id: 'm1', famiglia_id: F, seq: 4, nome: 'Luca', porzione: 1 };

  it('un membro in coda compare subito, marcato in attesa', () => {
    const v = vistaConAnteprima({ membro: [membro] }, [voce('aggiungi_membro', { id: 'm2', nome: 'Sara' })]);
    expect(v.membro?.map((m) => [m.nome, !!m.in_attesa])).toEqual([
      ['Luca', false],
      ['Sara', true],
    ]);
  });

  it('una modifica in coda si vede sulla riga, senza toccare le righe originali', () => {
    const righe = { membro: [membro] };
    const v = vistaConAnteprima(righe, [voce('modifica_membro', { id: 'm1', versione_attesa: 1, campi: { porzione: 0.6 } })]);
    expect(v.membro?.[0]).toMatchObject({ porzione: 0.6, in_attesa: true });
    expect(righe.membro[0].porzione).toBe(1);
  });

  it('la categoria corretta di un ingrediente di sistema si vede subito', () => {
    const famiglia = { id: F, famiglia_id: F, seq: 1, impostazioni: {} };
    const v = vistaConAnteprima({ famiglia: [famiglia] }, [voce('imposta_reparto_ingrediente', { ingrediente_id: 'ing:mela', reparto: 'frutta' })]);
    expect(v.famiglia?.[0]).toMatchObject({ impostazioni: { reparti_corretti: { 'ing:mela': 'frutta' } }, in_attesa: true });
  });

  it('togliere la correzione di reparto la fa sparire dalle impostazioni', () => {
    const famiglia = { id: F, famiglia_id: F, seq: 1, impostazioni: { reparti_corretti: { 'ing:mela': 'frutta' } } };
    const v = vistaConAnteprima({ famiglia: [famiglia] }, [voce('imposta_reparto_ingrediente', { ingrediente_id: 'ing:mela', reparto: null })]);
    expect((v.famiglia?.[0].impostazioni as Record<string, unknown>).reparti_corretti).toEqual({});
  });

  it('«Come la conti?» si vede subito nelle impostazioni', () => {
    const famiglia = { id: F, famiglia_id: F, seq: 1, impostazioni: {} };
    const v = vistaConAnteprima({ famiglia: [famiglia] }, [voce('imposta_modo_conteggio', { ingrediente_id: 'ing:mozzarella', modo: 'pezzi' })]);
    expect(v.famiglia?.[0]).toMatchObject({ impostazioni: { modi_conteggio: { 'ing:mozzarella': 'pezzi' } }, in_attesa: true });
  });

  it('un comando da sistemare non ha effetto in anteprima', () => {
    const v = vistaConAnteprima({ membro: [membro] }, [voce('modifica_membro', { id: 'm1', campi: { nome: 'X' } }, 'da_sistemare')]);
    expect(v.membro?.[0].nome).toBe('Luca');
  });

  it('un vincolo rimosso in coda sparisce dalle righe attive', () => {
    const vincolo = { id: 'v1', famiglia_id: F, seq: 5, membro_id: 'm1' };
    const v = vistaConAnteprima({ vincolo_alimentare: [vincolo] }, [voce('rimuovi_vincolo', { id: 'v1' })]);
    expect(attive(v.vincolo_alimentare)).toEqual([]);
  });

  it('una riga già arrivata dal server non viene duplicata dall\'anteprima', () => {
    const v = vistaConAnteprima({ membro: [membro] }, [voce('aggiungi_membro', { id: 'm1', nome: 'Luca' })]);
    expect(v.membro).toHaveLength(1);
  });

  it('casa: un lotto aggiunto, poi usato in parte e poi tutto, si chiude in anteprima', () => {
    const v = vistaConAnteprima({}, [
      voce('aggiungi_lotto', { id: 'l1', ingrediente_id: 'ing:latte', quantita: 1000, unita: 'ml', luogo: 'frigo', tipo_data: 'sconosciuta' }),
      voce('scarica_lotto', { lotto_id: 'l1', causale: 'consumo', quantita: 400 }),
    ]);
    expect(v.lotto?.[0]).toMatchObject({ quantita: 600, chiuso_il: null, in_attesa: true });
    const v2 = vistaConAnteprima(v, [voce('correggi_lotto', { lotto_id: 'l1', quantita_vista: 600, quantita_nuova: 0 })]);
    expect(v2.lotto?.[0]).toMatchObject({ quantita: 0, chiuso_il: 'in_attesa' });
  });

  it('verifica con le foto: quantità confermate, alimenti nuovi e zone si vedono subito', () => {
    const lotto = { id: 'l1', famiglia_id: F, seq: 3, quantita: 6, unita: 'pz', luogo: 'frigo' };
    const pollo = { id: 'l3', famiglia_id: F, seq: 4, quantita: 500, unita: 'g', luogo: 'frigo', posto: 'r1' };
    const famiglia = { id: F, famiglia_id: F, seq: 1, impostazioni: { frigo: { ripiani: 3 } } };
    const v = vistaConAnteprima({ lotto: [lotto, pollo], famiglia: [famiglia] }, [
      voce('verifica_inventario', {
        operazioni: [
          { azione: 'quantita', lotto_id: 'l1', quantita: 0 },
          { azione: 'presente', lotto_id: 'l9' },
          { azione: 'presente', lotto_id: 'l3', posto: 'r4' },
          { azione: 'aggiungi', id: 'l2', ingrediente_id: 'ing:zucchina', quantita: 600, unita: 'g', luogo: 'frigo', posto: 'c1', tipo_data: 'sconosciuta' },
        ],
      }),
      voce('imposta_zone_verifica', { zone: [{ id: 'r1', nome: 'Su', luogo: 'frigo' }] }),
    ]);
    expect(v.lotto?.map((l) => [l.id, l.quantita, l.chiuso_il, l.origine ?? null, l.posto ?? null])).toEqual([
      ['l1', 0, 'in_attesa', null, null],
      ['l3', 500, undefined, null, 'r4'],
      ['l2', 600, null, 'foto', 'c1'],
    ]);
    expect(v.famiglia?.[0].impostazioni).toEqual({ frigo: { ripiani: 3 }, verifica: { zone: [{ id: 'r1', nome: 'Su', luogo: 'frigo' }] } });
  });

  it('la raccolta differenziata si vede subito', () => {
    const famiglia = { id: F, famiglia_id: F, seq: 1, impostazioni: {} };
    const v = vistaConAnteprima({ famiglia: [famiglia] }, [voce('imposta_raccolta', { raccolta: { organico: [1, 4] } })]);
    expect(v.famiglia?.[0].impostazioni).toEqual({ raccolta: { organico: [1, 4] } });
  });

  it('casa: spostare una parte crea il lotto nuovo con le stesse date', () => {
    const lotto = { id: 'l1', famiglia_id: F, seq: 3, quantita: 800, luogo: 'frigo', data_limite: '2026-11-01', tipo_data: 'scadenza' };
    const v = vistaConAnteprima({ lotto: [lotto] }, [voce('sposta_lotto', { lotto_id: 'l1', luogo: 'freezer', quantita: 300, nuovo_id: 'l2' })]);
    expect(v.lotto?.map((l) => [l.id, l.quantita, l.luogo, l.data_limite])).toEqual([
      ['l1', 500, 'frigo', '2026-11-01'],
      ['l2', 300, 'freezer', '2026-11-01'],
    ]);
  });

  it('casa a occhio: il livello e i pezzi cambiano subito; da grammi a occhio nasce un lotto nuovo', () => {
    const grammi = { id: 'l1', famiglia_id: F, seq: 3, quantita: 300, unita: 'g', livello: null, luogo: 'frigo', data_limite: '2026-12-01', tipo_data: 'scadenza', chiuso_il: null };
    const v = vistaConAnteprima({ lotto: [grammi] }, [
      voce('cambia_livello', { lotto_id: 'l1', livello: 'meta', pezzi: 2, nuovo_id: 'l2' }),
      voce('cambia_livello', { lotto_id: 'l2', livello: 'poco', pezzi: 1 }),
    ]);
    expect(v.lotto?.map((l) => [l.id, l.quantita, l.unita, l.livello, l.data_limite, l.chiuso_il])).toEqual([
      ['l1', 0, 'g', null, '2026-12-01', 'in_attesa'],
      ['l2', 1, 'pz', 'poco', '2026-12-01', null],
    ]);
  });

  it('da completare a occhio: il lotto nasce in pezzi con il livello, la riga resta senza quantità', () => {
    const righe = {
      acquisto: [{ id: 'a1', famiglia_id: F, seq: 1, data: '2026-11-02', fonte: 'scontrino' }],
      acquisto_riga: [{ id: 'r1', famiglia_id: F, seq: 2, acquisto_id: 'a1', ingrediente_id: 'ing:parmigiano', quantita: null, unita: null, lotto_id: null }],
    };
    const v = vistaConAnteprima(righe, [voce('completa_riga_acquisto', { id: 'r1', lotto_id: 'l1', livello: 'meta', pezzi: 2, luogo: 'frigo' })]);
    expect(v.lotto?.map((l) => [l.id, l.quantita, l.unita, l.livello])).toEqual([['l1', 2, 'pz', 'meta']]);
    expect(v.acquisto_riga?.map((r) => [r.quantita, r.lotto_id])).toEqual([[null, 'l1']]);
  });

  it('riattivare un acquisto annullato rimette le quantità in casa e lo segna confermato; cambiare alimento sposta riga e lotto', () => {
    const base = {
      acquisto: [{ id: 'a1', famiglia_id: F, seq: 1, data: '2026-11-10', fonte: 'scontrino', stato: 'annullato' }],
      acquisto_riga: [{ id: 'r1', famiglia_id: F, seq: 2, acquisto_id: 'a1', ingrediente_id: 'ing:latte', quantita: 1000, unita: 'ml', lotto_id: 'l1' }],
      lotto: [{ id: 'l1', famiglia_id: F, seq: 3, ingrediente_id: 'ing:latte', quantita: 0, unita: 'ml', livello: null, luogo: 'frigo', chiuso_il: 'x' }],
    };
    const v = vistaConAnteprima(base, [voce('riattiva_acquisto', { id: 'a1' })]);
    expect(v.acquisto?.map((a) => a.stato)).toEqual(['confermato']);
    expect(v.lotto?.map((l) => [l.quantita, l.chiuso_il])).toEqual([[1000, null]]);
    // Già attivo: niente da fare (e il lotto non cresce).
    const due = vistaConAnteprima(base, [voce('riattiva_acquisto', { id: 'a1' }), voce('riattiva_acquisto', { id: 'a1' })]);
    expect(due.lotto?.map((l) => l.quantita)).toEqual([1000]);

    const attivo = { ...base, acquisto: [{ ...base.acquisto[0], stato: 'confermato' }], lotto: [{ ...base.lotto[0], quantita: 1000, chiuso_il: null }] };
    const c = vistaConAnteprima(attivo, [voce('cambia_ingrediente_riga', { id: 'r1', ingrediente_id: 'ing:panna' })]);
    expect(c.acquisto_riga?.map((r) => [r.ingrediente_id, r.lotto_id])).toEqual([['ing:panna', 'l1']]);
    expect(c.lotto?.map((l) => [l.ingrediente_id, l.quantita])).toEqual([['ing:panna', 1000]]);
    // Una riga «non un alimento» diventa un alimento da completare: nessun lotto, nessuna quantità.
    const nonCibo = { ...attivo, acquisto_riga: [{ id: 'r2', famiglia_id: F, seq: 4, acquisto_id: 'a1', ingrediente_id: null, nome: 'IPERAL SPATZLE', quantita: null, unita: null, lotto_id: null }] };
    const d = vistaConAnteprima(nonCibo, [voce('cambia_ingrediente_riga', { id: 'r2', ingrediente_id: 'ing:pasta' })]);
    expect(d.acquisto_riga?.map((r) => [r.ingrediente_id, r.quantita, r.lotto_id])).toEqual([['ing:pasta', null, null]]);
    expect(d.lotto?.length).toBe(1);
    // Un acquisto annullato non si corregge.
    expect(vistaConAnteprima(base, [voce('cambia_ingrediente_riga', { id: 'r1', ingrediente_id: 'ing:panna' })]).acquisto_riga?.map((r) => r.ingrediente_id)).toEqual(['ing:latte']);
  });

  it('un errore trovato dopo: segnare «non è un alimento» o eliminare il lotto lo toglie dalla casa per sempre', () => {
    const base = {
      acquisto: [{ id: 'a1', famiglia_id: F, seq: 1, data: '2026-12-06', fonte: 'scontrino', stato: 'confermato' }],
      acquisto_riga: [{ id: 'r1', famiglia_id: F, seq: 2, acquisto_id: 'a1', ingrediente_id: 'ing:latte_avena', quantita: 1000, unita: 'g', lotto_id: 'l1' }],
      lotto: [{ id: 'l1', famiglia_id: F, seq: 3, ingrediente_id: 'ing:latte_avena', quantita: 1000, unita: 'g', livello: null, luogo: 'dispensa', chiuso_il: null }],
      scontrino_riga: [{ id: 's1', famiglia_id: F, seq: 4, scontrino_id: 'sc1', descrizione: 'SACCHI IMMONDIZIA 110X140', acquisto_riga_id: 'r1' }],
    };
    const v = vistaConAnteprima(base, [voce('segna_riga_non_alimento', { id: 'r1' })]);
    expect(v.acquisto_riga?.[0]).toMatchObject({ ingrediente_id: null, nome: 'SACCHI IMMONDIZIA 110X140', quantita: null, unita: null, lotto_id: null });
    expect(v.lotto?.[0]).toMatchObject({ quantita: 0, chiuso_il: 'in_attesa', eliminato_il: 'in_attesa' });
    expect(attive(v.lotto)).toEqual([]);

    const v2 = vistaConAnteprima(base, [voce('elimina_lotto', { lotto_id: 'l1', quantita_vista: 1000 })]);
    expect(v2.acquisto_riga?.[0]).toMatchObject({ ingrediente_id: null, nome: 'SACCHI IMMONDIZIA 110X140', lotto_id: null });
    expect(attive(v2.lotto)).toEqual([]);

    // Un acquisto annullato non si corregge; un lotto già eliminato non si ritocca.
    const annullato = { ...base, acquisto: [{ ...base.acquisto[0], stato: 'annullato' }] };
    expect(vistaConAnteprima(annullato, [voce('segna_riga_non_alimento', { id: 'r1' })]).acquisto_riga?.[0].ingrediente_id).toBe('ing:latte_avena');
  });

  it('ricette: una ricetta nuova compare con righe e passaggi; le modifiche riga per riga si vedono', () => {
    const v = vistaConAnteprima({}, [
      voce('salva_ricetta', {
        id: 'r1',
        nuova: true,
        campi: { titolo: 'Pasta', categoria: 'primo', porzioni: 4 },
        ingredienti: { aggiungi: [{ id: 'g1', ingrediente_id: 'ing:pasta', quantita: 320, unita: 'g' }] },
        passi: { aggiungi: [{ id: 'p1', ordine: 1, testo: 'Cuoci.' }] },
      }),
      voce('salva_ricetta', { id: 'r1', ingredienti: { modifica: [{ id: 'g1', versione_attesa: 1, campi: { quantita: 400 } }] }, passi: { rimuovi: ['p1'] } }),
    ]);
    expect(v.ricetta?.[0]).toMatchObject({ id: 'r1', titolo: 'Pasta', in_attesa: true });
    expect(v.ricetta_ingrediente?.[0]).toMatchObject({ ricetta_id: 'r1', quantita: 400 });
    expect(attive(v.ricetta_passo)).toEqual([]);
  });

  it('non tocca gli array ricevuti, e una tabella senza comandi resta lo stesso array', () => {
    const lotto = Object.freeze({ id: 'l1', famiglia_id: F, seq: 6, ingrediente_id: 'ing:pasta', quantita: 500, unita: 'g' });
    const righe = { membro: Object.freeze([Object.freeze(membro)]), lotto: Object.freeze([lotto]), portata: Object.freeze([]) };
    const v = vistaConAnteprima(righe as never, [
      voce('aggiungi_membro', { id: 'm2', nome: 'Sara' }),
      voce('modifica_membro', { id: 'm1', versione_attesa: 1, campi: { porzione: 0.6 } }),
      voce('scarica_lotto', { lotto_id: 'l1', quantita: 200 }),
    ]);
    expect(v.membro?.map((m) => m.nome)).toEqual(['Luca', 'Sara']);
    expect(v.lotto?.[0]).toMatchObject({ quantita: 300, in_attesa: true });
    expect(righe.lotto[0].quantita).toBe(500);
    expect(v.portata).toBe(righe.portata);
  });
});
