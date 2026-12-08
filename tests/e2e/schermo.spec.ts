/**
 * Modalità schermo: il logo apre la settimana a tutto schermo, solo da guardare; il logo dentro, toccato di
 * nuovo, torna alla modifica. Un tocco su un giorno apre il suo foglio modificabile, lo stesso del Menu:
 * si aggiungono o cambiano i piatti senza uscire dalla modalità schermo. Indietro del telefono, solo lì,
 * torna alla settimana restando a tutto schermo (mai uscendone per sbaglio).
 */
import { expect, type Page, test } from '@playwright/test';
import { dataLunga, lunedi, nomeSettimana } from '../../src/dominio/menu';
import { oggi, piuGiorni } from '../../src/dominio/scadenze';
import { apri, apriSezione, creaFamiglia, nuovoUtente } from './aiuti';

const NOMI_GIORNO = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const CARBONARA = 'Spaghetti alla carbonara';
const indietro = (page: Page) => page.evaluate(() => history.back());
const salvato = (page: Page) => expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

/** Dalla scheda iniziale: la carbonara a cena di oggi, nel Calendario. */
async function carbonaraStaseraPerCena(page: Page) {
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('carbonara');
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^(Aggiungi )?${CARBONARA}`) }).click();
  await salvato(page);
}

test('il logo entra ed esce dalla modalità schermo; la settimana si vede, un giorno si apre e si modifica da lì', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Schermo');
  await carbonaraStaseraPerCena(page);

  const entra = page.getByRole('button', { name: 'Modalità schermo: la settimana a tutto schermo' });
  await entra.click();

  const schermo = page.getByRole('dialog', { name: 'Modalità schermo: la settimana' });
  await expect(schermo).toBeVisible();
  await expect(schermo).toContainText(CARBONARA);
  // La settimana si vede solo da guardare: niente «+ Aggiungi» finché non si apre un giorno.
  await expect(schermo.getByRole('button', { name: /Aggiungi/ })).toHaveCount(0);

  // Il tasto Indietro, sulla settimana, non chiude la modalità schermo.
  await indietro(page);
  await expect(schermo).toBeVisible();

  // Un tocco sul giorno di oggi apre il suo foglio modificabile (sul tablet è la testata della griglia, sul
  // telefono la scheda del giorno intera: in entrambi un bottone «Apri <giorno>» solo).
  const giornoOggi = schermo.getByRole('button', { name: new RegExp(`^Apri ${dataLunga(oggi())}`) });
  await giornoOggi.click();
  const foglio = page.getByRole('dialog', { name: dataLunga(oggi()), exact: true });
  await expect(foglio).toBeVisible();
  await expect(foglio).toContainText(CARBONARA);
  // Modificabile come nel Menu: un pasto ancora vuoto ha il suo «+ Aggiungi».
  await expect(foglio.getByRole('button', { name: /^Aggiungi a /i })).not.toHaveCount(0);

  // Il piatto si apre per modificarlo, senza uscire dalla modalità schermo.
  await foglio.getByRole('button', { name: `Apri ${CARBONARA}` }).click();
  const scheda = page.getByRole('dialog', { name: CARBONARA, exact: true });
  await expect(scheda).toBeVisible();
  await scheda.getByRole('button', { name: 'Chiudi' }).click();

  // Indietro chiude solo il foglio del giorno: si resta nella modalità schermo.
  await indietro(page);
  await expect(foglio).toHaveCount(0);
  await expect(schermo).toBeVisible();

  // Il logo dentro la modalità schermo torna alla modifica.
  await schermo.getByRole('button', { name: 'Esci dalla modalità schermo' }).click();
  await expect(schermo).toHaveCount(0);
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calendario', exact: true })).toBeVisible();
});

test('nella modalità schermo si va avanti e indietro di settimana, restando a tutto schermo', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Schermo Settimane');
  await carbonaraStaseraPerCena(page);

  await page.getByRole('button', { name: 'Modalità schermo: la settimana a tutto schermo' }).click();
  const schermo = page.getByRole('dialog', { name: 'Modalità schermo: la settimana' });
  const lun = lunedi(oggi());
  await expect(schermo).toContainText(CARBONARA);
  // Sulla settimana di oggi, niente «Oggi» da toccare: ci si è già.
  await expect(schermo.getByRole('button', { name: 'Oggi' })).toHaveCount(0);

  // Avanti di una settimana: cambia il titolo, la carbonara di oggi non si vede più, e torna il bottone «Oggi».
  await schermo.getByRole('button', { name: 'Settimana successiva' }).click();
  await expect(schermo.getByRole('heading', { name: `Settimana ${nomeSettimana(piuGiorni(lun, 7))}` })).toBeVisible();
  await expect(schermo).not.toContainText(CARBONARA);
  const tornaOggi = schermo.getByRole('button', { name: 'Oggi' });
  await expect(tornaOggi).toBeVisible();

  // Indietro di una settimana si torna a oggi (il bottone «Oggi» scompare); un'altra indietro, alla settimana prima.
  await schermo.getByRole('button', { name: 'Settimana precedente' }).click();
  await expect(tornaOggi).toHaveCount(0);
  await expect(schermo).toContainText(CARBONARA);
  await schermo.getByRole('button', { name: 'Settimana precedente' }).click();
  await expect(schermo.getByRole('heading', { name: `Settimana ${nomeSettimana(piuGiorni(lun, -7))}` })).toBeVisible();

  // «Oggi» torna sempre dritti alla settimana di partenza, restando in modalità schermo.
  await schermo.getByRole('button', { name: 'Oggi' }).click();
  await expect(schermo).toContainText(CARBONARA);
  await expect(schermo).toBeVisible();
});

test('la raccolta differenziata di oggi, se impostata in Impostazioni, si vede nella modalità schermo', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Schermo Raccolta');

  const oggiNome = NOMI_GIORNO[new Date().getDay()];
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Raccolta differenziata');
  await page.getByRole('button', { name: '+ Aggiungi una regola' }).click();
  const foglio = page.getByRole('dialog', { name: 'Nuova regola' });
  await foglio.getByRole('button', { name: 'Organico', exact: true }).click();
  await foglio.getByRole('button', { name: oggiNome, exact: true }).click();
  await foglio.getByRole('button', { name: 'Aggiungi questa regola' }).click();

  await page.getByRole('button', { name: 'Modalità schermo: la settimana a tutto schermo' }).click();
  const schermo = page.getByRole('dialog', { name: 'Modalità schermo: la settimana' });
  await expect(schermo.getByLabel(new RegExp(`Raccolta ${dataLunga(oggi())}: Organico`))).toBeVisible();
});
