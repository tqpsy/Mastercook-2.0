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
  // Il Calendario si apre già col foglio di oggi: si richiude, così i test trovano la griglia libera.
  await page.getByRole('dialog', { name: dataLunga(oggi()), exact: true }).getByRole('button', { name: 'Chiudi' }).click();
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

/** Il Calendario apre da solo il foglio di oggi (anche dopo un ricarico): se è ancora aperto lo si chiude,
 * altrimenti il suo sfondo blocca i tocchi sulla griglia o sulla barra sottostanti. */
async function chiudiFoglioOggiSeAperto(page: Page) {
  // `exact` evita di scambiare il foglio del giorno per un altro foglio il cui titolo lo contiene
  // (es. «Cena di lunedì 7 dicembre», aperto da «+ Aggiungi»).
  const foglio = page.getByRole('dialog', { name: dataLunga(oggi()), exact: true });
  if (await foglio.count()) await foglio.getByRole('button', { name: 'Chiudi' }).click();
}

/** Tocca una scheda della barra. Dopo un ricarico il Calendario riparte da capo e apre da solo il foglio di
 * oggi appena i dati finiscono di caricare: se compare proprio mentre si tocca (il suo sfondo coprirebbe
 * anche la barra), si chiude e si ritenta, invece di restare bloccati. */
export async function vaiAScheda(page: Page, nome: string) {
  const bottone = page.getByRole('button', { name: nome, exact: true });
  for (let tentativo = 0; tentativo < 10; tentativo++) {
    try {
      await bottone.click({ timeout: 1000 });
      return;
    } catch {
      await chiudiFoglioOggiSeAperto(page);
    }
  }
  await bottone.click();
}

/** Menu: scorre la griglia della settimana (settimana dopo o prima, finché serve) finché non mostra `data`. */
export async function vaiAllaSettimanaDi(page: Page, data: string) {
  const giorno = page.getByRole('button', { name: `Apri ${dataLunga(data)}` });
  const griglia = page.getByRole('region', { name: 'Settimana' });
  // La direzione si decide guardando il lunedì già visibile, non «oggi»: altrimenti tornare a oggi dopo essere
  // andati avanti (o viceversa) sbaglia verso e scorre all'infinito nella direzione opposta.
  // Si aspetta che la griglia sia pronta (dopo un ricarico può volerci un momento) prima di controllare
  // il foglio di oggi: altrimenti il controllo arriva troppo presto e lo perde.
  const visibile = await griglia.locator('[data-giorno]').first().getAttribute('data-giorno');
  await chiudiFoglioOggiSeAperto(page);
  const verso: 'avanti' | 'indietro' = data < (visibile ?? oggi()) ? 'indietro' : 'avanti';
  for (let i = 0; i < 8 && !(await giorno.count()); i++) {
    // Sul telefono la griglia scorre lei i giorni: si cambia settimana solo quando è già al bordo (vedi useScorrimento).
    await griglia.evaluate((el, v) => void (el.scrollLeft = v === 'avanti' ? el.scrollWidth : 0), verso);
    await scorri(griglia, verso);
  }
}

/** Apre la finestra di un giorno (il suo numero in cima alla griglia), scorrendo fino alla sua settimana se serve. */
export async function scegliGiorno(page: Page, data: string) {
  await vaiAllaSettimanaDi(page, data);
  await page.getByRole('button', { name: `Apri ${dataLunga(data)}` }).click();
}

/** Torna al Calendario e apre il foglio di oggi: saluto, pasto in evidenza, Mangiato/Cambia, spesa del giorno. */
export async function apriOggi(page: Page) {
  await vaiAScheda(page, 'Calendario');
  await scegliGiorno(page, oggi());
}

/** Apre una sezione delle Impostazioni (sono chiuse all'inizio); se è già aperta la lascia com'è. */
export async function apriSezione(page: Page, titolo: string) {
  const sezione = page.locator('details.sezione', { has: page.getByRole('heading', { name: titolo, exact: true }) });
  if (!(await sezione.evaluate((d) => (d as HTMLDetailsElement).open))) await sezione.getByRole('heading', { name: titolo, exact: true }).click();
}

/** Famiglia sta dentro Impostazioni (la barra in basso ha cinque schede). */
export async function vaiAFamiglia(page: Page) {
  await vaiAScheda(page, 'Impostazioni');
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
