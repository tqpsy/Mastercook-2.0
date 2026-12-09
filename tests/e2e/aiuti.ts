/** Aiuti condivisi dalle prove dell'interfaccia: utenti di prova, sessione nel browser, passi ricorrenti. */
import { type Browser, type BrowserContext, expect, type Locator, type Page } from '@playwright/test';
import { dataLunga } from '../../src/dominio/menu';
import { oggi } from '../../src/dominio/scadenze';

export const SERVER = `http://localhost:${process.env.MC_PORTA_SERVER ?? '14400'}`;

export interface UtenteProva {
  id: string;
  token: string;
  email: string;
  nome: string;
}

export async function nuovoUtente(nome: string, { consenso = true } = {}): Promise<UtenteProva> {
  const r = await fetch(`${SERVER}/prova/utente`, { method: 'POST', body: JSON.stringify({ nome, consenso }) });
  return r.json();
}

export async function sql<T>(testo: string, valori: unknown[] = []): Promise<T[]> {
  const r = await fetch(`${SERVER}/prova/sql`, { method: 'POST', body: JSON.stringify({ testo, valori }) });
  return r.json();
}

export async function apri(
  browser: Browser,
  u: UtenteProva,
  opzioni: Parameters<Browser['newContext']>[0] = {},
  percorso = '',
  prima?: (contesto: BrowserContext) => Promise<void>,
) {
  const contesto = await browser.newContext(opzioni);
  await prima?.(contesto);
  await contesto.addInitScript((utente) => {
    const sessione = {
      access_token: utente.token,
      refresh_token: 'prova',
      token_type: 'bearer',
      expires_in: 86400,
      expires_at: Math.floor(Date.now() / 1000) + 86400,
      user: { id: utente.id, email: utente.email, aud: 'authenticated', role: 'authenticated', user_metadata: { name: utente.nome, given_name: utente.nome } },
    };
    localStorage.setItem('sb-localhost-auth-token', JSON.stringify(sessione));
  }, u);
  const page = await contesto.newPage();
  await page.goto(percorso);
  return { contesto, page };
}

export async function creaFamiglia(page: Page, nome = 'Casa Prova') {
  await page.getByLabel('Nome della famiglia').fill(nome);
  await page.getByRole('button', { name: 'Crea la famiglia' }).click();
  // Si apre sul Calendario: il nome della famiglia si vede solo nella barra laterale (tablet), non qui.
  await expect(page.getByRole('button', { name: 'Calendario', exact: true })).toBeVisible();
}

/** Uno scorrimento col dito sull'elemento: `avanti` = dito verso sinistra (giorno o settimana dopo), `indietro` = verso destra. */
export async function scorri(elemento: Locator, verso: 'avanti' | 'indietro') {
  await elemento.evaluate((el, verso) => {
    const r = el.getBoundingClientRect();
    const y = r.top + Math.min(r.height / 2, 30);
    const x = r.left + r.width / 2;
    const dx = (verso === 'avanti' ? -1 : 1) * Math.max(120, r.width * 0.6);
    const tocco = (cx: number) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
    const evento = (tipo: string, cx: number, attivo: boolean) =>
      el.dispatchEvent(new TouchEvent(tipo, { touches: attivo ? [tocco(cx)] : [], changedTouches: [tocco(cx)], bubbles: true, cancelable: true }));
    evento('touchstart', x, true);
    evento('touchmove', x + dx / 2, true);
    evento('touchend', x + dx, false);
  }, verso);
}

/** Calendario: la scheda aperta sulla settimana (se era aperto un giorno, torna indietro). */
export async function vaiAlCalendario(page: Page) {
  // Sul telefono la barra scende fuori schermo scorrendo verso il basso: tornando in cima ricompare.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Calendario', exact: true }).click();
  const torna = page.getByRole('button', { name: 'Torna al calendario' });
  if (await torna.isVisible()) await torna.click();
}

/** Calendario: cambia settimana (frecce) finché non mostra `data`. */
export async function vaiAllaSettimanaDi(page: Page, data: string) {
  await vaiAlCalendario(page);
  const giorno = page.getByRole('button', { name: `Apri ${dataLunga(data)}` });
  const tornaOggi = page.getByRole('button', { name: 'Torna a oggi' });
  if (await tornaOggi.isEnabled()) await tornaOggi.click();
  const freccia = page.getByRole('button', { name: data < oggi() ? 'Settimana precedente' : 'Settimana successiva' });
  for (let i = 0; i < 8 && !(await giorno.count()); i++) await freccia.click();
}

/** Apre la pagina di un giorno dal Calendario (per oggi è la pagina Oggi), cambiando settimana se serve. */
export async function scegliGiorno(page: Page, data: string) {
  await vaiAllaSettimanaDi(page, data);
  await page.getByRole('button', { name: `Apri ${dataLunga(data)}` }).click();
}

/** La pagina di oggi, dal Calendario. */
export const apriOggi = (page: Page) => scegliGiorno(page, oggi());

/** Apre una sezione delle Impostazioni (sono chiuse all'inizio); se è già aperta la lascia com'è. */
export async function apriSezione(page: Page, titolo: string) {
  const sezione = page.locator('details.sezione', { has: page.getByRole('heading', { name: titolo, exact: true }) });
  if (!(await sezione.evaluate((d) => (d as HTMLDetailsElement).open))) await sezione.getByRole('heading', { name: titolo, exact: true }).click();
}

/** Famiglia sta dentro Impostazioni (la barra in basso ha cinque schede). */
export async function vaiAFamiglia(page: Page) {
  await page.getByRole('button', { name: 'Impostazioni' }).click();
  await apriSezione(page, 'Famiglia');
  await page.getByRole('button', { name: /^Famiglia/ }).click();
}

/** Scrive una data (aaaa-mm-gg) nelle 3 caselle a 2 cifre di CampoData (giorno, mese, anno), dentro `scope`. */
export async function scriviData(scope: Locator | Page, data: string) {
  const [, aa, mm, gg] = /^\d{2}(\d{2})-(\d{2})-(\d{2})$/.exec(data) ?? [];
  await scope.getByLabel('Giorno', { exact: true }).fill(gg);
  await scope.getByLabel('Mese', { exact: true }).fill(mm);
  await scope.getByLabel('Anno', { exact: true }).fill(aa);
}

export async function aggiungiPersona(page: Page, nome: string) {
  await vaiAFamiglia(page);
  await page.getByRole('button', { name: '+ Persona' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(nome);
  await page.getByRole('button', { name: 'Bambino' }).click();
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await expect(page.getByRole('button', { name: `Modifica ${nome}` })).toBeVisible();
}
