/**
 * Leggere il calendario della raccolta differenziata da un PDF disegnato dal comune (non una foto o una
 * scansione), senza Gemini: molti di questi PDF non sono immagini ma pagine vettoriali, con ogni giorno colorato
 * davvero — si può leggere il colore esatto dal file stesso, con la stessa precisione con cui lo vede chi l'ha
 * disegnato, invece di farlo descrivere a un modello che può sbagliare un giorno su cento. Vale solo per questo
 * tipo di PDF (una lista di giorni per mese, con una legenda a colori): se il documento non ha questa forma —
 * una foto, una scansione, un disegno diverso — `leggiCalendarioPdf` restituisce `null` e si torna a Gemini
 * (src/ui/raccoltaPdf.ts lo orchestra, con pdf.js e un canvas, sul telefono).
 *
 * Modulo puro: prende solo testo con posizione e una funzione che dà il colore in un punto, nessuna libreria di
 * PDF o di canvas qui dentro, per restare testabile con dati finti.
 */
import type { TipoRaccolta } from './raccolta';

export interface ElementoTesto {
  str: string;
  /** Punto PDF (origine in basso a sinistra), come lo dà pdf.js. */
  x: number;
  y: number;
  /** Larghezza del testo, se nota: aiuta a saltare oltre l'etichetta della legenda invece di indovinare. */
  w?: number;
}

/** Il colore in un punto della pagina (RGB 0-255), o `null` se il punto è fuori pagina. */
export type CampionaColore = (x: number, y: number) => [number, number, number] | null;

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const ETICHETTE: { re: RegExp; tipo: TipoRaccolta }[] = [
  { re: /plastic/i, tipo: 'plastica' },
  { re: /\bcarta\b/i, tipo: 'carta' },
  { re: /organic|\bumido\b/i, tipo: 'organico' },
  { re: /vetro/i, tipo: 'vetro' },
  { re: /rifiuto\s*residuo|indifferenziat|secco/i, tipo: 'indifferenziato' },
  { re: /pannolin/i, tipo: 'indifferenziato' }, // stesso bidone del secco (vedi dominio raccolta.ts)
];

const pulito = (s: string) => s.trim().toLowerCase();
const distanza = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Né bianco (sfondo) né nero (testo): un colore che vale la pena guardare. */
const coloreInteressante = (c: [number, number, number]) => !(c[0] > 235 && c[1] > 235 && c[2] > 235) && !(c[0] < 55 && c[1] < 55 && c[2] < 55);

/** L'anno di ogni mese della sequenza, assumendo che vada in ordine (un calendario che passa da dicembre a gennaio cambia anno). */
function anniDeiMesi(mesi: number[], annoIniziale: number): number[] {
  const anni: number[] = [];
  let anno = annoIniziale;
  for (let i = 0; i < mesi.length; i++) {
    if (i > 0 && mesi[i] < mesi[i - 1]) anno++;
    anni.push(anno);
  }
  return anni;
}

/** Il primo anno (2000-2099) scritto nel documento: di solito nel titolo, letto dall'alto. */
function annoNelDocumento(testi: ElementoTesto[]): number | null {
  const candidati = testi.filter((t) => /^20\d{2}$/.test(t.str.trim()));
  if (!candidati.length) return null;
  candidati.sort((a, b) => b.y - a.y);
  return Number(candidati[0].str.trim());
}

/** Le colonne dei mesi: per ciascuno, l'indice (0 = gennaio) e la x della sua colonna di numeri (non dell'intestazione). */
function trovaColonneMesi(testi: ElementoTesto[]): { mese: number; x: number }[] {
  const intestazioni = testi.filter((t) => MESI.includes(pulito(t.str))).map((t) => ({ mese: MESI.indexOf(pulito(t.str)), x: t.x }));
  if (!intestazioni.length) return [];
  const uni = testi.filter((t) => t.str.trim() === '1');
  const usate = new Set<number>();
  const colonne: { mese: number; x: number }[] = [];
  for (const intestazione of intestazioni.sort((a, b) => a.x - b.x)) {
    let migliore = -1;
    let distanzaMigliore = Infinity;
    for (let i = 0; i < uni.length; i++) {
      if (usate.has(i)) continue;
      const d = Math.abs(uni[i].x - intestazione.x);
      if (d < distanzaMigliore) {
        distanzaMigliore = d;
        migliore = i;
      }
    }
    if (migliore === -1 || distanzaMigliore > 60) continue; // nessun giorno «1» vicino: niente colonna per questo mese
    usate.add(migliore);
    colonne.push({ mese: intestazione.mese, x: uni[migliore].x });
  }
  return colonne;
}

/** I giorni (1-31) di una colonna, con la loro y: i numeri interi vicini alla x della colonna, entro metà della distanza fra colonne. */
function trovaGiorniColonna(testi: ElementoTesto[], colonne: { mese: number; x: number }[], x: number): { giorno: number; y: number }[] {
  const altreX = colonne.map((c) => c.x).filter((altra) => altra !== x);
  const tolleranza = altreX.length ? Math.min(20, Math.min(...altreX.map((altra) => Math.abs(altra - x))) / 2) : 15;
  const giorni: { giorno: number; y: number }[] = [];
  for (const t of testi) {
    if (Math.abs(t.x - x) > tolleranza) continue;
    const n = Number(t.str.trim());
    if (Number.isInteger(n) && n >= 1 && n <= 31 && String(n) === t.str.trim()) giorni.push({ giorno: n, y: t.y });
  }
  return giorni;
}

/** Il colore della legenda per ogni tipo: cerca l'etichetta e poi un colore «vero» (né bianco né nero) vicino, prima a destra poi a sinistra. */
function trovaLegenda(testi: ElementoTesto[], campiona: CampionaColore): { tipo: TipoRaccolta; colore: [number, number, number] }[] {
  const trovate: { tipo: TipoRaccolta; colore: [number, number, number] }[] = [];
  for (const etichetta of ETICHETTE) {
    const t = testi.find((t) => etichetta.re.test(t.str));
    if (!t) continue;
    const inizioDestra = t.x + (t.w ?? 60) + 3;
    let colore: [number, number, number] | null = null;
    for (let dx = 0; dx <= 160 && !colore; dx += 2) {
      const c = campiona(inizioDestra + dx, t.y);
      if (c && coloreInteressante(c)) colore = c;
    }
    for (let dx = 5; dx <= 160 && !colore; dx += 2) {
      const c = campiona(t.x - dx, t.y);
      if (c && coloreInteressante(c)) colore = c;
    }
    if (colore) trovate.push({ tipo: etichetta.tipo, colore });
  }
  return trovate;
}

/** Il tipo il cui colore di legenda è più vicino al colore dato, entro una soglia ragionevole; altrimenti nessuno. */
function tipoDiColore(colore: [number, number, number], legenda: { tipo: TipoRaccolta; colore: [number, number, number] }[]): TipoRaccolta | null {
  let migliore: TipoRaccolta | null = null;
  let distanzaMigliore = 70; // soglia: oltre, il colore non assomiglia a nessuno di quelli della legenda
  for (const voce of legenda) {
    const d = distanza(colore, voce.colore);
    if (d < distanzaMigliore) {
      distanzaMigliore = d;
      migliore = voce.tipo;
    }
  }
  return migliore;
}

/**
 * Il colore della riga, dove la maggioranza dei punti campionati è d'accordo: un solo punto, vicino com'è a
 * bordi, icone e al numero del giorno, può cadere su un pixel che non è lo sfondo vero. Campiona largo (non solo
 * vicino al numero) e tiene il colore solo se la maggioranza dei punti lo conferma; altrimenti nessun colore
 * (meglio ometterlo che inventarlo).
 */
function coloreRiga(campiona: CampionaColore, x: number, y: number): [number, number, number] | null {
  const dx = [-12, -9, -6, -3, 6, 10, 14, 18, 25, 32, 40, 50];
  const dy = [0, 2, -2];
  const letti: [number, number, number][] = [];
  for (const px of dx) for (const py of dy) {
    const c = campiona(x + px, y + py);
    if (c) letti.push(c);
  }
  if (!letti.length) return null;
  // Colori molto vicini (antialiasing) si contano insieme, arrotondando a scatti di 12.
  const bucket = (c: [number, number, number]) => c.map((v) => Math.round(v / 12) * 12).join(',');
  const conte = new Map<string, { colore: [number, number, number]; quante: number }>();
  for (const c of letti) {
    const chiave = bucket(c);
    const voce = conte.get(chiave);
    conte.set(chiave, { colore: voce?.colore ?? c, quante: (voce?.quante ?? 0) + 1 });
  }
  const migliore = [...conte.values()].sort((a, b) => b.quante - a.quante)[0];
  return migliore.quante / letti.length >= 0.5 ? migliore.colore : null;
}

/**
 * Legge il calendario, giorno per giorno: `null` se il documento non sembra una lista di giorni per mese con una
 * legenda a colori riconoscibile (meno di 2 mesi trovati, o meno di 3 tipi riconosciuti in legenda) — in quel
 * caso conviene provare con Gemini invece di inventare un risultato incerto.
 */
export function leggiCalendarioPdf(testi: ElementoTesto[], campiona: CampionaColore): { data: string; tipi: TipoRaccolta[] }[] | null {
  const colonne = trovaColonneMesi(testi);
  if (colonne.length < 2) return null;
  const legenda = trovaLegenda(testi, campiona);
  if (legenda.length < 3) return null;
  const anno = annoNelDocumento(testi) ?? new Date().getFullYear();
  const anni = anniDeiMesi(colonne.map((c) => c.mese), anno);

  const giorni: { data: string; tipi: TipoRaccolta[] }[] = [];
  colonne.forEach((colonna, i) => {
    for (const { giorno, y } of trovaGiorniColonna(testi, colonne, colonna.x)) {
      const colore = coloreRiga(campiona, colonna.x, y);
      const tipo = colore && coloreInteressante(colore) && tipoDiColore(colore, legenda);
      const data = `${anni[i]}-${String(colonna.mese + 1).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
      giorni.push({ data, tipi: tipo ? [tipo] : [] });
    }
  });
  // Mesi e legenda trovati non bastano: se quasi nessun giorno ha un colore riconosciuto, il documento ha
  // probabilmente una forma diversa da quella attesa (icone senza sfondo, colori che la legenda non copre…) —
  // meglio dirlo (null, si torna a Gemini) che restituire un calendario quasi tutto vuoto.
  const conTipo = giorni.filter((g) => g.tipi.length > 0).length;
  if (conTipo / giorni.length < 0.1) return null;
  return giorni;
}
