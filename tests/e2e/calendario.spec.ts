/**
 * Calendario: la settimana è solo da guardare; un tocco su un giorno lo apre a schermo intero. Oggi ha la
 * sua pagina (saluto, Mangiato), gli altri giorni quella dei pasti da riempire, con la raccolta differenziata
 * in cima. Indietro del telefono torna alla settimana.
 */
import { expect, type Page, test } from '@playwright/test';
import { dataLunga, lunedi, nomeSettimana } from '../../src/dominio/menu';
import { oggi, piuGiorni } from '../../src/dominio/scadenze';
import { apri, apriSezione, creaFamiglia, nuovoUtente, scegliGiorno } from './aiuti';

const NOMI_GIORNO = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const CARBONARA = 'Spaghetti alla carbonara';
const indietro = (page: Page) => page.evaluate(() => history.back());
const salvato = (page: Page) => expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveAccessibleDescription('Stato del salvataggio: Tutto salvato');

test('la barra non ha più Oggi né il logo cliccabile; la settimana è solo da guardare e un giorno si apre e si modifica', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Calendario');

  const barra = page.getByRole('navigation', { name: 'Schede' });
  await expect(barra.getByRole('button', { name: 'Oggi', exact: true })).toHaveCount(0);
  await expect(barra.getByRole('button', { name: /Modalità schermo/ })).toHaveCount(0);

  // La settimana: nessun «+ Aggiungi» finché non si apre un giorno.
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Aggiungi a / })).toHaveCount(0);

  // Oggi: la pagina con il saluto; si aggiunge la carbonara a cena.
  await scegliGiorno(page, oggi());
  await expect(page.getByRole('heading', { name: /^Buon/ })).toBeVisible();
  await page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(oggi())}` }).click();
  await page.getByRole('dialog').getByLabel('Cosa si mangia').fill('carbonara');
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^(Aggiungi )?${CARBONARA}`) }).click();
  await salvato(page);

  // Indietro del telefono: torna alla settimana, dove la carbonara si vede.
  // (un attimo: la chiusura del foglio riallinea la cronologia, e Indietro premuto nello stesso istante si perderebbe)
  await page.waitForTimeout(500);
  await indietro(page);
  await expect(page.getByRole('button', { name: 'Torna al calendario' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Apri ${dataLunga(oggi())}` })).toBeVisible();

  // Domani: niente saluto, i pasti da riempire.
  await scegliGiorno(page, piuGiorni(oggi(), 1));
  await expect(page.getByRole('heading', { name: /^Buon/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: dataLunga(piuGiorni(oggi(), 1)) })).toBeVisible();
  await expect(page.getByRole('button', { name: `Aggiungi a cena di ${dataLunga(piuGiorni(oggi(), 1))}` })).toBeVisible();
  await page.getByRole('button', { name: 'Torna al calendario' }).click();
  await expect(page.getByRole('button', { name: 'Torna al calendario' })).toHaveCount(0);
});

test('nel Calendario si va avanti e indietro di settimana', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Calendario Settimane');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();

  const lun = lunedi(oggi());
  const tornaOggi = page.getByRole('button', { name: 'Torna a oggi' });
  await expect(page.getByRole('heading', { name: `Settimana ${nomeSettimana(lun)}` })).toBeVisible();
  await expect(tornaOggi).toBeDisabled();

  await page.getByRole('button', { name: 'Settimana successiva' }).click();
  await expect(page.getByRole('heading', { name: `Settimana ${nomeSettimana(piuGiorni(lun, 7))}` })).toBeVisible();
  await expect(tornaOggi).toBeEnabled();
  await page.getByRole('button', { name: 'Settimana precedente' }).click();
  await page.getByRole('button', { name: 'Settimana precedente' }).click();
  await expect(page.getByRole('heading', { name: `Settimana ${nomeSettimana(piuGiorni(lun, -7))}` })).toBeVisible();
  await tornaOggi.click();
  await expect(page.getByRole('heading', { name: `Settimana ${nomeSettimana(lun)}` })).toBeVisible();
});

test('la raccolta differenziata, se impostata, sta in cima alla pagina di ogni giorno', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Calendario Raccolta');

  const domani = piuGiorni(oggi(), 1);
  const domaniNome = NOMI_GIORNO[new Date(`${domani}T12:00:00`).getDay()];
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Raccolta differenziata');
  await page.getByRole('button', { name: '+ Aggiungi una regola' }).click();
  const foglio = page.getByRole('dialog', { name: 'Nuova regola' });
  await foglio.getByRole('button', { name: 'Organico', exact: true }).click();
  await foglio.getByRole('button', { name: domaniNome, exact: true }).click();
  await foglio.getByRole('button', { name: 'Aggiungi questa regola' }).click();

  await scegliGiorno(page, domani);
  await expect(page.getByRole('region', { name: 'Raccolta differenziata' })).toContainText('organico');
  // Anche oggi, dove non passa nulla, la raccolta c'è in vista.
  await page.getByRole('button', { name: 'Torna al calendario' }).click();
  await scegliGiorno(page, oggi());
  await expect(page.getByRole('region', { name: 'Raccolta differenziata' })).toBeVisible();
});

test('la barra delle schede è a scomparsa: sul tablet si chiude con un tocco sulla schermata, restano le icone e la freccia la riapre (e resta chiusa), sul telefono scende scorrendo', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Barra');
  const barra = page.getByRole('navigation', { name: 'Schede' });
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();

  if (info.project.name === 'tablet') {
    const apriBarra = barra.getByRole('button', { name: 'Mostra la barra delle schede' });
    const casa = barra.getByRole('button', { name: 'Casa', exact: true });
    await expect(apriBarra).toHaveCount(0);
    const larghezzaAperta = (await barra.boundingBox())!.width;
    const altezzaIcona = (await casa.locator('.icona').boundingBox())!.y;
    // Un tocco sulla schermata chiude la barra: restano le sole icone, nello stesso punto di prima.
    await page.locator('main.pagina').click({ position: { x: 300, y: 300 } });
    await expect(apriBarra).toBeVisible();
    // La barra si stringe con un'animazione: si aspetta che finisca.
    await expect.poll(async () => (await barra.boundingBox())!.width).toBeLessThan(larghezzaAperta / 3);
    await expect.poll(async () => (await casa.locator('.icona').boundingBox())!.y).toBeCloseTo(altezzaIcona, 0);
    // La scelta resta dopo aver ricaricato.
    await page.reload();
    await expect(apriBarra).toBeVisible();
    // Con la barra chiusa le icone portano direttamente alla scheda, senza riaprirla.
    await casa.click();
    await expect(casa).toHaveAttribute('aria-current', 'page');
    await expect(apriBarra).toBeVisible();
    // Finestra stretta (telefono in verticale, schermo diviso): la barra in basso torna e funziona, anche se era chiusa.
    await page.setViewportSize({ width: 700, height: 900 });
    await expect(apriBarra).toHaveCount(0);
    await barra.getByRole('button', { name: 'Ricette', exact: true }).click();
    await expect(barra.getByRole('button', { name: 'Ricette', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(apriBarra).toBeVisible();
    await apriBarra.click();
    await expect(apriBarra).toHaveCount(0);
    await expect.poll(async () => (await barra.boundingBox())!.width).toBeCloseTo(larghezzaAperta, 0);
  } else {
    await expect(barra.getByRole('button', { name: 'Mostra la barra delle schede' })).toHaveCount(0);
    await page.evaluate(() => {
      document.body.style.minHeight = '3000px';
    });
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(barra).not.toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(barra).toBeInViewport();
    // Scesa la barra, cambiando scheda e tornando indietro non resta nascosta e inattiva.
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect(barra).not.toBeInViewport();
    // (il tocco arriva dal codice: a barra nascosta non c'è nulla da toccare con il dito)
    await page.locator('nav.schede button', { hasText: /^Casa$/ }).dispatchEvent('click');
    await page.locator('nav.schede button', { hasText: /^Calendario$/ }).dispatchEvent('click');
    await expect(barra).toBeInViewport();
    await expect(barra.getByRole('button', { name: 'Casa', exact: true })).toBeEnabled();
  }
});
