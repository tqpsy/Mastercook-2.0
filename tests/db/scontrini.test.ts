/**
 * Scontrini e prodotti (T-ACQ-2, T-ACQ-4, T-ACQ-5). Lo scontrino rivisto da una persona entra una volta sola:
 * le righe già confermate dal carrello prendono solo il prezzo, le nuove entrano in casa.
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

async function famigliaCon(): Promise<{ u: Utente; famiglia: string }> {
  const u = await banco.utente();
  const { famiglia } = await creaFamiglia(u);
  return { u, famiglia };
}

function scontrino(famiglia: string, righe: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  return comando('importa_scontrino', famiglia, {
    id: randomUUID(),
    acquisto_id: randomUUID(),
    negozio: 'Supermercato Rossi',
    data: '2026-11-02',
    ora: '18:30',
    totale: 5.79,
    righe: righe.map((r) => ({ id: randomUUID(), ...r })),
    ...extra,
  });
}

const nuova = (ingrediente_id: string, quantita: number, unita: string) => ({ id: randomUUID(), lotto_id: randomUUID(), ingrediente_id, quantita, unita, luogo: 'frigo' });

async function casa(famiglia: string) {
  return banco.sql<{ ingrediente_id: string; origine: string; q: number }>(
    `select ingrediente_id, origine, quantita::float as q from lotto where famiglia_id = $1 order by ingrediente_id collate "C"`,
    [famiglia],
  );
}

describe('scontrini', () => {
  it('T-ACQ-2 le righe nuove creano un acquisto «scontrino» e i lotti; il resto resta sullo scontrino', async () => {
    const { u, famiglia } = await famigliaCon();
    const c = scontrino(famiglia, [
      { descrizione: 'LATTE INTERO 1L', prezzo: 1.29, nuova: nuova('ing:latte', 1000, 'ml') },
      { descrizione: 'DETERSIVO PIATTI', prezzo: 2.1, nuova: { id: randomUUID() } },
      { descrizione: 'SHOPPER', prezzo: 0.1 },
    ]);
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { abbinate: 0, nuove: 2 } });
    expect(await casa(famiglia)).toEqual([{ ingrediente_id: 'ing:latte', origine: 'scontrino', q: 1000 }]);
    const [a] = await banco.sql('select fonte, negozio, data::text, scontrino_id is not null as con_scontrino from acquisto where famiglia_id = $1', [famiglia]);
    expect(a).toEqual({ fonte: 'scontrino', negozio: 'Supermercato Rossi', data: '2026-11-02', con_scontrino: true });
    const righe = await banco.sql(
      `select sr.descrizione, sr.prezzo::text, ar.nome, ar.ingrediente_id from scontrino_riga sr left join acquisto_riga ar on ar.id = sr.acquisto_riga_id
        where sr.famiglia_id = $1 order by sr.descrizione collate "C"`,
      [famiglia],
    );
    expect(righe).toEqual([
      { descrizione: 'DETERSIVO PIATTI', prezzo: '2.10', nome: 'DETERSIVO PIATTI', ingrediente_id: null },
      { descrizione: 'LATTE INTERO 1L', prezzo: '1.29', nome: null, ingrediente_id: 'ing:latte' },
      { descrizione: 'SHOPPER', prezzo: '0.10', nome: null, ingrediente_id: null },
    ]);
    // Annullare l'acquisto toglie dalla casa anche quello che è entrato dallo scontrino.
    expect((await u.applica(comando('annulla_acquisto', famiglia, { id: c.dati.acquisto_id }))).esito).toBe('applicato');
    expect((await casa(famiglia))[0].q).toBe(0);
  });

  it('T-ACQ-4 una riga già confermata dal carrello prende solo il prezzo: niente doppio carico', async () => {
    const { u, famiglia } = await famigliaCon();
    const riga = randomUUID();
    const acquisto = randomUUID();
    await u.applica(
      comando('conferma_acquisto', famiglia, {
        id: acquisto,
        data: '2026-11-02',
        righe: [{ id: riga, ingrediente_id: 'ing:latte', quantita: 1000, unita: 'ml', lotto_id: randomUUID(), luogo: 'frigo' }],
      }),
    );
    const c = scontrino(famiglia, [
      { descrizione: 'LATTE INTERO 1L', prezzo: 1.29, abbina: riga },
      { descrizione: 'BANANE', prezzo: 1.8, nuova: nuova('ing:banana', 600, 'g') },
    ]);
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { abbinate: 1, nuove: 1 } });
    expect(await casa(famiglia)).toEqual([
      { ingrediente_id: 'ing:banana', origine: 'scontrino', q: 600 },
      { ingrediente_id: 'ing:latte', origine: 'acquisto', q: 1000 },
    ]);
    const [r] = await banco.sql('select prezzo::text, (select scontrino_id is not null from acquisto where id = $2) as legato from acquisto_riga where id = $1', [riga, acquisto]);
    expect(r).toEqual({ prezzo: '1.29', legato: true });
    expect((await banco.sql('select count(*)::int as n from movimento where famiglia_id = $1', [famiglia]))[0].n).toBe(2);

    // La stessa riga non si abbina a un secondo scontrino.
    const altro = await u.applica(scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1.5, abbina: riga }], { ora: '19:00' }));
    expect(altro.dettaglio.motivo).toBe('riga_gia_abbinata');
    // Né una riga di un'altra famiglia.
    const { u: v, famiglia: altra } = await famigliaCon();
    const estranea = await v.applica(scontrino(altra, [{ descrizione: 'LATTE', prezzo: 1, abbina: riga }]));
    expect(estranea.dettaglio.motivo).toBe('riga_non_trovata');
  });

  it('T-ACQ-5 lo stesso scontrino importato due volte viene riconosciuto e non carica di nuovo', async () => {
    const { u, famiglia } = await famigliaCon();
    const primo = await u.applica(scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1.29, nuova: nuova('ing:latte', 1000, 'ml') }]));
    expect(primo.esito).toBe('applicato');
    // Riletto da un altro telefono: id diversi, stesso negozio (scritto un po' diverso), data, ora e totale.
    const doppio = await u.applica(
      scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1.29, nuova: nuova('ing:latte', 1000, 'ml') }], { negozio: 'SUPERMERCATO ROSSI.' }),
    );
    expect(doppio).toMatchObject({ esito: 'applicato', dettaglio: { gia_importato: expect.any(String) } });
    expect(await casa(famiglia)).toHaveLength(1);
    // Con il QR fa fede il QR.
    const qr = { qr: 'https://ade.example/scontrino?id=123&tot=5.79' };
    expect((await u.applica(scontrino(famiglia, [], { ...qr, ora: '10:00' }))).dettaglio).toEqual({ abbinate: 0, nuove: 0 });
    expect((await u.applica(scontrino(famiglia, [], { ...qr, ora: '10:01' }))).dettaglio).toHaveProperty('gia_importato');
    // Un altro scontrino dello stesso negozio e giorno, con un totale diverso, è un altro scontrino.
    expect((await u.applica(scontrino(famiglia, [], { totale: 12 }))).dettaglio).toEqual({ abbinate: 0, nuove: 0 });
  });

  it('una riga senza quantità entra «da completare»: niente in casa finché non si scrive quanto, poi una volta sola', async () => {
    const { u, famiglia } = await famigliaCon();
    const riga = randomUUID();
    const c = scontrino(famiglia, [
      { descrizione: 'ZUCCHINE', prezzo: 1.8, nuova: { id: riga, lotto_id: randomUUID(), ingrediente_id: 'ing:zucchina', luogo: 'frigo' } },
      { descrizione: 'LATTE INTERO 1L', prezzo: 1.29, nuova: nuova('ing:latte', 1000, 'ml') },
    ]);
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { abbinate: 0, nuove: 2, da_completare: 1 } });
    expect(await casa(famiglia)).toEqual([{ ingrediente_id: 'ing:latte', origine: 'scontrino', q: 1000 }]);
    const [prima] = await banco.sql('select quantita, unita, lotto_id, prezzo::text from acquisto_riga where id = $1', [riga]);
    expect(prima).toEqual({ quantita: null, unita: null, lotto_id: null, prezzo: '1.80' });

    // Più tardi, da Casa: 600 g in frigo, con la data dello scontrino.
    const lotto = randomUUID();
    const completa = comando('completa_riga_acquisto', famiglia, { id: riga, lotto_id: lotto, quantita: 600, unita: 'g', luogo: 'frigo' });
    expect((await u.applica(completa)).esito).toBe('applicato');
    expect(await casa(famiglia)).toEqual([
      { ingrediente_id: 'ing:latte', origine: 'scontrino', q: 1000 },
      { ingrediente_id: 'ing:zucchina', origine: 'scontrino', q: 600 },
    ]);
    const [l] = await banco.sql('select data_acquisto::text, luogo from lotto where id = $1', [lotto]);
    expect(l).toEqual({ data_acquisto: '2026-11-02', luogo: 'frigo' });
    // Ripetere lo stesso comando non carica due volte; un altro telefono che completa la stessa riga trova un conflitto.
    expect((await u.applica(completa)).esito).toBe('applicato');
    const doppio = await u.applica(comando('completa_riga_acquisto', famiglia, { id: riga, lotto_id: randomUUID(), quantita: 500, unita: 'g', luogo: 'frigo' }));
    expect(doppio.esito).toBe('conflitto');
    expect((await casa(famiglia))[1].q).toBe(600);
    // Annullare l'acquisto toglie anche la riga completata.
    expect((await u.applica(comando('annulla_acquisto', famiglia, { id: c.dati.acquisto_id }))).esito).toBe('applicato');
    expect((await casa(famiglia)).map((x) => x.q)).toEqual([0, 0]);
  });

  it('i pezzi scritti allo scontrino restano sulla riga da completare, con un limite', async () => {
    const { u, famiglia } = await famigliaCon();
    const riga = randomUUID();
    const c = scontrino(famiglia, [
      { descrizione: '3 YOGURT BIANCO 125G', prezzo: 1.5, nuova: { id: riga, lotto_id: randomUUID(), ingrediente_id: 'ing:yogurt', luogo: 'frigo', pezzi: 3 } },
      { descrizione: 'SHOPPER', prezzo: 0.1, nuova: { id: randomUUID() } },
    ]);
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { nuove: 2, da_completare: 1 } });
    expect(await casa(famiglia)).toEqual([]);
    const [r] = await banco.sql('select pezzi, quantita, lotto_id from acquisto_riga where id = $1', [riga]);
    expect(r).toEqual({ pezzi: 3, quantita: null, lotto_id: null });
    // Una riga senza pezzi (telefono con l'app vecchia) resta valida.
    const senza = randomUUID();
    await u.applica(scontrino(famiglia, [{ descrizione: 'ZUCCHINE', prezzo: 1.8, nuova: { id: senza, lotto_id: randomUUID(), ingrediente_id: 'ing:zucchina', luogo: 'frigo' } }], { totale: 1.8 }));
    expect((await banco.sql('select pezzi from acquisto_riga where id = $1', [senza]))[0]).toEqual({ pezzi: null });
    // Zero pezzi o troppi pezzi non sono validi.
    for (const pezzi of [0, 1000]) {
      const cattiva = scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1, nuova: { id: randomUUID(), ingrediente_id: 'ing:latte', pezzi } }], { totale: 1 + pezzi });
      expect((await u.applica(cattiva)).esito).not.toBe('applicato');
    }
  });

  it('una riga da completare entra anche a occhio: pezzi e livello, la riga resta senza quantità e senza prezzo per grammo', async () => {
    const { u, famiglia } = await famigliaCon();
    const riga = randomUUID();
    const c = scontrino(famiglia, [{ descrizione: 'PARMIGIANO REGG.', prezzo: 6.9, nuova: { id: riga, lotto_id: randomUUID(), ingrediente_id: 'ing:parmigiano', luogo: 'frigo' } }]);
    await u.applica(c);
    const lotto = randomUUID();
    const completa = comando('completa_riga_acquisto', famiglia, { id: riga, lotto_id: lotto, livello: 'tanto', pezzi: 2, luogo: 'frigo' });
    expect((await u.applica(completa)).esito).toBe('applicato');
    const [l] = await banco.sql('select quantita::float as q, unita, livello, data_acquisto::text as data from lotto where id = $1', [lotto]);
    expect(l).toEqual({ q: 2, unita: 'pz', livello: 'tanto', data: '2026-11-02' });
    const [r] = await banco.sql('select quantita, unita, lotto_id, prezzo::text from acquisto_riga where id = $1', [riga]);
    expect(r).toEqual({ quantita: null, unita: null, lotto_id: lotto, prezzo: '6.90' });
    // Ripetuto non carica due volte; un altro telefono trova la riga già completata.
    await u.applica(completa);
    expect((await casa(famiglia)).map((x) => x.q)).toEqual([2]);
    expect((await u.applica(comando('completa_riga_acquisto', famiglia, { id: riga, lotto_id: randomUUID(), livello: 'poco', luogo: 'frigo' }))).esito).toBe('conflitto');
    // Pezzi non interi no; annullando l'acquisto il lotto a occhio si toglie tutto.
    expect((await u.applica(comando('annulla_acquisto', famiglia, { id: c.dati.acquisto_id }))).esito).toBe('applicato');
    expect((await casa(famiglia)).map((x) => x.q)).toEqual([0]);
  });

  it('completare: quantità e unità devono essere giuste, e un acquisto annullato non si completa', async () => {
    const { u, famiglia } = await famigliaCon();
    const riga = randomUUID();
    const c = scontrino(famiglia, [{ descrizione: 'ZUCCHINE', prezzo: 1.8, nuova: { id: riga, lotto_id: randomUUID(), ingrediente_id: 'ing:zucchina' } }]);
    await u.applica(c);
    const prova = (x: Record<string, unknown>) => u.applica(comando('completa_riga_acquisto', famiglia, { id: riga, lotto_id: randomUUID(), luogo: 'frigo', ...x }));
    expect((await prova({ quantita: 0, unita: 'g' })).dettaglio.motivo).toBe('quantita_non_valida');
    expect((await prova({ quantita: 500, unita: 'ml' })).esito).toBe('rifiutato');
    await u.applica(comando('annulla_acquisto', famiglia, { id: c.dati.acquisto_id }));
    expect((await prova({ quantita: 500, unita: 'g' })).dettaglio.motivo).toBe('acquisto_annullato');
    expect(await casa(famiglia)).toEqual([]);
  });

  it('dati non validi: quantità, data e unità sbagliate non scrivono nulla', async () => {
    const { u, famiglia } = await famigliaCon();
    const senzaQuantita = await u.applica(scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1, nuova: { ...nuova('ing:latte', 0, 'ml') } }]));
    expect(senzaQuantita.dettaglio.motivo).toBe('quantita_non_valida');
    const senzaData = await u.applica(scontrino(famiglia, [], { data: null }));
    expect(senzaData.dettaglio.motivo).toBe('dati_non_validi');
    const unita = await u.applica(scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1, nuova: nuova('ing:latte', 1000, 'g') }]));
    expect(unita.esito).toBe('rifiutato');
    expect((await banco.sql('select count(*)::int as n from scontrino where famiglia_id = $1', [famiglia]))[0].n).toBe(0);
  });
});

describe('importa_scontrino segna acquistate le voci della lista (anche senza spuntare nel carrello)', () => {
  async function statoVoce(famiglia: string, ingrediente_id: string) {
    const [v] = await banco.sql<{ stato: string }>('select stato from voce_spesa where famiglia_id = $1 and ingrediente_id = $2', [famiglia, ingrediente_id]);
    return v?.stato;
  }

  // La corrispondenza con la lista si guarda solo per uno scontrino di questi giorni: «oggi» qui è la data vera del server.
  // Si chiede al database, così il test non invecchia con i giorni (prima era una data fissa).
  const dataDiOggi = async () => (await banco.sql<{ d: string }>('select current_date::text as d'))[0].d;

  it('una riga che entra subito in casa (misura nota) segna acquistata la voce, anche se non era nel carrello', async () => {
    const { u, famiglia } = await famigliaCon();
    const oggi = await dataDiOggi();
    await u.applica(comando('aggiungi_voce', famiglia, { id: randomUUID(), ingrediente_id: 'ing:banana', quantita: 500, unita: 'g' }));
    expect(await statoVoce(famiglia, 'ing:banana')).toBe('da_acquistare');
    const c = scontrino(famiglia, [{ descrizione: 'BANANE', prezzo: 1.8, nuova: nuova('ing:banana', 600, 'g') }], { data: oggi });
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato' });
    expect(await statoVoce(famiglia, 'ing:banana')).toBe('acquistata');
  });

  it('una riga «da completare» (la misura non si sa ancora: carote al kg, un vasetto senza formato letto) segna acquistata la voce lo stesso', async () => {
    const { u, famiglia } = await famigliaCon();
    const oggi = await dataDiOggi();
    await u.applica(comando('aggiungi_voce', famiglia, { id: randomUUID(), ingrediente_id: 'ing:carota', quantita: 500, unita: 'g' }));
    await u.applica(comando('aggiungi_voce', famiglia, { id: randomUUID(), ingrediente_id: 'ing:concentrato', quantita: 140, unita: 'g' }));
    const c = scontrino(
      famiglia,
      [
        { descrizione: 'CAROTE', prezzo: 1.5, nuova: { id: randomUUID(), lotto_id: randomUUID(), ingrediente_id: 'ing:carota', luogo: 'frigo' } },
        { descrizione: 'CONCENTRATO POMODORO', prezzo: 0.9, nuova: { id: randomUUID(), lotto_id: randomUUID(), ingrediente_id: 'ing:concentrato', luogo: 'dispensa' } },
      ],
      { data: oggi, totale: 2.4 },
    );
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { da_completare: 2 } });
    expect(await statoVoce(famiglia, 'ing:carota')).toBe('acquistata');
    expect(await statoVoce(famiglia, 'ing:concentrato')).toBe('acquistata');
  });
});

describe('memoria delle correzioni (descrizione_nota)', () => {
  async function memoria(famiglia: string) {
    return banco.sql<{ chiave: string; ingrediente_id: string }>('select chiave, ingrediente_id from descrizione_nota where famiglia_id = $1 order by chiave', [famiglia]);
  }

  it('una riga con la chiave ricorda l’ingrediente; senza chiave (app vecchia) non scrive nulla', async () => {
    const { u, famiglia } = await famigliaCon();
    const c = scontrino(famiglia, [
      { descrizione: 'LATTE INTERO 1L', prezzo: 1.29, nuova: { ...nuova('ing:latte', 1000, 'ml'), chiave: 'latte intero' } },
      { descrizione: 'BANANE', prezzo: 1.8, nuova: nuova('ing:banana', 600, 'g') },
    ]);
    expect((await u.applica(c)).esito).toBe('applicato');
    expect(await memoria(famiglia)).toEqual([{ chiave: 'latte intero', ingrediente_id: 'ing:latte' }]);
  });

  it('corretta di nuovo con la stessa chiave, la correzione sostituisce quella di prima', async () => {
    const { u, famiglia } = await famigliaCon();
    const prima = scontrino(famiglia, [{ descrizione: 'IPER BRESAOLA', prezzo: 3.5, nuova: { ...nuova('ing:bresaola', 100, 'g'), chiave: 'bresaola' } }]);
    expect((await u.applica(prima)).esito).toBe('applicato');
    expect(await memoria(famiglia)).toEqual([{ chiave: 'bresaola', ingrediente_id: 'ing:bresaola' }]);
    // La volta dopo la persona si accorge che era il latte, non la bresaola, e corregge nella revisione.
    const dopo = scontrino(
      famiglia,
      [{ descrizione: 'IPER BRESAOLA', prezzo: 1.29, nuova: { ...nuova('ing:latte', 1000, 'ml'), chiave: 'bresaola' } }],
      { data: '2026-11-03' },
    );
    expect((await u.applica(dopo)).esito).toBe('applicato');
    expect(await memoria(famiglia)).toEqual([{ chiave: 'bresaola', ingrediente_id: 'ing:latte' }]);
  });

  it('è una memoria per famiglia: un’altra famiglia non la vede né la cambia', async () => {
    const { u, famiglia } = await famigliaCon();
    const { u: v, famiglia: altra } = await famigliaCon();
    await u.applica(scontrino(famiglia, [{ descrizione: 'LATTE', prezzo: 1.29, nuova: { ...nuova('ing:latte', 1000, 'ml'), chiave: 'latte' } }]));
    await v.applica(scontrino(altra, [{ descrizione: 'LATTE', prezzo: 1.1, nuova: { ...nuova('ing:latte', 500, 'ml'), chiave: 'latte' } }], { data: '2026-11-03' }));
    expect(await memoria(famiglia)).toEqual([{ chiave: 'latte', ingrediente_id: 'ing:latte' }]);
    expect(await memoria(altra)).toEqual([{ chiave: 'latte', ingrediente_id: 'ing:latte' }]);
  });

  it('una riga «da completare» (senza quantità) ricorda comunque l’ingrediente scelto', async () => {
    const { u, famiglia } = await famigliaCon();
    const c = scontrino(famiglia, [{ descrizione: 'ZUCCHINE', prezzo: 1.8, nuova: { id: randomUUID(), lotto_id: randomUUID(), ingrediente_id: 'ing:zucchina', luogo: 'frigo', chiave: 'zucchine' } }]);
    expect(await u.applica(c)).toMatchObject({ esito: 'applicato', dettaglio: { da_completare: 1 } });
    expect(await memoria(famiglia)).toEqual([{ chiave: 'zucchine', ingrediente_id: 'ing:zucchina' }]);
  });
});

describe('scheda del prodotto', () => {
  it('la scheda si salva col codice, si rilegge e non si perde se un nuovo salvataggio non la porta', async () => {
    const { u, famiglia } = await famigliaCon();
    const scheda = { codice: '8001234567890', allergeniUE: ['glutine'], valori: [{ chiave: 'fat', per100: 17, unita: 'g' }] };
    const base = { codice: '8001234567890', ingrediente_id: 'ing:pasta', nome: 'Penne', quantita: 500, unita: 'g' };
    expect((await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), ...base, scheda }))).esito).toBe('applicato');
    expect(await banco.sql('select scheda from prodotto where famiglia_id = $1', [famiglia])).toEqual([{ scheda }]);
    expect((await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), ...base, nome: 'Penne rigate' }))).esito).toBe('applicato');
    expect(await banco.sql('select nome, scheda from prodotto where famiglia_id = $1', [famiglia])).toEqual([{ nome: 'Penne rigate', scheda }]);
    // Una scheda che non è un oggetto si ignora, non rompe il salvataggio.
    expect((await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), ...base, scheda: 'testo' }))).esito).toBe('applicato');
    expect(await banco.sql('select scheda from prodotto where famiglia_id = $1', [famiglia])).toEqual([{ scheda }]);
  });
});

describe('prodotti', () => {
  it('un codice a barre per famiglia: salvarlo di nuovo lo aggiorna; il formato deve avere un’unità coerente', async () => {
    const { u, famiglia } = await famigliaCon();
    const id = randomUUID();
    expect((await u.applica(comando('salva_prodotto', famiglia, { id, codice: '8001234567890', ingrediente_id: 'ing:latte', nome: 'Latte intero', quantita: 1000, unita: 'ml' }))).esito).toBe(
      'applicato',
    );
    const dopo = await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), codice: '8001234567890', ingrediente_id: 'ing:latte', nome: 'Latte scremato', quantita: 500, unita: 'ml' }));
    expect(dopo.dettaglio).toEqual({ aggiornato: id });
    const prodotti = await banco.sql('select id, nome, quantita::float as q from prodotto where famiglia_id = $1', [famiglia]);
    expect(prodotti).toEqual([{ id, nome: 'Latte scremato', q: 500 }]);
    expect((await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), codice: '12ab', ingrediente_id: 'ing:latte' }))).esito).toBe('rifiutato');
    expect((await u.applica(comando('salva_prodotto', famiglia, { id: randomUUID(), codice: '80012345', ingrediente_id: 'ing:latte', quantita: 1, unita: 'g' }))).esito).toBe('rifiutato');
    // Un'altra famiglia ha i suoi codici e non vede questi.
    const { u: v, famiglia: altra } = await famigliaCon();
    expect((await v.applica(comando('salva_prodotto', altra, { id: randomUUID(), codice: '8001234567890', ingrediente_id: 'ing:pasta' }))).esito).toBe('applicato');
    expect(await v.sql('select famiglia_id from prodotto')).toEqual([{ famiglia_id: altra }]);
  });
});
