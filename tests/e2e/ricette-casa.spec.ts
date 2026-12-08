/**
 * Ricette e casa sul flusso reale: catalogo dal database, comandi veri, telefono e tablet.
 */
import { expect, test } from '@playwright/test';
import { dataLunga } from '../../src/dominio/menu';
import { oggi } from '../../src/dominio/scadenze';
import { aggiungiPersona, apri, creaFamiglia, nuovoUtente, scegliGiorno, scriviData, sql } from './aiuti';

const domani = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

test('ricette: cerca, scala le porzioni, segnala l’allergia e crea la propria versione', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Ricette');
  await aggiungiPersona(page, 'Sara');
  await page.getByRole('button', { name: 'Modifica Sara' }).click();
  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  await page.getByRole('button', { name: 'Uova' }).click();
  await page.getByRole('button', { name: 'Fatto' }).click();
  await page.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('carbonara');
  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  const scheda = page.getByRole('dialog', { name: 'Spaghetti alla carbonara' });
  // Solo chi ha un problema, con l'ingrediente che non va.
  await expect(scheda.getByRole('list', { name: 'Non adatta a tutti' })).toHaveText(/Sara · uova/);
  await expect(scheda.getByText('150 g')).toBeVisible();
  await scheda.getByRole('button', { name: 'Una porzione in più' }).click();
  await scheda.getByRole('button', { name: 'Una porzione in più' }).click();
  await expect(scheda.getByText('6 porzioni')).toBeVisible();
  await expect(scheda.getByText('225 g')).toBeVisible();
  await expect(scheda.getByText('6 pz')).toBeVisible();

  await scheda.getByRole('button', { name: 'Duplica' }).click();
  const editor = page.getByRole('dialog', { name: 'Nuova ricetta' });
  await editor.getByLabel('Titolo').fill('Carbonara di casa');
  await editor.getByLabel('Quantità di Guanciale').fill('200');
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(page.getByRole('dialog', { name: 'Carbonara di casa' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

  const [r] = await sql<{ derivata_da: string; n: number; guanciale: string }>(
    `select r.derivata_da, (select count(*)::int from ricetta_ingrediente where ricetta_id = r.id) as n,
            (select quantita::text from ricetta_ingrediente where ricetta_id = r.id and ingrediente_id = 'ing:guanciale') as guanciale
       from ricetta r where r.titolo = 'Carbonara di casa' and r.famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
    [luca.id],
  );
  expect(r).toEqual({ derivata_da: 'sys:carbonara', n: 6, guanciale: '200' });
});

test('ricetta di Mastercook modificata: prende il posto dell’originale, anche nel menu, e si torna indietro', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Modifiche');
  const carbonara = 'Spaghetti alla carbonara';
  await sql(
    `insert into portata (id, famiglia_id, data, categoria, ricetta_id, porzioni) select gen_random_uuid(), famiglia_id, $2, 'cena', 'sys:carbonara', 2
       from utente_famiglia where utente_id = $1`,
    [luca.id, domani()],
  );
  await page.reload();
  const nelMenu = () =>
    sql<{ ricetta_id: string }>(`select ricetta_id from portata where famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) and eliminato_il is null`, [luca.id]);

  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('carbonara');
  await page.getByRole('button', { name: `Apri ${carbonara}` }).click();
  let scheda = page.getByRole('dialog', { name: carbonara });
  await scheda.getByRole('button', { name: 'Preferita', exact: true }).click();
  await scheda.getByRole('button', { name: 'Modifica', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Modifica ricetta' });
  await expect(editor.getByText('valgono solo per la vostra famiglia')).toBeVisible();
  await expect(editor.getByLabel('Titolo')).toHaveValue(carbonara);
  await editor.getByLabel('Quantità di Guanciale').fill('200');
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();
  scheda = page.getByRole('dialog', { name: carbonara });
  await expect(scheda.getByText('200 g')).toBeVisible();
  await expect(scheda.getByText(/È la vostra versione di/)).toBeVisible();
  await expect(scheda.getByRole('button', { name: 'Preferita', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await scheda.getByRole('button', { name: 'Chiudi' }).click();

  // Una sola carbonara nell'elenco: la vostra.
  await expect(page.getByRole('button', { name: `Apri ${carbonara}` })).toHaveCount(1);
  await expect(page.getByRole('button', { name: `Apri ${carbonara}` })).toContainText('modificata da voi');
  const [mia] = await sql<{ id: string }>(
    `select id from ricetta where derivata_da = 'sys:carbonara' and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`,
    [luca.id],
  );
  await expect.poll(nelMenu).toEqual([{ ricetta_id: mia.id }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: `Apri ${carbonara}` }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('dialog', { name: carbonara }).getByRole('button', { name: 'Torna alla ricetta originale' }).click();
  await expect(page.getByRole('dialog', { name: carbonara })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Apri ${carbonara}` })).toHaveCount(1);
  await expect(page.getByRole('button', { name: `Apri ${carbonara}` })).not.toContainText('modificata da voi');
  await page.getByRole('button', { name: `Apri ${carbonara}` }).click();
  await expect(page.getByRole('dialog', { name: carbonara }).getByText('150 g')).toBeVisible();
  await expect.poll(nelMenu).toEqual([{ ricetta_id: 'sys:carbonara' }]);
});

test('editor: una quantità senza numero non si salva, «q.b.» sì', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Editor');
  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByRole('button', { name: '+ Ricetta' }).click();
  const editor = page.getByRole('dialog', { name: 'Nuova ricetta' });
  await editor.getByLabel('Titolo').fill('Pane e olio');
  await editor.getByRole('button', { name: /Antipasto/ }).click();
  await editor.getByRole('button', { name: '+ Ingrediente' }).click();
  await editor.getByLabel('Ingrediente').fill('pane');
  await editor.getByRole('button', { name: 'Pane', exact: true }).click();
  await editor.getByRole('button', { name: '+ Ingrediente' }).click();
  await editor.getByLabel('Ingrediente').fill('olio extra');
  await editor.getByRole('button', { name: /Olio extravergine/ }).first().click();
  await editor.getByRole('textbox', { name: 'Passaggio 1' }).fill('Taglia il pane e condiscilo con l’olio.');
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(editor.getByRole('alert')).toContainText('scrivi la quantità oppure scegli «q.b.»');

  await editor.getByLabel('Quantità di Pane', { exact: true }).fill('200');
  await editor.getByRole('checkbox', { name: 'q.b.' }).nth(1).check();
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(page.getByRole('dialog', { name: 'Pane e olio' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Pane e olio' }).getByText('q.b.')).toBeVisible();
});

test('lasagna con la besciamella fatta in casa dentro: dosi, ingredienti raggruppati e come si fa', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Lasagna');
  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByRole('button', { name: '+ Ricetta' }).click();
  const editor = page.getByRole('dialog', { name: 'Nuova ricetta' });
  await editor.getByLabel('Titolo').fill('Lasagna di Luca');
  await editor.getByRole('button', { name: /Piatto unico/ }).click();
  await editor.getByRole('button', { name: '+ Ingrediente' }).click();
  await editor.getByLabel('Ingrediente').fill('carne macinata');
  await editor.getByRole('button', { name: 'Carne macinata', exact: true }).click();
  await editor.getByLabel('Quantità di Carne macinata', { exact: true }).fill('500');
  await editor.getByRole('button', { name: '+ Base o salsa (es. besciamella)' }).click();
  await editor.getByRole('group', { name: 'Quanta' }).getByRole('button', { name: 'mezza dose' }).click();
  await editor.getByRole('button', { name: 'Aggiungi alla ricetta' }).click();
  await expect(editor.getByText('🥣 Besciamella fatta in casa')).toBeVisible();
  await editor.getByRole('textbox', { name: 'Passaggio 1' }).fill('Alterna sfoglia, ragù e besciamella e inforna a 180 °C per 40 minuti.');
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();

  const scheda = page.getByRole('dialog', { name: 'Lasagna di Luca' });
  await expect(scheda.getByText('🥣 Besciamella fatta in casa')).toBeVisible();
  await expect(scheda.getByText('500 ml')).toBeVisible();
  await expect(scheda.getByText('Come si fa: Besciamella fatta in casa')).toBeVisible();
  await page.screenshot({ path: info.outputPath('lasagna-besciamella.png'), fullPage: false });

  await scheda.getByRole('button', { name: 'Modifica' }).click();
  const modifica = page.getByRole('dialog', { name: 'Modifica ricetta' });
  await modifica.getByRole('group', { name: 'Quanta Besciamella fatta in casa' }).getByRole('button', { name: '1 dose' }).click();
  await page.screenshot({ path: info.outputPath('editor-besciamella.png'), fullPage: false });
  await modifica.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(scheda.getByText('1 l', { exact: true })).toBeVisible();

  const righe = await sql<{ ingrediente_id: string; quantita: string; dosi: string | null }>(
    `select g.ingrediente_id, g.quantita::text as quantita, g.dosi::text as dosi from ricetta_ingrediente g join ricetta r on r.id = g.ricetta_id
      where r.titolo = 'Lasagna di Luca' and g.eliminato_il is null and r.famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)
      order by g.ordine`,
    [luca.id],
  );
  expect(righe.map((g) => g.ingrediente_id)).toEqual(['ing:carne_macinata', 'ing:latte', 'ing:farina', 'ing:burro', 'ing:sale', 'ing:noce_moscata']);
  expect(righe.find((g) => g.ingrediente_id === 'ing:latte')).toMatchObject({ quantita: '1000.00', dosi: '1' });
});

test('casa: aggiunge, mostra cosa usare presto, scala la quantità usata e stima la data dello sfuso', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Dispensa');
  await page.evaluate(() => window.scrollTo(0, 0)); // sul telefono la barra riappare in cima
  await page.getByRole('button', { name: 'Casa', exact: true }).click();

  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  const nuovo = page.getByRole('dialog', { name: 'Aggiungi in casa' });
  await nuovo.getByLabel('Cosa aggiungi?').fill('yogurt');
  await nuovo.getByRole('button', { name: /Yogurt$/ }).first().click();
  // 4 vasetti da 125 ml: l'unità si sceglie (ml anche per ciò che si pesa) e i vasetti si contano con il +.
  await nuovo.getByLabel('Quantità').fill('125');
  await nuovo.getByLabel('Unità').selectOption('ml');
  for (let i = 0; i < 3; i++) await nuovo.getByRole('button', { name: 'Una confezione in più' }).click();
  await expect(nuovo.getByLabel('Quante confezioni')).toHaveValue('4');
  await expect(nuovo).toContainText('Ognuna da');
  await expect(nuovo).toContainText('In tutto circa 500 g');
  await nuovo.getByRole('button', { name: 'Da consumarsi entro' }).click();
  await scriviData(nuovo, domani());
  await nuovo.getByRole('button', { name: 'Aggiungi', exact: true }).click();

  const presto = page.getByRole('region', { name: 'Da usare presto' });
  // La tendina è chiusa di base e dice quanti prodotti stanno per scadere.
  await expect(presto.getByText('Entro 1 giorno')).toBeHidden();
  await expect(presto.locator('summary')).toContainText('Da usare presto 1');
  await presto.locator('summary').click();
  await expect(presto.getByText('Entro 1 giorno')).toBeVisible();
  await presto.getByRole('button', { name: /Apri Yogurt/ }).click();
  const lotto = page.getByRole('dialog', { name: /Yogurt/ });
  // 4 vasetti chiusi: si usa una parte di uno.
  await expect(lotto).toContainText('4 confezioni: 4 da 125 g');
  await lotto.getByRole('button', { name: 'Ho usato…' }).click();
  await lotto.getByLabel('Quantità').fill('100');
  await lotto.getByRole('button', { name: 'Conferma' }).click();
  // Restano 3 vasetti chiusi e uno aperto.
  await expect(lotto).toContainText('4 confezioni: 3 da 125 g, 1 aperta con 25 g');
  await expect(lotto).toContainText('400 g in frigo');
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await lotto.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  await nuovo.getByLabel('Cosa aggiungi?').fill('insalata');
  await nuovo.getByRole('button', { name: /Insalata$/ }).first().click();
  await nuovo.getByLabel('Quantità').fill('250');
  await nuovo.getByRole('button', { name: 'Senza data' }).click();
  await expect(nuovo.getByText(/Scadenza automatica: .*, cioè 5 giorni in frigo/)).toBeVisible();
  await nuovo.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.getByText('Entro 5 giorni (stima)').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

  const righe = await sql<{ ingrediente_id: string; quantita: string; tipo_data: string; movimenti: number }>(
    `select l.ingrediente_id, l.quantita::text, l.tipo_data, (select count(*)::int from movimento m where m.lotto_id = l.id) as movimenti
       from lotto l where l.famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) order by l.ingrediente_id`,
    [luca.id],
  );
  expect(righe).toEqual([
    { ingrediente_id: 'ing:insalata', quantita: '250', tipo_data: 'stimata', movimenti: 1 },
    { ingrediente_id: 'ing:yogurt', quantita: '400', tipo_data: 'scadenza', movimenti: 2 },
  ]);

});

/** Una piccola immagine PNG vera (8×8, color pomodoro). */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YKCAFTEMLQkAuk5EAekeRxgAAAAASUVORK5CYII=', 'base64');
const immagine = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('foto: si aggiunge anche senza rete, parte prima della ricetta e non si sostituisce senza conferma', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { contesto, page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Foto');
  await page.getByRole('button', { name: 'Ricette' }).click();
  const titolo = `Bruschetta ${info.project.name} ${luca.id.slice(0, 6)}`;

  await contesto.setOffline(true);
  await page.getByRole('button', { name: '+ Ricetta' }).click();
  const editor = page.getByRole('dialog', { name: 'Nuova ricetta' });
  await editor.getByLabel('Titolo').fill(titolo);
  await editor.getByRole('button', { name: /Antipasto/ }).click();
  await editor.locator('input[type=file]').setInputFiles(immagine('bruschetta.png'));
  await expect(editor.getByRole('img', { name: `Foto di ${titolo}` })).toBeVisible();
  await editor.getByRole('button', { name: '+ Ingrediente' }).click();
  await editor.getByLabel('Ingrediente').fill('pane');
  await editor.getByRole('button', { name: 'Pane', exact: true }).click();
  await editor.getByLabel('Quantità di Pane', { exact: true }).fill('200');
  await editor.getByRole('textbox', { name: 'Passaggio 1' }).fill('Tosta il pane.');
  await editor.getByRole('button', { name: 'Salva ricetta' }).click();
  const scheda = page.getByRole('dialog', { name: titolo });
  await expect(scheda.getByRole('img', { name: `Foto di ${titolo}` })).toBeVisible();
  const fotoDiLuca = `select 1 from storage.objects where bucket_id = 'foto'
    and split_part(name, '/', 1)::uuid in (select famiglia_id from utente_famiglia where utente_id = $1)`;
  expect(await sql(fotoDiLuca, [luca.id])).toHaveLength(0);

  await contesto.setOffline(false);
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato', { timeout: 20_000 });
  const [r] = await sql<{ foto: string; caricata: boolean }>(
    `select r.foto, exists (select 1 from storage.objects o where o.bucket_id = 'foto' and o.name = r.foto) as caricata from ricetta r where r.titolo = $1`,
    [titolo],
  );
  expect(r.caricata).toBe(true);

  // Una foto nuova chiede conferma: rifiutando, resta quella di prima.
  await scheda.getByRole('button', { name: 'Modifica' }).click();
  const modifica = page.getByRole('dialog', { name: 'Modifica ricetta' });
  page.once('dialog', (d) => void d.dismiss());
  await modifica.locator('input[type=file]').setInputFiles(immagine('altra.png'));
  await modifica.getByLabel('Titolo').fill(`${titolo} con pomodoro`);
  await modifica.getByRole('button', { name: 'Salva ricetta' }).click();
  await expect(page.getByRole('dialog', { name: `${titolo} con pomodoro` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  const [dopo] = await sql<{ foto: string }>(`select foto from ricetta where titolo = $1`, [`${titolo} con pomodoro`]);
  expect(dopo.foto).toBe(r.foto);

  // Su un altro dispositivo la foto arriva dal deposito.
  const { page: tablet } = await apri(browser, luca, info.project.use);
  await tablet.getByRole('button', { name: 'Ricette' }).click();
  await tablet.getByLabel('Cerca', { exact: true }).fill('bruschetta');
  await tablet.getByRole('button', { name: `Apri ${titolo} con pomodoro` }).click();
  await expect(tablet.getByRole('img', { name: `Foto di ${titolo} con pomodoro` })).toBeVisible();
});

test('crudi e testo libero: il guanciale cotto e «niente funghi» vanno bene sulla carbonara, la bresaola no finché non la segnate «va bene»; l’icona si sceglie per la famiglia', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Crudi');
  await aggiungiPersona(page, 'Anna');
  await page.getByRole('button', { name: 'Modifica Anna' }).click();
  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  await page.getByRole('button', { name: 'Esigenza' }).click();
  await page.getByRole('button', { name: 'Niente salumi crudi' }).click();
  // Scritto a parole: l'app dice cosa ha capito e lo controlla come un ingrediente.
  await page.getByLabel(/Altro: scrivi l’alimento/).fill('Niente funghi');
  await expect(page.getByText('l’app controlla 🍄 funghi')).toBeVisible();
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.getByText(/«Niente funghi»: l’app controlla 🍄 funghi/)).toBeVisible();
  await page.getByRole('button', { name: 'Fatto' }).click();
  await page.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('carbonara');
  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  await expect(page.getByRole('dialog', { name: 'Spaghetti alla carbonara' }).getByText('Adatta a tutti')).toBeVisible();
  await page.getByRole('button', { name: 'Chiudi' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('bresaola');
  await page.getByRole('button', { name: 'Apri Bresaola, rucola e grana' }).click();
  const bresaola = page.getByRole('dialog', { name: 'Bresaola, rucola e grana' });
  await expect(bresaola.getByText('Anna · bresaola senza cottura')).toBeVisible();
  // L'avete controllata e per voi va bene: si segna, con una conferma perché scavalca un'esigenza.
  page.once('dialog', (d) => void d.accept());
  await bresaola.getByRole('button', { name: 'Va bene per Anna' }).click();
  await expect(bresaola.getByText('Adatta a tutti')).toBeVisible();
  await expect(bresaola.getByText('Anna · segnata «va bene» da voi')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(() => sql(`select ricetta_id from ricetta_verificata where famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) and eliminato_il is null`, [luca.id]))
    .toEqual([{ ricetta_id: 'sys:bresaola_rucola' }]);
  await page.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByLabel('Cerca', { exact: true }).fill('basmati');
  const voce = page.getByRole('button', { name: 'Apri Riso basmati speziato (pulao)' });
  // Il riso basmati ha il suo disegno (mc:riso), non più l'emoji generica 🍚.
  await expect(voce.locator('svg.icona-cibo')).toBeVisible();
  await voce.click();
  await page.getByRole('button', { name: 'Cambia icona: Riso basmati speziato (pulao)' }).click();
  await page.getByRole('dialog', { name: 'Cambia icona' }).getByRole('button', { name: 'Usa 🍛' }).click();
  await expect(page.getByRole('button', { name: 'Cambia icona: Riso basmati speziato (pulao)' })).toContainText('🍛');
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(() => sql(`select ricetta_id, emoji from icona_ricetta where famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1)`, [luca.id]))
    .toEqual([{ ricetta_id: 'sys:riso_basmati_spezie', emoji: '🍛' }]);

  // Anche un'icona disegnata da Mastercook, per i piatti che non hanno un'emoji.
  await page.getByRole('button', { name: 'Cambia icona: Riso basmati speziato (pulao)' }).click();
  await page.getByRole('dialog', { name: 'Cambia icona' }).getByRole('group', { name: 'Icone disegnate: Piatti' }).getByRole('button', { name: 'Usa Risotto' }).click();
  await expect(page.getByRole('button', { name: 'Cambia icona: Riso basmati speziato (pulao)' }).locator('svg.icona-cibo')).toBeVisible();
  await expect
    .poll(() => sql(`select emoji from icona_ricetta where famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) and eliminato_il is null`, [luca.id]))
    .toEqual([{ emoji: 'mc:risotto' }]);
});

test('una ricetta da verificare si chiude anche con «❌ non va bene», e si può togliere', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Dubbi');
  await aggiungiPersona(page, 'Anna');
  await page.getByRole('button', { name: 'Modifica Anna' }).click();
  await page.getByRole('button', { name: '+ Aggiungi' }).click();
  await page.getByRole('button', { name: 'Esigenza' }).click();
  await page.getByRole('button', { name: 'Niente formaggi a latte crudo' }).click();
  await page.getByRole('button', { name: 'Fatto' }).click();
  await page.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('insalata greca');
  await page.getByRole('button', { name: 'Apri Insalata greca' }).click();
  const greca = page.getByRole('dialog', { name: 'Insalata greca' });
  await expect(greca.getByText(/Anna · /)).toBeVisible();
  await greca.getByRole('button', { name: 'Non va bene per Anna' }).click();
  await expect(greca.getByText('Anna · segnata «non va bene» da voi')).toBeVisible();
  await expect(greca.getByRole('button', { name: 'Va bene per Anna' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  const segnate = () =>
    sql(`select ricetta_id, va_bene from ricetta_verificata where famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) and eliminato_il is null`, [luca.id]);
  await expect.poll(segnate).toEqual([{ ricetta_id: 'sys:insalata_greca', va_bene: false }]);

  await greca.getByRole('button', { name: 'Togli «non va bene» per Anna' }).click();
  await expect(greca.getByText(/Anna · /)).toBeVisible();
  await expect.poll(segnate).toEqual([]);
});

test('foto del frigo: prima l’avviso su Google, poi si controlla e in casa entra solo ciò che si conferma', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Foto');
  await page.evaluate(() => window.scrollTo(0, 0)); // sul telefono la barra riappare in cima
  await page.getByRole('button', { name: 'Casa', exact: true }).click();
  // Casa vuota: «Foto» porta dritto alla foto del frigo.
  await page.getByRole('button', { name: '📷 Foto', exact: true }).click();
  const foglio = page.getByRole('dialog', { name: 'Foto del frigo' });
  await expect(foglio.getByRole('note')).toContainText('Google non la usa per addestrare i suoi modelli');
  await foglio.getByRole('button', { name: 'Ho capito, continua' }).click();
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const foto = { name: 'frigo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') };
  // Una famiglia nuova non ha la chiave: l'app dice dove metterla.
  await foglio.getByLabel('Foto del frigo').setInputFiles(foto);
  await expect(foglio.getByRole('alert')).toContainText('chi amministra la inserisce in Impostazioni');
  await foglio.getByRole('button', { name: 'Chiudi' }).click();

  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Foto del frigo' }).click();
  const chiave = page.getByLabel('Chiave Gemini', { exact: true });
  await expect(chiave).toContainText('Nessuna chiave');
  await page.getByLabel('Chiave Gemini della famiglia').fill('AIzaProva_chiave-della-famiglia-1234');
  await page.getByRole('button', { name: 'Salva la chiave' }).click();
  await expect(chiave).toContainText('Chiave della famiglia inserita e attiva (finisce con …1234)');
  await expect(page.getByLabel('Chiave Gemini della famiglia')).toHaveValue('');

  await page.evaluate(() => window.scrollTo(0, 0)); // sul telefono la barra riappare in cima
  await page.getByRole('button', { name: 'Casa', exact: true }).click();
  await page.getByRole('button', { name: '📷 Foto', exact: true }).click();
  await foglio.getByLabel('Foto del frigo').setInputFiles(foto);
  const elenco = foglio.getByRole('list', { name: 'Alimenti nella foto' });
  await expect(elenco).toContainText('«oggetto misterioso»: non lo trovo nel catalogo');
  // Le zucchine non hanno quantità: o la si scrive o si toglie. Le uova non ci sono davvero.
  await elenco.getByRole('listitem').filter({ hasText: 'Uova' }).getByRole('checkbox').uncheck();
  await foglio.getByRole('button', { name: 'Aggiungi in casa (2)' }).click();
  await expect(foglio.getByRole('alert')).toContainText('Scrivi la quantità di zucchine');
  await foglio.getByLabel('Quantità di Zucchine').fill('300');
  await foglio.getByRole('button', { name: 'Aggiungi in casa (2)' }).click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');
  await expect
    .poll(async () =>
      sql<{ ingrediente_id: string; q: number; unita: string; luogo: string }>(
        `select ingrediente_id, quantita::float as q, unita, luogo from lotto where eliminato_il is null
            and famiglia_id in (select famiglia_id from utente_famiglia where utente_id = $1) order by ingrediente_id collate "C"`,
        [luca.id],
      ),
    )
    .toEqual([
      { ingrediente_id: 'ing:latte', q: 1000, unita: 'ml', luogo: 'frigo' },
      { ingrediente_id: 'ing:zucchina', q: 300, unita: 'g', luogo: 'frigo' },
    ]);
  // La seconda volta l'avviso non si ripete.
  // Ora in frigo c'è qualcosa: «Foto» chiede se aggiungere o verificare.
  await page.getByRole('button', { name: '📷 Foto', exact: true }).click();
  await page.getByRole('dialog', { name: 'Foto' }).getByRole('button', { name: /Aggiungi quello che vedi/ }).click();
  await expect(foglio.getByLabel('Foto del frigo')).toBeAttached();
});

test('ricette ⭐ preferite e 💫 da ospiti, cerca per ingrediente e suggerite, anche nella scelta del piatto', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Stelle');

  await page.getByRole('button', { name: 'Ricette' }).click();
  await page.getByLabel('Cerca', { exact: true }).fill('carbonara');
  await page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' }).click();
  const scheda = page.getByRole('dialog', { name: 'Spaghetti alla carbonara' });
  await expect(scheda.getByRole('button', { name: 'Preferita', exact: true })).toContainText('Aggiungi ai preferiti');
  await scheda.getByRole('button', { name: 'Preferita', exact: true }).click();
  await expect(scheda.getByRole('button', { name: 'Preferita', exact: true })).toContainText('Nei preferiti');
  await scheda.getByRole('button', { name: 'Da ospiti', exact: true }).click();
  await expect(scheda.getByRole('button', { name: 'Preferita', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(scheda.getByRole('button', { name: 'Da ospiti', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await scheda.getByRole('button', { name: 'Chiudi' }).click();
  await expect(page.getByRole('img', { name: 'preferita e da ospiti' })).toBeVisible();
  await page.getByLabel('Cerca', { exact: true }).fill('');

  // Solo le preferite; poi dal ricettario la preferita viene prima, con il perché.
  const segnate = page.getByRole('group', { name: 'Ricette segnate' });
  await segnate.getByRole('button', { name: '⭐ Preferite' }).click();
  await expect(page.getByText('1 ricetta', { exact: false })).toBeVisible();
  await segnate.getByRole('button', { name: '⭐ Preferite' }).click();
  await page.getByRole('group', { name: 'Suggerisci' }).getByRole('button', { name: '📖 Dal ricettario' }).click();
  const prima = page.getByRole('button', { name: /^Apri / }).first();
  await expect(prima).toHaveAccessibleName('Apri Spaghetti alla carbonara');
  await expect(prima.getByText(/⭐ preferita/)).toBeVisible();
  // Con la casa vuota «con ciò che ho» non si può usare.
  await expect(page.getByRole('group', { name: 'Suggerisci' }).getByRole('button', { name: '🏠 Con ciò che ho' })).toBeDisabled();

  // Una sola casella: scrivendo un ingrediente lo propone come filtro preciso.
  await page.getByLabel('Cerca', { exact: true }).fill('zucchin');
  await page.getByRole('group', { name: 'Ingredienti trovati' }).getByRole('button', { name: /Zucchine/ }).click();
  await expect(page.getByRole('button', { name: 'Apri Pasta con le zucchine' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apri Spaghetti alla carbonara' })).toHaveCount(0);

  // Nella scelta del piatto: il filtro ⭐ trova la carbonara.
  await scegliGiorno(page, oggi());
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  const foglio = page.getByRole('dialog');
  const tablet = info.project.name === 'tablet';
  // Sul tablet i filtri stanno già nella colonna a sinistra; sul telefono si apre un foglio «Filtri» sopra questo.
  const filtri = tablet ? foglio : page.getByRole('dialog', { name: 'Filtri' });
  if (!tablet) await foglio.getByRole('button', { name: /^Filtri/ }).click();
  await filtri.getByRole('group', { name: 'Ricette segnate' }).getByRole('button', { name: '⭐ Preferite' }).click();
  if (!tablet) await filtri.getByRole('button', { name: 'Chiudi' }).click();
  const risultati = foglio.getByRole('list', { name: 'Risultati' });
  // Sul tablet ogni riga ha due pulsanti (📖 e +) invece di uno solo.
  await expect(risultati.getByRole('button')).toHaveCount(tablet ? 2 : 1);
  await expect(risultati.getByRole('button', { name: /^(Aggiungi )?Spaghetti alla carbonara/ })).toBeVisible();
  // Sul tablet l'idea di Antonino sta in un foglio a parte, dietro il suo pulsante dedicato.
  if (tablet) await foglio.getByRole('button', { name: '✨ Idea di Antonino →' }).click();
  const idea = tablet
    ? page.getByRole('dialog', { name: 'Idea di Antonino' }).getByRole('region', { name: 'Antonino consiglia' })
    : foglio.getByRole('region', { name: 'Antonino consiglia' });
  await expect(idea.getByRole('button', { name: 'Metti nel menu Spaghetti alla carbonara' })).toBeVisible();
});
