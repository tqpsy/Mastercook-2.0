/**
 * Raccolta differenziata: un calendario a regole (non un giorno fisso per tipo), per coprire gli schemi
 * veri dei comuni italiani. Il metodo principale è leggere una foto o un PDF del calendario del comune con
 * Gemini, da confermare prima di salvare; la procedura guidata è il secondo metodo, una regola alla volta.
 * Quello che ne risulta si vede come promemoria in Oggi (il giorno stesso, o la sera prima per il giorno dopo).
 */
import { expect, test } from '@playwright/test';
import { dataLunga } from '../../src/dominio/menu';
import { oggi } from '../../src/dominio/scadenze';
import { apri, apriOggi, apriSezione, creaFamiglia, nuovoUtente } from './aiuti';

const NOMI_GIORNO = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/** Apre il foglio «Nuova regola», sceglie tipo e giorno con frequenza «Ogni settimana», conferma. */
async function aggiungiRegolaSettimanale(page: import('@playwright/test').Page, tipo: string, giorno: string) {
  await page.getByRole('button', { name: '+ Aggiungi una regola' }).click();
  const foglio = page.getByRole('dialog', { name: 'Nuova regola' });
  await foglio.getByRole('button', { name: tipo, exact: true }).click();
  await foglio.getByRole('button', { name: giorno, exact: true }).click();
  await foglio.getByRole('button', { name: 'Aggiungi questa regola' }).click();
}

test('aggiungo regole con la procedura guidata e Oggi mi ricorda cosa portare fuori', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Raccolta');
  const adesso = new Date();
  const oggiNome = NOMI_GIORNO[adesso.getDay()];
  const domaniNome = NOMI_GIORNO[(adesso.getDay() + 1) % 7];

  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Raccolta differenziata');
  const sezione = page.getByRole('region', { name: 'Raccolta differenziata' });

  await aggiungiRegolaSettimanale(page, 'Organico', oggiNome);
  await expect(sezione.getByText(`Organico · Ogni ${oggiNome}`)).toBeVisible();
  await aggiungiRegolaSettimanale(page, 'Vetro', domaniNome);
  await expect(sezione.getByText(`Vetro · Ogni ${domaniNome}`)).toBeVisible();

  await apriOggi(page);
  await expect(page.getByText('organico oggi')).toBeVisible();
  await expect(page.getByText('vetro stasera, per domani')).toBeVisible();

  // Tolgo la regola dell'organico: resta solo il vetro di domani.
  await page.getByRole('dialog', { name: dataLunga(oggi()), exact: true }).getByRole('button', { name: 'Chiudi' }).click();
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Raccolta differenziata');
  await sezione.getByRole('listitem').filter({ hasText: 'Organico' }).getByRole('button', { name: 'Togli' }).click();
  await apriOggi(page);
  await expect(page.getByText('organico oggi')).not.toBeVisible();
  await expect(page.getByText('vetro stasera, per domani')).toBeVisible();
});

test('calendario della raccolta da un PDF: Gemini propone regole ed eccezioni, si confermano e si salvano', async ({ browser }, info) => {
  const luca = await nuovoUtente('Luca');
  const { page } = await apri(browser, luca, info.project.use);
  await creaFamiglia(page, 'Casa Raccolta PDF');
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Raccolta differenziata');
  const sezione = page.getByRole('region', { name: 'Raccolta differenziata' });
  const pdf = { name: 'calendario raccolta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 prova') };

  const ingressoPdf = sezione.locator('input[type=file][accept="application/pdf"]');

  // Senza chiave Gemini l'app dice dove metterla.
  await ingressoPdf.setInputFiles(pdf);
  await expect(sezione.getByRole('status')).toContainText('serve la chiave Gemini della famiglia');

  await apriSezione(page, 'Foto del frigo');
  await page.getByLabel('Chiave Gemini della famiglia').fill('AIzaProva_chiave-della-famiglia-1234');
  await page.getByRole('button', { name: 'Salva la chiave' }).click();
  await expect(page.getByLabel('Chiave Gemini', { exact: true })).toContainText('finisce con …1234');

  await ingressoPdf.setInputFiles(pdf);
  // Prima si prova a leggerlo da solo (pdf.js, al primo uso scarica il motore: può volerci un po’); questo PDF
  // finto non ha colori veri da campionare, quindi si passa a Gemini e si propone cosa ha letto, da confermare.
  const proposta = page.getByRole('dialog', { name: 'Ho letto questo calendario' });
  await expect(proposta).toBeVisible({ timeout: 30_000 });
  await expect(proposta.getByText('Organico · Ogni lunedì e giovedì')).toBeVisible();
  await expect(proposta.getByText('Plastica e metalli · Ogni mercoledì e sabato')).toBeVisible();
  await expect(proposta.getByText('26/12/2026: salta plastica e metalli')).toBeVisible();
  await proposta.getByRole('button', { name: 'Sostituisci e aggiungi' }).click();
  await expect(sezione.getByRole('status')).toHaveText('Calendario aggiornato.');

  // Le regole e l'eccezione si sono salvate da sole, senza comporle a mano.
  await expect(sezione.getByText('Organico · Ogni lunedì e giovedì')).toBeVisible();
  await expect(sezione.getByText('Plastica e metalli · Ogni mercoledì e sabato')).toBeVisible();
  await expect(sezione.getByText('26/12/2026: salta plastica e metalli')).toBeVisible();
});
