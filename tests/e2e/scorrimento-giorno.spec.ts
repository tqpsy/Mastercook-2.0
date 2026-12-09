/**
 * Giorno aperto a schermo intero: si cambia giorno scorrendo di lato, col dito o col mouse trascinato,
 * anche dal vuoto sotto i pasti. Il giorno e la settimana del calendario seguono.
 */
import { expect, type Page, test } from '@playwright/test';
import { oggi, piuGiorni } from '../../src/dominio/scadenze';
import { apri, creaFamiglia, nuovoUtente, scegliGiorno } from './aiuti';

const titolo = (page: Page) => page.locator('.pagina-giorno h2').innerText();

test('nel giorno aperto si scorre di lato per cambiare giorno, col dito e col mouse', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Scorrimento');
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  await scegliGiorno(page, piuGiorni(oggi(), 1));

  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const cdp = await page.context().newCDPSession(page);
  const dito = async (y: number, da: number, a: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: da, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: da + ((a - da) * i) / 10, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  const primo = await titolo(page);
  // Scorrendo a sinistra si va al giorno dopo; dal vuoto in basso, a destra, si torna indietro.
  await dito(60, w * 0.8, w * 0.2);
  await expect.poll(() => titolo(page)).not.toBe(primo);
  const dopo = await titolo(page);
  await dito(h * 0.7, w * 0.2, w * 0.8);
  await expect.poll(() => titolo(page)).toBe(primo);

  // Col mouse: tasto premuto e trascinato; nessun testo selezionato.
  test.skip(!!info.project.use.hasTouch && info.project.name === 'telefono', 'il mouse è per il computer e il tablet con tastiera');
  await page.mouse.move(w * 0.8, 60);
  await page.mouse.down();
  await page.mouse.move(w * 0.2, 62, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => titolo(page)).toBe(dopo);
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
});
