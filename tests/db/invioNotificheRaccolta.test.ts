/**
 * Chi notificare e di cosa (interno.raccolta_tipi_il, interno.raccolta_domani_famiglia,
 * public.notifiche_raccolta_da_inviare): la stessa logica di dominio/raccolta.ts, in SQL.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, comando, creaFamiglia, nuovoBanco } from './banco';

let banco: Banco;
beforeAll(async () => {
  banco = await nuovoBanco();
});
afterAll(async () => {
  await banco.chiudi();
});

const raccoltaTipiIl = async (raccolta: unknown, zona: string | null, data: string) =>
  (await banco.sql<{ tipi: string[] }>(`select interno.raccolta_tipi_il($1, $2, $3) as tipi`, [JSON.stringify(raccolta), zona, data]))[0].tipi;

describe('interno.raccolta_tipi_il: come risolviGiorno nel dominio', () => {
  it('settimanale: solo i giorni giusti', async () => {
    const raccolta = { regole: [{ id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }], eccezioni: [], zone: [] };
    expect(await raccoltaTipiIl(raccolta, null, '2026-12-07')).toEqual(['organico']); // lunedì
    expect(await raccoltaTipiIl(raccolta, null, '2026-12-08')).toEqual([]); // martedì
  });

  it('ogni_n_settimane: solo sulla settimana giusta, contata dall\'ancora', async () => {
    const raccolta = { regole: [{ id: 'r2', tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-11-02' }], eccezioni: [], zone: [] };
    expect(await raccoltaTipiIl(raccolta, null, '2026-11-04')).toEqual(['carta']); // settimana dell'ancora
    expect(await raccoltaTipiIl(raccolta, null, '2026-11-11')).toEqual([]); // settimana dopo: salta
    expect(await raccoltaTipiIl(raccolta, null, '2026-11-18')).toEqual(['carta']); // due settimane dopo
  });

  it('mensile: occorrenza e ultima del mese', async () => {
    const ultimo = { regole: [{ id: 'r7', tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 }], eccezioni: [], zone: [] };
    expect(await raccoltaTipiIl(ultimo, null, '2026-11-28')).toEqual(['indifferenziato']); // ultimo sabato di novembre
    expect(await raccoltaTipiIl(ultimo, null, '2026-11-21')).toEqual([]);
    const seconda = { regole: [{ id: 'r8', tipo: 'vetro', giorni: [2], frequenza: 'mensile', occorrenza: 2 }], eccezioni: [], zone: [] };
    expect(await raccoltaTipiIl(seconda, null, '2026-12-08')).toEqual(['vetro']); // secondo martedì di dicembre
  });

  it('zona: solo le regole senza zona o della zona scelta', async () => {
    const raccolta = {
      regole: [
        { id: 'rz', tipo: 'organico', giorni: [1], frequenza: 'ogni_settimana', zona: 'nord' },
        { id: 'rt', tipo: 'carta', giorni: [1], frequenza: 'ogni_settimana' },
      ],
      eccezioni: [],
      zone: [{ id: 'nord', nome: 'Nord' }],
    };
    expect(await raccoltaTipiIl(raccolta, 'nord', '2026-12-07')).toEqual(['carta', 'organico']);
    expect(await raccoltaTipiIl(raccolta, null, '2026-12-07')).toEqual(['carta']);
  });

  it('eccezioni: salta tutto, salta un tipo, aggiunge, sposta', async () => {
    const base = { regole: [{ id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }], zone: [] };
    expect(await raccoltaTipiIl({ ...base, eccezioni: [{ id: 'e1', data: '2026-12-07', azione: 'salta' }] }, null, '2026-12-07')).toEqual([]);
    expect(await raccoltaTipiIl({ regole: [], eccezioni: [{ id: 'e2', data: '2026-12-31', azione: 'aggiungi', tipi: ['vetro'] }], zone: [] }, null, '2026-12-31')).toEqual(['vetro']);
    expect(
      await raccoltaTipiIl({ ...base, eccezioni: [{ id: 'e3', data: '2026-12-25', azione: 'sposta', nuovaData: '2026-12-26', tipi: ['organico'] }] }, null, '2026-12-25'),
    ).toEqual([]);
    expect(
      await raccoltaTipiIl({ regole: [], eccezioni: [{ id: 'e3', data: '2026-12-25', azione: 'sposta', nuovaData: '2026-12-26', tipi: ['organico'] }], zone: [] }, null, '2026-12-26'),
    ).toEqual(['organico']);
  });
});

describe('public.notifiche_raccolta_da_inviare', () => {
  it('manda a chi è iscritto, solo all\'orario giusto e con qualcosa da portare fuori domani; non duplica', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dispositivo1 = randomUUID();
    const dispositivo2 = randomUUID();

    // 2026-12-11 è venerdì: giorno di raccolta dell'indifferenziato. L'orario è 20:00 Europe/Rome (CET: 19:00 UTC).
    const adesso = '2026-12-10T19:00:00Z';
    const dow = (await banco.sql<{ d: number }>(`select extract(dow from date '2026-12-11')::int as d`))[0].d;
    await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { regole: [{ id: 'r1', tipo: 'indifferenziato', giorni: [dow], frequenza: 'ogni_settimana' }], eccezioni: [], zone: [] } }));
    await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00'] }));
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo1, 'https://push.esempio/1', { p256dh: 'p1', auth: 'a1' }]);
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, dispositivo2, 'https://push.esempio/2', { p256dh: 'p2', auth: 'a2' }]);

    // Prima dell'orario: niente.
    const presto = await banco.sql(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, ['2026-12-10T18:00:00Z']);
    expect(presto).toHaveLength(0);

    // All'orario, entro la finestra: una riga per dispositivo, con i tipi giusti.
    const dovute = await banco.sql<{ dispositivo: string; tipi: string[]; orario: string }>(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, [adesso]);
    expect(dovute).toHaveLength(2);
    expect(dovute.map((r) => r.dispositivo).sort()).toEqual([dispositivo1, dispositivo2].sort());
    expect(dovute[0].tipi).toEqual(['indifferenziato']);
    expect(dovute[0].orario).toBe('20:00');

    // Richiamata subito dopo (anche minuti più avanti, stessa finestra): non manda di nuovo.
    expect(await banco.sql(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, ['2026-12-10T19:05:00Z'])).toHaveLength(0);
  });

  it('niente da portare fuori domani: non manda, e non segna come inviata', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['20:00'] }));
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, randomUUID(), 'https://push.esempio/1', { p256dh: 'p1', auth: 'a1' }]);
    // Nessun calendario impostato: niente da portare fuori, in nessun giorno.
    expect(await banco.sql(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, ['2026-12-10T19:00:00Z'])).toHaveLength(0);
  });

  it('senza orari configurati, o fuori dalla finestra: non manda', async () => {
    const u = await banco.utente();
    const { famiglia } = await creaFamiglia(u);
    const dow = (await banco.sql<{ d: number }>(`select extract(dow from date '2026-12-11')::int as d`))[0].d;
    await u.applica(comando('imposta_raccolta', famiglia, { raccolta: { regole: [{ id: 'r1', tipo: 'organico', giorni: [dow], frequenza: 'ogni_settimana' }], eccezioni: [], zone: [] } }));
    await u.sql('select public.registra_notifica_push($1, $2, $3, $4)', [famiglia, randomUUID(), 'https://push.esempio/1', { p256dh: 'p1', auth: 'a1' }]);
    expect(await banco.sql(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, ['2026-12-10T19:00:00Z'])).toHaveLength(0); // niente orari

    await u.applica(comando('imposta_notifiche_raccolta', famiglia, { orari: ['08:00'] }));
    expect(await banco.sql(`select * from public.notifiche_raccolta_da_inviare($1, 10)`, ['2026-12-10T19:00:00Z'])).toHaveLength(0); // orario diverso
  });
});
