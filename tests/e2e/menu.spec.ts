/**
 * Menu della settimana sul flusso reale: piatti, chi mangia cosa, settimane ripetute, telefono e tablet.
 */
import { expect, test } from '@playwright/test';
import { dataLunga, lunedi } from '../../src/dominio/menu';
import { oggi, piuGiorni } from '../../src/dominio/scadenze';
import { aggiungiPersona, apri, apriOggi, creaFamiglia, nuovoUtente, scegliGiorno, scorri, sql, vaiAllaSettimanaDi } from './aiuti';

test('menu: un piatto per cena, Sara mangia altro, nessun movimento in casa', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Menu');
  await aggiungiPersona(page, 'Sara');
  await page.getByRole('button', { name: 'Modifica Sara' }).click();
  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  await page.getByRole('button', { name: 'Uova' }).click();
  await page.getByRole('button', { name: 'Fatto' }).click();
  await page.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  const nuovo = page.getByRole('dialog');
  await nuovo.getByLabel('Cosa si mangia').fill('carbonara');
  await expect(nuovo.getByText('Non adatta a tutti')).toBeVisible();
  await nuovo.getByRole('button', { name: /^(Aggiungi )?Spaghetti alla carbonara/ }).click();
  // Le uova sono l'ingrediente principale: non si tolgono, lo si dice e si può aggiungere lo stesso.
  await expect(nuovo.getByText(/ingrediente principale/)).toBeVisible();
  await nuovo.getByRole('button', { name: 'Aggiungi lo stesso ⛔' }).click();

  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  const scheda = page.getByRole('dialog', { name: 'Spaghetti alla carbonara' });
  await expect(scheda.getByRole('list', { name: 'Non adatta a tutti' })).toBeVisible();
  // Sara non mangia la carbonara: si toglie la spunta e le si dà un altro piatto nello stesso pasto.
  const chi = scheda.getByRole('group', { name: 'Chi mangia questo piatto' });
  await expect(chi.getByRole('checkbox', { name: /Sara/ })).toBeChecked();
  // La spunta segue la modifica salvata sul dispositivo: si clicca e si aspetta che cambi.
  await chi.getByRole('checkbox', { name: /Sara/ }).click();
  await expect(chi.getByRole('checkbox', { name: /Sara/ })).not.toBeChecked();
  await expect(scheda.getByText('Adatto a chi lo mangia')).toBeVisible();
  await expect(scheda.getByRole('button', { name: 'Automatiche (1)' })).toHaveAttribute('aria-pressed', 'true');
  await scheda.getByRole('button', { name: '+ Un altro piatto per Sara' }).click();
  const altro = page.getByRole('dialog', { name: `Cena di ${dataLunga(oggi())}` });
  const chiAltro = altro.getByRole('group', { name: 'Chi mangia questo piatto' });
  await expect(chiAltro.getByRole('checkbox', { name: /Sara/ })).toBeChecked();
  await expect(chiAltro.getByRole('checkbox', { name: /Luca/ })).not.toBeChecked();
  await altro.getByLabel('Cosa si mangia').fill('aglio');
  await altro.getByRole('button', { name: /^(Aggiungi )?Spaghetti aglio, olio e peperoncino/ }).click();
  await expect(page.getByRole('button', { name: 'Apri Spaghetti aglio, olio e peperoncino' })).toContainText('per Sara');
  await expect(page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' })).toContainText('per Luca');
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

  const famiglia = `(select famiglia_id from utente_famiglia where utente_id = $1)`;
  const [r] = await sql<{ portate: number; eccezioni: string; movimenti: number }>(
    `select (select count(*)::int from portata where famiglia_id = ${famiglia} and eliminato_il is null) as portate,
            (select string_agg(tipo || ':' || coalesce(ricetta_id, '-'), ',') from eccezione_membro where famiglia_id = ${famiglia} and eliminato_il is null) as eccezioni,
            (select count(*)::int from movimento where famiglia_id = ${famiglia}) as movimenti`,
    [luca.id],
  );
  expect(r).toEqual({ portate: 2, eccezioni: 'non_mangia:-,non_mangia:-', movimenti: 0 });

  // Oggi: la cena con i due piatti, ognuno per chi lo mangia, e le ricette che si aprono con un tocco.
  await apriOggi(page);
  const cena = page.getByRole('region', { name: 'Oggi si mangia' }).getByRole('region', { name: 'Cena' });
  await expect(cena.getByText('Spaghetti alla carbonara')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Colazione' })).toContainText('Niente in menu');
  await expect(page.getByRole('button', { name: 'Apri il menu della settimana' })).toHaveCount(0);
  await expect(cena.getByRole('button', { name: 'Ricetta: Spaghetti alla carbonara' })).toContainText('per Luca');
  await cena.getByRole('button', { name: 'Ricetta: Spaghetti aglio, olio e peperoncino' }).click();
  const alternativa = page.getByRole('dialog', { name: 'Spaghetti aglio, olio e peperoncino' });
  await expect(alternativa.getByText('Cena di oggi · per Sara')).toBeVisible();
  await expect(alternativa.getByRole('heading', { name: 'Preparazione' })).toBeVisible();
  await expect(alternativa.getByRole('button', { name: 'Duplica' })).toHaveCount(0);
  await alternativa.getByRole('button', { name: 'Chiudi' }).click();
  await cena.getByRole('button', { name: 'Ricetta: Spaghetti alla carbonara' }).click();
  const principale = page.getByRole('dialog', { name: 'Spaghetti alla carbonara' });
  await expect(principale.getByText('1 porzione', { exact: true })).toBeVisible();
  await principale.getByRole('button', { name: 'Chiudi' }).click();

  // La spesa da Oggi: solo ciò che serve ai piatti di oggi.
  await page.getByRole('button', { name: /Spesa per oggi/ }).click();
  const spesa = page.getByRole('dialog', { name: 'Spesa per oggi' });
  const daComprare = spesa.getByRole('region', { name: 'Da comprare per oggi' });
  await expect(daComprare).toContainText('Guanciale');
  await expect(daComprare).toContainText('Peperoncino');
  await daComprare.getByRole('button', { name: 'Metti in lista: Guanciale' }).click();
  await expect(daComprare.getByRole('listitem').filter({ hasText: 'Guanciale' })).toContainText('in lista');
  await spesa.getByRole('button', { name: 'Apri tutta la lista della spesa' }).click();
  await expect(page.getByRole('heading', { name: 'Lista della spesa' })).toBeVisible();
});

test('menu: ripeti la settimana prima, accendi la merenda', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Settimane');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  const lun = lunedi(oggi());
  await scegliGiorno(page, lun);
  await page.getByRole('button', { name: `Aggiungi a pranzo di ${dataLunga(lun)}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('Pizza da asporto');
  await page.getByRole('dialog').getByRole('button', { name: 'Scrivi «Pizza da asporto» senza ricetta' }).click();
  await expect(page.getByRole('button', { name: 'Apri Pizza da asporto' })).toBeVisible();

  // Niente frecce: si passa alla settimana dopo col dito (sul telefono, dalla fine della griglia che scorre).
  const griglia = page.getByRole('region', { name: 'Settimana' });
  await griglia.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await scorri(griglia, 'avanti');
  await expect(page.getByRole('button', { name: 'Apri Pizza da asporto' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Aggiungi a pranzo di ${dataLunga(piuGiorni(lun, 7))}` })).toBeVisible();
  await page.getByRole('button', { name: 'Altre azioni' }).click();
  await page.getByRole('button', { name: '↻ Ripeti la settimana prima' }).click();
  await expect(page.getByRole('button', { name: 'Apri Pizza da asporto' })).toBeVisible();

  await page.getByRole('button', { name: 'Altre azioni' }).click();
  await page.getByRole('button', { name: 'Tipi di pasti', exact: true }).click();
  const merenda = page.getByRole('dialog', { name: 'Pasti della famiglia' }).getByLabel('Merenda');
  await merenda.click();
  await expect(merenda).toBeChecked();
  await page.getByRole('button', { name: 'Chiudi' }).click();
  await expect(page.getByRole('button', { name: `Aggiungi a merenda di ${dataLunga(piuGiorni(lun, 7))}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

  const righe = await sql<{ data: string; origine: string }>(
    `select data::text, origine from portata where famiglia_id = (select famiglia_id from utente_famiglia where utente_id = $1) order by data`,
    [luca.id],
  );
  expect(righe).toEqual([
    { data: lun, origine: 'manuale' },
    { data: piuGiorni(lun, 7), origine: 'ripetuta' },
  ]);

  // Sul telefono la pagina non scorre di lato: scorre solo la griglia, dentro di sé.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('colazione fissa: ogni giorno da oggi, cambiata da un giorno in poi, poi fermata', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Colazione');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a colazione di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('Latte e caffè');
  await page.getByRole('dialog').getByRole('button', { name: 'Scrivi «Latte e caffè» senza ricetta' }).click();
  await page.getByRole('button', { name: 'Apri Latte e caffè' }).first().click();
  const spunta = page.getByRole('dialog', { name: 'Latte e caffè' }).getByRole('checkbox', { name: '🔁 Ogni giorno, da questo giorno in poi' });
  await spunta.click();
  await expect(spunta).toBeChecked();
  await expect(page.getByRole('dialog', { name: 'Latte e caffè' })).toContainText('🔁 ogni giorno');
  await page.getByRole('button', { name: 'Chiudi' }).click();

  const colazioni = () =>
    sql<{ data: string; testo: string }>(
      `select data::text, testo from portata where categoria = 'colazione' and eliminato_il is null
          and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) order by data`,
      [luca.id],
    );
  await expect.poll(async () => (await colazioni()).length).toBeGreaterThanOrEqual(14);

  // Da dopodomani si cambia: il cappuccino prende il posto del latte e caffè nei giorni dopo.
  const dopodomani = piuGiorni(oggi(), 2);
  const [{ id }] = await sql<{ id: string }>(
    `select id from portata where categoria = 'colazione' and data = $2 and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
    [luca.id, dopodomani],
  );
  await scegliGiorno(page, dopodomani);
  const fogliaDopodomani = page.getByRole('dialog', { name: dataLunga(dopodomani) });
  await fogliaDopodomani.getByRole('button', { name: 'Apri Latte e caffè' }).click();
  const scheda = page.getByRole('dialog', { name: 'Latte e caffè' });
  await expect(scheda).toContainText(dataLunga(dopodomani));
  await scheda.getByRole('button', { name: 'Cambia piatto' }).click();
  await scheda.getByLabel('Nuovo piatto').fill('Cappuccino');
  page.once('dialog', (d) => void d.accept());
  await scheda.getByRole('button', { name: 'Scrivi «Cappuccino» senza ricetta' }).click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(async () => (await colazioni()).slice(0, 4).map((r) => r.testo))
    .toEqual(['Latte e caffè', 'Latte e caffè', 'Cappuccino', 'Cappuccino']);
  expect((await sql<{ id: string }>(`select id from portata where id = $1 and testo = 'Cappuccino' and eliminato_il is null`, [id])).length).toBe(1);

  // Togliere la spunta oggi ferma il latte e caffè dal giorno dopo: quello di oggi resta.
  // (il piatto nel frattempo è stato rinominato: non si cerca più per nome «Latte e caffè» ma per l'ultimo foglio apparso).
  await page.getByRole('dialog').last().getByRole('button', { name: 'Chiudi' }).click();
  await fogliaDopodomani.getByRole('button', { name: 'Chiudi' }).click();
  await scegliGiorno(page, oggi());
  const fogliaOggi = page.getByRole('dialog', { name: dataLunga(oggi()) });
  await fogliaOggi.getByRole('button', { name: 'Apri Latte e caffè' }).click();
  const diOggi = page.getByRole('dialog', { name: 'Latte e caffè' });
  page.once('dialog', (d) => void d.accept());
  await diOggi.getByRole('checkbox', { name: '🔁 Ogni giorno, da questo giorno in poi' }).click();
  await expect(diOggi.getByRole('checkbox', { name: '🔁 Ogni giorno, da questo giorno in poi' })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(async () => (await colazioni()).slice(0, 2).map((r) => [r.data, r.testo]))
    .toEqual([
      [oggi(), 'Latte e caffè'],
      [dopodomani, 'Cappuccino'],
    ]);
});

test('torta che dura più giorni: avanzo domani, la conferma la mette in casa', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Torta');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('torta di mele');
  await page.getByRole('dialog').getByRole('button', { name: /^(Aggiungi )?Torta di mele/ }).first().click();
  await page.getByRole('button', { name: 'Apri Torta di mele' }).first().click();
  const scheda = page.getByRole('dialog', { name: 'Torta di mele' });
  const domani = piuGiorni(oggi(), 1);
  await expect(scheda.getByLabel('Giorno dell’avanzo')).toHaveValue(domani);
  await scheda.getByRole('button', { name: 'Avanza anche qui' }).click();
  await expect(scheda.getByRole('list', { name: 'Avanzi nei giorni dopo' })).toContainText(dataLunga(domani));
  await expect(scheda).toContainText('Si cucinano 2 porzioni');
  await page.getByRole('button', { name: 'Chiudi' }).click();
  if (lunedi(domani) === lunedi(oggi())) {
    await scegliGiorno(page, domani);
    const fogliaDomani = page.getByRole('dialog', { name: dataLunga(domani) });
    await expect(fogliaDomani.getByRole('button', { name: 'Apri Torta di mele' })).toContainText('avanzo');
    await fogliaDomani.getByRole('button', { name: 'Chiudi' }).click();
  }

  await apriOggi(page);
  await page.getByRole('button', { name: 'Mangiato come previsto: Torta di mele' }).click();
  // Le porzioni messe nel menu di domani sono già proposte come avanzo.
  const avanzi = page.getByRole('dialog', { name: 'È avanzato qualcosa?' });
  await expect(avanzi).toContainText('Nel menu dei giorni dopo ne avete messe 1');
  await avanzi.getByRole('button', { name: '✓ Mangiato · 1 porzione avanzata' }).click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(async () =>
      sql<{ nome: string; q: number }>(
        `select nome, quantita::float as q from lotto where ingrediente_id = 'ing:avanzo' and eliminato_il is null
            and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
        [luca.id],
      ),
    )
    .toEqual([{ nome: 'Torta di mele', q: 1 }]);
});

test('Antonino propone la settimana: si cambia o si toglie, entra solo ciò che si conferma, e lui impara', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Proposte');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await page.getByRole('button', { name: 'Antonino, riempi la settimana' }).click();
  const foglio = page.getByRole('dialog', { name: 'Antonino ti propone la settimana' });
  await expect(foglio.getByRole('list', { name: 'Equilibrio della settimana' })).toBeVisible();
  const voci = foglio.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Togli / }) });
  const quante = await voci.count();
  expect(quante).toBeGreaterThan(0);
  const prima = (await voci.first().textContent()) ?? '';
  await voci.first().getByRole('button', { name: /^Un’altra per / }).click();
  await expect(voci.first()).not.toHaveText(prima);
  await voci.first().getByRole('button', { name: /^Togli / }).click();
  await foglio.getByRole('button', { name: `✓ Metti nel menu (${quante - 1})` }).click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  const proposte = () =>
    sql<{ n: number }>(
      `select count(*)::int as n from portata where origine = 'automatica' and eliminato_il is null
          and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
      [luca.id],
    );
  await expect.poll(async () => (await proposte())[0].n).toBe(quante - 1);
  // Antonino ricorda cosa è stato scelto e cosa scartato.
  const memoria = () =>
    sql<{ scelte: number; scartate: number }>(
      `select (select count(*) from jsonb_object_keys(impostazioni -> 'antonino' -> 'scelte'))::int as scelte,
              (select count(*) from jsonb_object_keys(impostazioni -> 'antonino' -> 'scartate'))::int as scartate
         from famiglia where id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
      [luca.id],
    );
  await expect.poll(async () => (await memoria())[0]).toEqual({ scelte: quante - 1, scartate: 1 });
  // Riaprendo, resta da proporre solo il pasto tolto.
  await page.getByRole('button', { name: 'Antonino, riempi la settimana' }).click();
  await expect(foglio.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Togli / }) })).toHaveCount(1);
});

test('ospiti a cena: porzioni che crescono, allergia controllata, niente nomi', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Ospiti');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('carbonara');
  await page.getByRole('dialog').getByRole('button', { name: /^(Aggiungi )?Spaghetti alla carbonara/ }).click();

  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '👥 Ci sono ospiti?' }).click();
  const ospiti = page.getByRole('dialog', { name: `Ospiti a cena di ${dataLunga(oggi())}` });
  await ospiti.getByRole('button', { name: 'Adulti: uno in più' }).click();
  await ospiti.getByRole('button', { name: 'Bambini: uno in più' }).click();
  await ospiti.getByRole('group', { name: 'Allergie degli ospiti' }).getByRole('button', { name: 'Uova' }).click();
  await ospiti.getByRole('button', { name: 'Salva gli ospiti' }).click();

  await expect(page.getByRole('button', { name: 'Ospiti: 2 adulti e 1 bambino' })).toBeVisible();
  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  const scheda = page.getByRole('dialog', { name: 'Spaghetti alla carbonara' });
  // 1 (Luca) + 2 adulti + 0,6 = 3,6 → 3,5; la carbonara ha le uova.
  await expect(scheda.getByRole('button', { name: 'Automatiche (3,5)' })).toBeVisible();
  await expect(scheda.getByRole('list', { name: 'Non adatta a tutti' })).toBeVisible();
  await expect(scheda.getByText(/Ospiti · /)).toBeVisible();
  await scheda.getByRole('button', { name: 'Chiudi' }).click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

  const famiglia = `(select famiglia_id from utente_famiglia where utente_id = $1)`;
  expect(await sql(`select adulti, bambini, oggetti from ospiti_pasto where famiglia_id = ${famiglia} and eliminato_il is null`, [luca.id])).toEqual([
    { adulti: 2, bambini: 1, oggetti: ['all:uova'] },
  ]);
  expect(await sql(`select interno.porzioni_portata(id)::float as p from portata where famiglia_id = ${famiglia}`, [luca.id])).toEqual([{ p: 3.5 }]);

  // Nessun ospite: si torna a 1 porzione.
  await page.getByRole('button', { name: 'Ospiti: 2 adulti e 1 bambino' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nessun ospite' }).click();
  await expect(page.getByRole('button', { name: /^Ospiti:/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' })).toContainText('1 porzione');
});

test('menu: la griglia si apre sulla settimana di oggi; si passa alla prossima e si aggiunge un piatto', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Prossima');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await expect(page.getByRole('button', { name: `Apri ${dataLunga(oggi())}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Torna a oggi' })).toBeDisabled();

  const lunediProssimo = piuGiorni(lunedi(oggi()), 7);
  // Col dito (sul telefono, dalla fine della griglia che scorre) o subito (sul tablet) si passa alla settimana prossima.
  await vaiAllaSettimanaDi(page, lunediProssimo);
  await scegliGiorno(page, lunediProssimo);
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(lunediProssimo)}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('Pizza');
  await page.getByRole('dialog').getByRole('button', { name: 'Scrivi «Pizza» senza ricetta' }).click();
  await expect(page.getByRole('button', { name: 'Apri Pizza' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Antonino, riempi la settimana' })).toBeVisible();
});

test('scelta del piatto: filtri per categoria e ingrediente, un’idea alla volta, chi mangia in fondo', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Filtri');
  await aggiungiPersona(page, 'Sara');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  const foglio = page.getByRole('dialog', { name: `Cena di ${dataLunga(oggi())}` });
  const tablet = info.project.name === 'tablet';
  // Sul tablet i filtri stanno già nella colonna a sinistra del foglio; sul telefono si apre un foglio «Filtri» sopra questo.
  const filtri = tablet ? foglio : page.getByRole('dialog', { name: 'Filtri' });
  const apriFiltri = async () => {
    if (!tablet) await foglio.getByRole('button', { name: /^Filtri/ }).click();
  };
  const chiudiFiltri = async () => {
    if (!tablet) await filtri.getByRole('button', { name: 'Chiudi' }).click();
  };
  // Sul tablet l'idea di Antonino sta in un foglio a parte, dietro il suo pulsante dedicato:
  // va aperta e richiusa a ogni controllo, perché da aperta coprirebbe la colonna dei filtri.
  const ideaDialog = page.getByRole('dialog', { name: 'Idea di Antonino' });
  const idea = tablet ? ideaDialog.getByRole('region', { name: 'Antonino consiglia' }) : foglio.getByRole('region', { name: 'Antonino consiglia' });
  const apriIdea = async () => {
    if (tablet) await foglio.getByRole('button', { name: '✨ Idea di Antonino →' }).click();
  };
  const chiudiIdea = async () => {
    if (tablet) await ideaDialog.getByRole('button', { name: 'Chiudi' }).click();
  };

  const chi = foglio.getByRole('group', { name: 'Chi mangia questo piatto' });
  if (!tablet) {
    // Chi mangia è sotto l'idea e la ricerca (sul tablet sono in fogli diversi: non comparabili).
    expect((await chi.boundingBox())!.y).toBeGreaterThan((await idea.boundingBox())!.y);
  }

  // Primo di pesce: l'idea e la ricerca seguono gli stessi filtri.
  await apriFiltri();
  await filtri.getByRole('group', { name: 'Categoria' }).getByRole('button', { name: /Primo/ }).click();
  await filtri.getByRole('group', { name: 'Ingrediente principale' }).getByRole('button', { name: /Pesce/ }).click();
  await chiudiFiltri();
  const risultati = foglio.getByRole('list', { name: 'Risultati' });
  await expect(risultati.getByRole('button', { name: /^(Aggiungi )?Spaghetti alle vongole/ })).toBeVisible();
  await expect(risultati.getByRole('button', { name: /carbonara/ })).toHaveCount(0);

  // Un'idea alla volta: «Un'altra» ne mostra una diversa, fino all'ultima.
  await apriIdea();
  const prima = await idea.getByRole('button', { name: /^Metti nel menu/ }).getAttribute('aria-label');
  await idea.getByRole('button', { name: '🔄 Un’altra' }).click();
  await expect(idea.getByRole('button', { name: /^Metti nel menu/ })).not.toHaveAttribute('aria-label', prima!);
  await expect(idea.getByText(/^2 di \d+$/)).toBeVisible();
  await chiudiIdea();
  // Una sola casella: scrivendo un ingrediente lo propone come filtro preciso.
  await apriFiltri();
  await filtri.getByRole('group', { name: 'Ingrediente principale' }).getByRole('button', { name: /Pesce/ }).click();
  await chiudiFiltri();
  await foglio.getByLabel('Cosa si mangia').fill('zucchin');
  await foglio.getByRole('group', { name: 'Ingredienti trovati' }).getByRole('button', { name: /Zucchine/ }).click();
  await expect(foglio.getByRole('button', { name: /Togli Zucchine/ })).toBeVisible();
  await expect(risultati.getByRole('button', { name: /^(Aggiungi )?Pasta con le zucchine/ })).toBeVisible();
  await expect(risultati.getByRole('button', { name: /Spaghetti alle vongole/ })).toHaveCount(0);
  await apriIdea();
  await expect(idea.getByText(/^1 di \d+$/)).toBeVisible();
  const scelta = (await idea.getByRole('button', { name: /^Metti nel menu/ }).getAttribute('aria-label'))!.replace('Metti nel menu ', '');
  await idea.getByRole('button', { name: /^Metti nel menu/ }).click();
  await expect(page.getByRole('button', { name: `Apri ${scelta}` })).toBeVisible();
});

test('Antonino: «mai più» toglie un’idea, in Impostazioni si riprende e si insegna la settimana', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Antonino');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  const tablet = info.project.name === 'tablet';
  const foglio = page.getByRole('dialog', { name: `Cena di ${dataLunga(oggi())}` });
  // Sul tablet l'idea di Antonino sta in un foglio a parte, dietro il suo pulsante dedicato.
  if (tablet) await foglio.getByRole('button', { name: '✨ Idea di Antonino →' }).click();
  const idea = tablet
    ? page.getByRole('dialog', { name: 'Idea di Antonino' }).getByRole('region', { name: 'Antonino consiglia' })
    : foglio.getByRole('region', { name: 'Antonino consiglia' });
  const titolo = (await idea.getByRole('button', { name: /^Metti nel menu/ }).getAttribute('aria-label'))!.replace('Metti nel menu ', '');
  await idea.getByRole('button', { name: `Non proporre più ${titolo}` }).click();
  await expect(idea.getByRole('button', { name: /^Metti nel menu/ })).not.toHaveAttribute('aria-label', `Metti nel menu ${titolo}`);
  if (tablet) await page.getByRole('dialog', { name: 'Idea di Antonino' }).getByRole('button', { name: 'Chiudi' }).click();
  await foglio.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('button', { name: /Il menu della settimana, il piano/ }).click();
  const mai = page.getByRole('list', { name: 'Piatti che non propone più' });
  await expect(mai.getByText(titolo)).toBeVisible();
  await mai.getByRole('button', { name: 'Riproponila' }).click();
  await expect(mai).toHaveCount(0);

  await page.getByRole('button', { name: /La settimana che preferite/ }).click();
  await page.getByRole('button', { name: 'Pesce, almeno: più' }).click();
  await expect(page.getByRole('list', { name: 'Quante volte a settimana' }).getByText('3 volte', { exact: true })).toBeVisible();
  const regole = () =>
    sql<{ r: unknown }>(`select impostazioni -> 'antonino' -> 'regole' as r from famiglia where id in (select famiglia_id from utente_famiglia where utente_id = $1)`, [
      luca.id,
    ]);
  await expect.poll(async () => (await regole())[0].r).toEqual({ obiettivi: { pesce: { min: 3, max: 3 } } });
  await page.getByRole('button', { name: 'Torna alle linee guida' }).click();
  await expect.poll(async () => (await regole())[0].r).toBeNull();
});

test('menu: il ricettario nella scheda del piatto apre la ricetta da leggere', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Ricettario');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a pranzo di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('aglio');
  await page.getByRole('dialog').getByRole('button', { name: /^(Aggiungi )?Spaghetti aglio, olio e peperoncino/ }).click();

  await page.getByRole('button', { name: 'Apri Spaghetti aglio, olio e peperoncino' }).click();
  const scheda = page.getByRole('dialog', { name: 'Spaghetti aglio, olio e peperoncino' });
  await scheda.getByRole('button', { name: 'Apri la ricetta: Spaghetti aglio, olio e peperoncino' }).click();
  const ricetta = page.getByRole('dialog', { name: 'Spaghetti aglio, olio e peperoncino' }).last();
  await expect(ricetta.getByText(`Pranzo di ${dataLunga(oggi())}`)).toBeVisible();
  await expect(ricetta.getByRole('heading', { name: 'Preparazione' })).toBeVisible();
  await expect(ricetta.getByRole('button', { name: 'Duplica' })).toHaveCount(0);
  if (info.project.name === 'telefono') await page.screenshot({ path: 'test-results/ricettario-menu.png' });
  // Chiudendo la ricetta si torna alla scheda del piatto.
  await ricetta.getByRole('button', { name: 'Chiudi' }).click();
  await expect(scheda.getByRole('button', { name: 'Apri la ricetta: Spaghetti aglio, olio e peperoncino' })).toBeVisible();
  if (info.project.name === 'telefono') await page.screenshot({ path: 'test-results/ricettario-scheda.png' });
  await scheda.getByRole('button', { name: 'Chiudi' }).click();

  // In Oggi, nei dettagli del pasto, il piatto mostra il ricettario e si apre con un tocco.
  await apriOggi(page);
  await page.getByRole('button', { name: /Dettagli di pranzo/ }).click();
  const dettaglio = page.getByRole('dialog', { name: 'Pranzo di oggi' });
  await expect(dettaglio.locator('.ricettario-piatto')).toBeVisible();
  if (info.project.name === 'telefono') await page.screenshot({ path: 'test-results/ricettario-oggi.png' });
  await dettaglio.getByRole('button', { name: 'Ricetta: Spaghetti aglio, olio e peperoncino' }).click();
  await expect(page.getByRole('dialog', { name: 'Spaghetti aglio, olio e peperoncino' }).getByText('Pranzo di oggi', { exact: true })).toBeVisible();
});
