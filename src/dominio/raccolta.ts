/**
 * Raccolta differenziata: calendario a regole (non un elenco di 365 giorni), per coprire gli schemi veri
 * dei comuni italiani — settimanale, a settimane alterne o ogni N settimane, mensile, per zona — più le
 * eccezioni per le festività (saltata, spostata, o una raccolta in più). Si salva in
 * famiglia.impostazioni.raccolta (comando imposta_calendario_raccolta): le regole restano valide di anno
 * in anno, si aggiungono solo le eccezioni nuove (es. le festività dell'anno che viene).
 *
 * La fonte principale è la lettura di una foto o di un PDF del calendario del comune con Gemini
 * (src/piattaforma/fotoFrigo.ts): il documento ha già stampata tutta la complessità vera. Gemini legge le
 * regole e trascrive giorno per giorno cosa vede sul documento; le eccezioni (festività saltate, spostate, o
 * una raccolta in più) le calcola `raccoltaDaLettura` qui sotto, confrontando quella trascrizione con le
 * regole appena lette — un confronto meccanico su 365 giorni, più affidabile fatto dal codice che chiesto a
 * un modello linguistico. La procedura guidata in Impostazioni serve per chi non ha un documento, o per
 * correggere/aggiungere a mano.
 */
import { lunedi } from './menu';
import { giorniTra, piuGiorni } from './scadenze';

export type TipoRaccolta = 'organico' | 'carta' | 'plastica' | 'vetro' | 'indifferenziato';

export const TIPI_RACCOLTA: { valore: TipoRaccolta; nome: string }[] = [
  { valore: 'organico', nome: 'Organico' },
  { valore: 'carta', nome: 'Carta e cartone' },
  { valore: 'plastica', nome: 'Plastica e metalli' },
  { valore: 'vetro', nome: 'Vetro' },
  { valore: 'indifferenziato', nome: 'Indifferenziato' },
];

const VALORI = TIPI_RACCOLTA.map((t) => t.valore);
const FREQUENZE = ['ogni_settimana', 'ogni_n_settimane', 'mensile'] as const;
const AZIONI_ECCEZIONE = ['salta', 'sposta', 'aggiungi'] as const;

export type Frequenza = (typeof FREQUENZE)[number];
export type AzioneEccezione = (typeof AZIONI_ECCEZIONE)[number];

export interface Regola {
  id: string;
  tipo: TipoRaccolta;
  /** Giorni della settimana in cui passa (di solito uno solo): 0 = domenica … 6 = sabato. */
  giorni: number[];
  frequenza: Frequenza;
  /** Solo per `ogni_n_settimane`: ogni quante settimane passa (2 = alterne, 3, 4…). */
  ogni?: number;
  /** Solo per `ogni_n_settimane`: una data qualsiasi di una settimana in cui passa, per calcolare le altre. */
  ancora?: string;
  /** Solo per `mensile`: quale occorrenza del giorno nel mese (1 = la prima, 2 = la seconda… -1 = l'ultima). */
  occorrenza?: number;
  /** Solo se il comune ha più zone (Impostazioni › Raccolta differenziata): a quale si applica. */
  zona?: string;
  /** Periodo di validità (regole stagionali): senza, vale sempre. */
  dal?: string;
  al?: string;
}

export interface Eccezione {
  id: string;
  data: string;
  azione: AzioneEccezione;
  /** Tipi coinvolti; vuoto o assente = tutti quelli previsti quel giorno (solo per `salta`). */
  tipi?: TipoRaccolta[];
  /** Solo per `sposta`: la nuova data. */
  nuovaData?: string;
}

export interface Zona {
  id: string;
  nome: string;
}

export interface CalendarioRaccolta {
  regole: Regola[];
  eccezioni: Eccezione[];
  zone: Zona[];
  /** La zona scelta dalla famiglia, se il comune ne ha più di una. */
  zonaScelta?: string;
}

export const CALENDARIO_VUOTO: CalendarioRaccolta = { regole: [], eccezioni: [], zone: [] };

/** Cosa Gemini ha letto per quel giorno sul documento: la data e i tipi che porta (vuoto = nessun colore). */
export interface GiornoLetto {
  data: string;
  tipi: TipoRaccolta[];
}

const dataValida = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const giornoSettimanaValido = (g: unknown): g is number => typeof g === 'number' && Number.isInteger(g) && g >= 0 && g <= 6;
const testoBreve = (v: unknown, max = 60): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Una regola salvata, solo se ha senso; altrimenti null. */
function regolaDa(v: unknown): Regola | null {
  const r = (v ?? {}) as Record<string, unknown>;
  const id = testoBreve(r.id, 40);
  if (!id || !VALORI.includes(r.tipo as never)) return null;
  const giorni = Array.isArray(r.giorni) ? [...new Set(r.giorni.filter(giornoSettimanaValido))] : [];
  if (!giorni.length) return null;
  if (!FREQUENZE.includes(r.frequenza as never)) return null;
  const regola: Regola = { id, tipo: r.tipo as TipoRaccolta, giorni: giorni.sort((a, b) => a - b), frequenza: r.frequenza as Frequenza };
  if (regola.frequenza === 'ogni_n_settimane') {
    const ogni = typeof r.ogni === 'number' && Number.isInteger(r.ogni) && r.ogni >= 2 && r.ogni <= 8 ? r.ogni : null;
    if (!ogni || !dataValida(r.ancora)) return null;
    regola.ogni = ogni;
    regola.ancora = r.ancora;
  }
  if (regola.frequenza === 'mensile') {
    const occorrenza = typeof r.occorrenza === 'number' && Number.isInteger(r.occorrenza) && r.occorrenza !== 0 && r.occorrenza >= -1 && r.occorrenza <= 5 ? r.occorrenza : null;
    if (!occorrenza) return null;
    regola.occorrenza = occorrenza;
  }
  const zona = testoBreve(r.zona, 40);
  if (zona) regola.zona = zona;
  if (dataValida(r.dal)) regola.dal = r.dal;
  if (dataValida(r.al)) regola.al = r.al;
  return regola;
}

/** Un'eccezione salvata, solo se ha senso; altrimenti null. */
function eccezioneDa(v: unknown): Eccezione | null {
  const e = (v ?? {}) as Record<string, unknown>;
  const id = testoBreve(e.id, 40);
  if (!id || !dataValida(e.data) || !AZIONI_ECCEZIONE.includes(e.azione as never)) return null;
  if (e.azione === 'sposta' && !dataValida(e.nuovaData)) return null;
  const eccezione: Eccezione = { id, data: e.data, azione: e.azione as AzioneEccezione };
  if (eccezione.azione === 'sposta') eccezione.nuovaData = e.nuovaData as string;
  if (Array.isArray(e.tipi)) {
    const tipi = [...new Set(e.tipi.filter((t): t is TipoRaccolta => VALORI.includes(t as never)))];
    if (tipi.length) eccezione.tipi = tipi;
  }
  if (eccezione.azione === 'aggiungi' && !eccezione.tipi) return null;
  return eccezione;
}

const zonaDa = (v: unknown): Zona | null => {
  const z = (v ?? {}) as Record<string, unknown>;
  const id = testoBreve(z.id, 40);
  const nome = testoBreve(z.nome, 60);
  return id && nome ? { id, nome } : null;
};

/** Il calendario salvato nelle impostazioni della famiglia: solo regole, eccezioni e zone che hanno senso. */
export function raccoltaDa(impostazioni: unknown): CalendarioRaccolta {
  const r = ((impostazioni ?? {}) as Record<string, unknown>).raccolta as Record<string, unknown> | undefined;
  if (!r || typeof r !== 'object') return CALENDARIO_VUOTO;
  const regole = Array.isArray(r.regole) ? r.regole.map(regolaDa).filter((x): x is Regola => !!x) : [];
  const eccezioni = Array.isArray(r.eccezioni) ? r.eccezioni.map(eccezioneDa).filter((x): x is Eccezione => !!x) : [];
  const zone = Array.isArray(r.zone) ? r.zone.map(zonaDa).filter((x): x is Zona => !!x) : [];
  const zonaScelta = zone.some((z) => z.id === r.zonaScelta) ? (r.zonaScelta as string) : undefined;
  if (!regole.length && !eccezioni.length && !zone.length) return CALENDARIO_VUOTO;
  return { regole, eccezioni, zone, zonaScelta };
}

/**
 * Il risultato della lettura di un calendario con Gemini (src/piattaforma/fotoFrigo.ts): le regole lette, pulite
 * e con un id; le eccezioni non arrivano da Gemini ma si calcolano qui, confrontando i giorni trascritti con le
 * regole appena pulite (vedi `eccezioniDaGiorni`).
 */
export function raccoltaDaLettura(letta: { regole: Omit<Regola, 'id'>[]; giorni: GiornoLetto[] }): { regole: Regola[]; eccezioni: Eccezione[] } {
  const conId = <T extends object>(x: T) => ({ ...x, id: crypto.randomUUID() });
  const regole = letta.regole.map(conId).map(regolaDa).filter((x): x is Regola => !!x);
  const eccezioni = eccezioniDaGiorni(regole, letta.giorni).map(conId).map(eccezioneDa).filter((x): x is Eccezione => !!x);
  return { regole, eccezioni };
}

/** Quale occorrenza del mese è una data, per il giorno della settimana che è (1 = la prima, -1 = se è anche l'ultima). */
function occorrenzaNelMese(data: string): { indice: number; ultima: boolean } {
  const giorno = Number(data.slice(8, 10));
  const [anno, mese] = data.slice(0, 7).split('-').map(Number);
  const ultimoGiorno = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  return { indice: Math.ceil(giorno / 7), ultima: giorno + 7 > ultimoGiorno };
}

/** Se una regola passa in quella data esatta (giorno della settimana, ciclo, periodo di validità). */
function regolaAttivaIl(r: Regola, data: string): boolean {
  if (r.dal && data < r.dal) return false;
  if (r.al && data > r.al) return false;
  const giornoSettimana = new Date(`${data}T00:00:00Z`).getUTCDay();
  if (!r.giorni.includes(giornoSettimana)) return false;
  if (r.frequenza === 'ogni_settimana') return true;
  if (r.frequenza === 'ogni_n_settimane') {
    const settimane = giorniTra(lunedi(r.ancora!), lunedi(data)) / 7;
    return ((settimane % r.ogni!) + r.ogni!) % r.ogni! === 0;
  }
  // mensile
  const occ = occorrenzaNelMese(data);
  return r.occorrenza === -1 ? occ.ultima : occ.indice === r.occorrenza;
}

/**
 * Le eccezioni: confrontando ogni giorno trascritto con quanto prevedono le regole per quel giorno della
 * settimana, un tipo previsto che quel giorno non c'è diventa «salta», uno che c'è e la regola non prevede
 * diventa «aggiungi». Una raccolta spostata risulta quindi in due eccezioni (salta sulla data vecchia, aggiungi
 * su quella nuova) invece di una «sposta» sola: il risultato per la famiglia è lo stesso (vedi `risolviGiorno`),
 * cambia solo come viene descritta nell'elenco.
 */
function eccezioniDaGiorni(regole: Regola[], giorni: GiornoLetto[]): Omit<Eccezione, 'id'>[] {
  const eccezioni: Omit<Eccezione, 'id'>[] = [];
  for (const g of giorni) {
    if (!dataValida(g.data)) continue;
    const letti = new Set(g.tipi.filter((t) => VALORI.includes(t)));
    const previsti = new Set(regole.filter((r) => regolaAttivaIl(r, g.data)).map((r) => r.tipo));
    const mancano = [...previsti].filter((t) => !letti.has(t));
    const extra = [...letti].filter((t) => !previsti.has(t));
    if (mancano.length) eccezioni.push({ data: g.data, azione: 'salta', tipi: mancano });
    if (extra.length) eccezioni.push({ data: g.data, azione: 'aggiungi', tipi: extra });
  }
  return eccezioni;
}

/**
 * Una regola per un tipo e un giorno della settimana, dedotta dalle date in cui quella coppia (tipo, giorno
 * della settimana) compare: se la maggioranza degli intervalli fra una data e la successiva è di una settimana,
 * «ogni_settimana»; se è sempre la stessa occorrenza del giorno nel mese (o sempre l'ultima), «mensile»; se è
 * sempre lo stesso numero di settimane (2-8), «ogni_n_settimane». Nessuno schema chiaro nella maggioranza dei
 * casi → null: meglio lasciare le singole date come eccezioni (vedi `eccezioniDaGiorni`) che indovinare una
 * regola a caso.
 */
function regolaDaDate(tipo: TipoRaccolta, giornoSettimana: number, date: string[]): Omit<Regola, 'id'> | null {
  if (date.length < 2) return null; // una sola data non basta per fidarsi di una regola: resta un'eccezione isolata.
  // «Mensile» ha senso solo se capita circa una volta al mese: altrimenti un ogni_n_settimane (es. ogni 2) può
  // sembrare «sempre la stessa occorrenza» solo per coincidenza (metà delle volte la prima, metà la terza).
  const mesiDistinti = new Set(date.map((d) => d.slice(0, 7))).size;
  if (mesiDistinti / date.length >= 0.8) {
    const occorrenze = date.map(occorrenzaNelMese);
    const quanteUltima = occorrenze.filter((o) => o.ultima).length;
    if (quanteUltima / date.length >= 0.5) return { tipo, giorni: [giornoSettimana], frequenza: 'mensile', occorrenza: -1 };
    const perIndice = new Map<number, number>();
    for (const o of occorrenze) perIndice.set(o.indice, (perIndice.get(o.indice) ?? 0) + 1);
    const [indiceDominante, quanteIndice] = [...perIndice.entries()].sort((a, b) => b[1] - a[1])[0];
    if (quanteIndice / date.length >= 0.5) return { tipo, giorni: [giornoSettimana], frequenza: 'mensile', occorrenza: indiceDominante };
  }

  // Settimanale o a settimane alterne, invece, con solo due date non si distingue da «due aggiunte di fila per
  // caso» (es. una raccolta in più prima di Natale e una prima di Capodanno): serve una terza data di conferma.
  if (date.length < 3) return null;
  const gapSettimane = date.slice(1).map((d, i) => Math.round(giorniTra(date[i], d) / 7));
  const perGap = new Map<number, number>();
  for (const g of gapSettimane) perGap.set(g, (perGap.get(g) ?? 0) + 1);
  const [gapDominante, quanteGap] = [...perGap.entries()].sort((a, b) => b[1] - a[1])[0];
  if (quanteGap / gapSettimane.length < 0.5) return null;
  if (gapDominante === 1) return { tipo, giorni: [giornoSettimana], frequenza: 'ogni_settimana' };
  if (gapDominante < 2 || gapDominante > 8) return null;
  // L'àncora dev'essere una data davvero sul ciclo dominante: la prima che ha un vicino (prima o dopo) alla distanza giusta.
  const ancora = date.find((_, i) => gapSettimane[i - 1] === gapDominante || gapSettimane[i] === gapDominante);
  return ancora ? { tipo, giorni: [giornoSettimana], frequenza: 'ogni_n_settimane', ogni: gapDominante, ancora } : null;
}

/** Regole settimanali dello stesso tipo, trovate per giorni della settimana diversi, si uniscono in una sola («ogni lunedì e giovedì»). */
function uniscRegoleSettimanali(regole: Omit<Regola, 'id'>[]): Omit<Regola, 'id'>[] {
  const settimanali = new Map<TipoRaccolta, number[]>();
  const altre: Omit<Regola, 'id'>[] = [];
  for (const r of regole) {
    if (r.frequenza !== 'ogni_settimana') {
      altre.push(r);
      continue;
    }
    settimanali.set(r.tipo, [...(settimanali.get(r.tipo) ?? []), ...r.giorni]);
  }
  const unite: Omit<Regola, 'id'>[] = [...settimanali.entries()].map(([tipo, giorni]) => ({
    tipo,
    giorni: [...new Set(giorni)].sort((a, b) => a - b),
    frequenza: 'ogni_settimana' as const,
  }));
  return [...unite, ...altre];
}

/**
 * Le regole, dedotte guardando quali date dei giorni trascritti si ripetono con lo stesso giorno della
 * settimana — non chieste a chi ha letto i giorni (Gemini o, per i PDF a colori veri, il codice stesso): è un
 * confronto fra tante date, lo stesso lavoro meccanico delle eccezioni, e lo fa il codice per lo stesso motivo.
 */
export function derivaRegole(giorni: GiornoLetto[]): Omit<Regola, 'id'>[] {
  const perGruppo = new Map<string, string[]>();
  for (const g of giorni) {
    if (!dataValida(g.data)) continue;
    const giornoSettimana = new Date(`${g.data}T00:00:00Z`).getUTCDay();
    for (const tipo of g.tipi) {
      if (!VALORI.includes(tipo)) continue;
      const chiave = `${tipo}|${giornoSettimana}`;
      perGruppo.set(chiave, [...(perGruppo.get(chiave) ?? []), g.data]);
    }
  }
  const regole: Omit<Regola, 'id'>[] = [];
  for (const [chiave, dateConDoppioni] of perGruppo) {
    const [tipo, giornoSettimana] = chiave.split('|');
    const date = [...new Set(dateConDoppioni)].sort();
    const regola = regolaDaDate(tipo as TipoRaccolta, Number(giornoSettimana), date);
    if (regola) regole.push(regola);
  }
  return uniscRegoleSettimanali(regole);
}

/**
 * Il calendario dedotto da una trascrizione giorno per giorno attendibile (per esempio i colori veri letti da un
 * PDF, non la vista di Gemini): sia le regole sia le eccezioni le calcola il codice, confrontando le date fra
 * loro — niente di tutto questo è chiesto a chi ha fornito `giorni`.
 */
export function raccoltaDaGiorniLetti(giorni: GiornoLetto[]): { regole: Regola[]; eccezioni: Eccezione[] } {
  const conId = <T extends object>(x: T) => ({ ...x, id: crypto.randomUUID() });
  const regole = derivaRegole(giorni).map(conId).map(regolaDa).filter((x): x is Regola => !!x);
  const eccezioni = eccezioniDaGiorni(regole, giorni).map(conId).map(eccezioneDa).filter((x): x is Eccezione => !!x);
  return { regole, eccezioni };
}

/** I tipi che passano in un giorno, per una zona (se il comune ne ha più di una): regole più le eccezioni di quella data. */
export function risolviGiorno(cal: CalendarioRaccolta, data: string, zona?: string): TipoRaccolta[] {
  const risultato = new Set<TipoRaccolta>();
  for (const r of cal.regole) {
    if (r.zona && r.zona !== zona) continue;
    if (regolaAttivaIl(r, data)) risultato.add(r.tipo);
  }
  for (const e of cal.eccezioni) {
    if (e.data === data) {
      if (e.azione === 'salta' || e.azione === 'sposta') {
        if (e.tipi?.length) e.tipi.forEach((t) => risultato.delete(t));
        else risultato.clear();
      } else if (e.azione === 'aggiungi') {
        e.tipi!.forEach((t) => risultato.add(t));
      }
    } else if (e.azione === 'sposta' && e.nuovaData === data) {
      e.tipi?.forEach((t) => risultato.add(t));
    }
  }
  return VALORI.filter((t) => risultato.has(t));
}

export interface PromemoriaRaccolta {
  tipo: TipoRaccolta;
  /** Se passano oggi (da portare fuori la mattina) o domani (da preparare stasera). */
  quando: 'oggi' | 'domani';
}

/** Cosa portare fuori oggi, e cosa preparare stasera per domani: prima oggi, nell'ordine dei tipi. */
export function promemoriaRaccolta(cal: CalendarioRaccolta, data: string, zona?: string): PromemoriaRaccolta[] {
  const diOggi = risolviGiorno(cal, data, zona);
  const diDomani = risolviGiorno(cal, piuGiorni(data, 1), zona);
  return [
    ...diOggi.map((tipo): PromemoriaRaccolta => ({ tipo, quando: 'oggi' })),
    ...diDomani.filter((t) => !diOggi.includes(t)).map((tipo): PromemoriaRaccolta => ({ tipo, quando: 'domani' })),
  ];
}
