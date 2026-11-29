/**
 * «Aggiorna l’app» in Impostazioni: si vede con la data della versione e, toccato, ricarica l'app.
 */
import { expect, test } from '@playwright/test';
import { apri, creaFamiglia, nuovoUtente } from './aiuti';

test('impostazioni: «Aggiorna l’app» ricarica e si torna nell’app', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Aggiorna');
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await page.getByRole('heading', { name: 'Questo dispositivo' }).click();
  await expect(page.getByText(/Versione dell’app \d+ · del /)).toBeVisible();
  const ricarica = page.waitForEvent('load');
  await page.getByRole('button', { name: /Aggiorna l’app/ }).click();
  await ricarica;
  // Il nome della famiglia si vede solo nella barra laterale (tablet): sul telefono resta nascosto, ma c'è.
  await expect(page.getByText('Casa Aggiorna', { exact: true })).toHaveText('Casa Aggiorna', { timeout: 30_000 });
});
