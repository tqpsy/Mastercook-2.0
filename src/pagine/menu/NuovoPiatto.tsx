/** Menu: aggiungere un piatto (cerca con i filtri, idee, avanzi in casa, chi mangia). */
import { useMemo, useState } from 'react';
import { useFamiglia, useVista } from '../../dati/contesto';
import { NOME_ESITO } from '../../dominio/compatibilita';
import { CATEGORIE_COMPONENTE } from '../../dominio/basi';
import { dataLunga, gustiPerPiatto, ID_OSPITI, ospitiDel, type Persona, valutaPortata } from '../../dominio/menu';
import { CATEGORIE, type Categoria } from '../../catalogo/tipi';
import { haPrincipale, PRINCIPALI, type Principale, usaIngrediente } from '../../dominio/principale';
import { BottoniModo, CercaRicetta, MODI, SEGNI, type Segno } from '../../ui/FiltriRicetta';
import { RICETTE_PER_PASTO } from '../../dominio/proposte';
import { filtra, iconaRicetta, type Indice, type Ricetta } from '../../dominio/ricette';
import { IdeePerPasto, nomiInsieme } from '../Proposte';
import { useConferme } from '../ConfermaPasto';
import { Icona, IconaLuogo } from '../../ui/Icona';
import { avanziInCasa } from '../../dominio/avanzi';
import { Foglio } from '../../ui/Foglio';
import { formattaGiorno } from '../../dominio/unita';
import { ICONA_ESITO, MarchiSegni, type PiattoAperto, RicettaDelPiatto, TEMPI, useIcone, useInCasa, useSegni } from '../Ricette';
import { IconaCibo } from '../../ui/IconaCibo';
import { type Rimedio, rimedio, type Senza } from '../../dominio/senza';
import { AvvisoNonSiToglie, EtichettaRimedio, FoglioSenza } from '../Senza';
import { datiAlPasto, type DatiMenu, nomeCategoria } from '../../dati/menu';
import { BottoneOspiti, SpunteChiMangia } from './ChiMangia';
import { useLotti } from '../../dati/lotti';
import { ingredientiDaUsarePresto, oggi } from '../../dominio/scadenze';
import { type ModoSuggerimento, suggerisci, ultimeVolte } from '../../dominio/suggerimenti';
import { useLargo } from './gesti';
import { Pizzeria } from './Pizzeria';

type Scelta = { ricetta_id: string; testo: null } | { ricetta_id: null; testo: string };

/** Filtri della scelta del piatto, gli stessi per l'idea e per la ricerca. */
interface FiltroPiatto {
  categoria: Categoria | null;
  principale: Principale | null;
  /** Un ingrediente preciso (id), cercato per nome. */
  ingrediente: string | null;
  /** Solo le ⭐ preferite o le 💫 da ospiti. */
  segno: Segno | null;
  /** Solo le ricette che usano un ingrediente in scadenza. */
  scadenza: boolean;
  /** Solo ricette di questa cucina (italiana, cinese…). */
  cucina: string | null;
  /** Solo le ricette della famiglia (non quelle di sistema di Mastercook). */
  origine: 'tutte' | 'famiglia';
  /** Al massimo questi minuti in tutto. */
  minuti: number | null;
  /** Anche le ricette archiviate. */
  archiviate: boolean;
  /** Come suggerire: «casa» solo ciò che manca poco, «ricettario» tutto il ricettario ordinato. */
  modo: ModoSuggerimento | null;
}
const SENZA_FILTRI: FiltroPiatto = { categoria: null, principale: null, ingrediente: null, segno: null, scadenza: false, cucina: null, origine: 'tutte', minuti: null, archiviate: false, modo: null };
/** Quanti filtri del foglio «Filtri» sono attivi (l'ingrediente cercato non conta: ha già la sua pillola «Con…»). */
const filtriAttivi = (f: FiltroPiatto) =>
  [f.categoria, f.principale, f.segno, f.cucina, f.minuti, f.origine !== 'tutte' ? f.origine : null, f.modo].filter(Boolean).length + (f.scadenza ? 1 : 0) + (f.archiviate ? 1 : 0);
const PER_PAGINA = 12;

/** Cerca una ricetta per nome oppure scrivi il piatto a mano (per cambiare un piatto già nel menu). */
export function CercaPiatto({ indice, dati, scegli, etichetta, persone }: { indice: Indice; dati: DatiMenu; scegli: (s: Scelta) => void; etichetta: string; persone?: Persona[] }) {
  const [testo, setTesto] = useState('');
  return (
    <div className="campo cerca-piatto">
      <label>
        <span>{etichetta}</span>
        <input type="search" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Carbonara, minestrone, pizza…" autoFocus />
      </label>
      <RisultatiPiatto indice={indice} dati={dati} scegli={scegli} persone={persone} testo={testo} />
    </div>
  );
}

/** Le ricette trovate per nome e filtri, con l'esito per chi mangia. Con un filtro attivo l'elenco c'è anche senza scrivere. */
function RisultatiPiatto({
  indice,
  dati,
  scegli,
  persone,
  testo,
  filtro = SENZA_FILTRI,
  icone,
  vuoto,
  rimedi,
  urgenti,
  inCasa,
  compatto,
  apriRicetta,
}: {
  indice: Indice;
  dati: DatiMenu;
  scegli: (s: Scelta) => void;
  persone?: Persona[];
  testo: string;
  filtro?: FiltroPiatto;
  icone?: Map<string, string>;
  /** Cosa dire quando non c'è ancora niente da cercare. */
  vuoto?: string;
  /**
   * Aggiungendo un piatto: una ricetta ⛔ che va bene togliendo un ingrediente apre «per chi toglierlo»;
   * se togliere non basta, lo dice e propone di far mangiare altro a chi non può.
   */
  rimedi?: { senza: (r: Ricetta, x: Rimedio) => void; mangiaAltro: (ricetta_id: string, chi: string[]) => void };
  /** Ingredienti in scadenza (per `filtro.scadenza` e per l'etichetta «usa … che scade presto»). */
  urgenti?: string[];
  /** Ingredienti in casa (per `filtro.modo`: «con ciò che ho»). */
  inCasa?: Set<string>;
  /** Righe più basse, con un tasto «+» a parte per aggiungere (tablet: se ne vedono molte di più). */
  compatto?: boolean;
  /** Solo con `compatto`: l'icona 📖 apre la ricetta da leggere prima di deciderla. */
  apriRicetta?: (r: Ricetta) => void;
}) {
  const [quante, setQuante] = useState(PER_PAGINA);
  const [aperta, setAperta] = useState<string | null>(null);
  const chi = persone ?? dati.persone;
  const segni = useSegni();
  const filtrato = !!(filtro.categoria || filtro.principale || filtro.ingrediente || filtro.segno || filtro.scadenza || filtro.cucina || filtro.minuti || filtro.origine !== 'tutte' || filtro.archiviate || filtro.modo);
  const cerca = !!testo.trim() || filtrato;
  const chiave = `${testo}|${filtro.categoria}|${filtro.principale}|${filtro.ingrediente}|${filtro.segno}|${filtro.scadenza}|${filtro.cucina}|${filtro.minuti}|${filtro.origine}|${filtro.archiviate}|${filtro.modo}`;
  const [ultima, setUltima] = useState(chiave);
  if (ultima !== chiave) {
    setUltima(chiave);
    setQuante(PER_PAGINA);
  }
  const filtrate = useMemo(
    () =>
      cerca
        ? filtra(indice, {
            testo,
            categoria: filtro.categoria,
            cucina: filtro.cucina,
            minuti: filtro.minuti,
            inCasa: null,
            origine: filtro.origine,
            archiviate: filtro.archiviate,
          })
            .filter((r) => !CATEGORIE_COMPONENTE.has(r.categoria) || filtro.categoria === r.categoria)
            .filter((r) => haPrincipale(indice, r, filtro.principale) && usaIngrediente(indice, r, filtro.ingrediente))
            .filter((r) => (filtro.segno === 'preferita' ? segni.preferite.has(r.id) : filtro.segno === 'ospiti' ? segni.perOspiti.has(r.id) : true))
            .filter((r) => !filtro.scadenza || (urgenti ?? []).some((id) => usaIngrediente(indice, r, id)))
        : [],
    [indice, testo, cerca, filtro, segni, urgenti],
  );
  // «Suggerisci»: riordina (e, con «casa», restringe) l'elenco già filtrato, come nella scheda Ricette.
  const suggerite = useMemo(() => {
    if (!filtro.modo) return null;
    return suggerisci(indice, filtrate, {
      modo: filtro.modo,
      inCasa: inCasa ?? new Set(),
      urgenti: urgenti ?? [],
      segni,
      persone: chi,
      gusti: dati.gusti,
      ultimaVolta: ultimeVolte(dati.portate, oggi()),
      oggi: oggi(),
    });
  }, [indice, filtro.modo, filtrate, inCasa, urgenti, segni, chi, dati]);
  const tutte = suggerite ? suggerite.map((x) => x.ricetta) : filtrate;
  const perche = useMemo(() => new Map((suggerite ?? []).map((x) => [x.ricetta.id, x.motivi.join(' · ')])), [suggerite]);
  if (!cerca) return vuoto ? <p className="tenue piccolo risultati-piatto">{vuoto}</p> : null;
  const trovate = tutte.slice(0, quante);
  return (
    <div className="risultati-piatto">
      {filtrato && <p className="tenue piccolo conteggio">{tutte.length === 1 ? '1 ricetta' : `${tutte.length} ricette`} con questi filtri</p>}
      <ul className="elenco risultati compatti" aria-label="Risultati">
        {trovate.map((r) => {
          const v = dati.vincoli.length ? valutaPortata(indice, r, chi, dati.vincoli, [], dati.verifiche) : null;
          const no = gustiPerPiatto(indice, r, chi, dati.gusti).filter((g) => g.valore === 'non_piace');
          const scade = filtro.scadenza ? (urgenti ?? []).filter((id) => usaIngrediente(indice, r, id)).map((id) => indice.nome(id)) : [];
          const x = rimedi && v?.esito === 'non_adatta' ? rimedio(indice, r, chi, dati.vincoli, dati.verifiche) : null;
          const tocca = () => {
            if (x?.possibile) rimedi!.senza(r, x);
            // Sul tablet il tocco è un «+» dedicato (si aggiunge subito, non si richiude mai da solo): se
            // richiudesse da un secondo tocco sembrerebbe che il bottone non faccia niente. Sul telefono invece
            // tutta la riga fa da intestazione dell'avviso, e lì un secondo tocco lo richiude come si aspetta.
            else if (x) setAperta(!compatto && aperta === r.id ? null : r.id);
            else scegli({ ricetta_id: r.id, testo: null });
          };
          const info = [v && NOME_ESITO[v.esito], no.length > 0 && `non piace a ${no.map((g) => g.nome).join(', ')}`, scade.length > 0 && `usa ${nomiInsieme(scade)} che scade presto`]
            .filter(Boolean)
            .join(' · ');
          const perRicetta = perche.get(r.id);
          const contenuto = (
            <span className="cresce">
              {r.titolo}
              <MarchiSegni id={r.id} segni={segni} />
              {info && (
                <span className="tenue" style={{ display: 'block' }}>
                  {info}
                </span>
              )}
              {perRicetta && (
                <span className="perche" style={{ display: 'block' }}>
                  ✨ {perRicetta}
                </span>
              )}
              {x?.possibile && <EtichettaRimedio indice={indice} rimedio={x} />}
            </span>
          );
          return (
            <li key={r.id}>
              {compatto ? (
                <div className="riga-ricetta">
                  <span className="icona-voce" aria-hidden>
                    <IconaCibo valore={iconaRicetta(indice, r, icone?.get(r.id))} />
                  </span>
                  {contenuto}
                  {v && <span aria-hidden>{ICONA_ESITO[v.esito]}</span>}
                  {apriRicetta && (
                    <button type="button" className="bottone tondo apri-ricettario" aria-label={`Apri la ricetta: ${r.titolo}`} title="Apri la ricetta" onClick={() => apriRicetta(r)}>
                      📖
                    </button>
                  )}
                  <button
                    type="button"
                    className="bottone tondo aggiungi-piatto"
                    aria-label={`Aggiungi ${r.titolo}`}
                    aria-expanded={x && !x.possibile ? aperta === r.id : undefined}
                    onClick={tocca}
                  >
                    +
                  </button>
                </div>
              ) : (
                <button type="button" className="voce" onClick={tocca} aria-expanded={x && !x.possibile ? aperta === r.id : undefined}>
                  <span className="icona-voce" aria-hidden>
                    <IconaCibo valore={iconaRicetta(indice, r, icone?.get(r.id))} />
                  </span>
                  {contenuto}
                  {v && <span aria-hidden>{ICONA_ESITO[v.esito]}</span>}
                </button>
              )}
              {x && !x.possibile && aperta === r.id && (
                <AvvisoNonSiToglie
                  rimedio={x}
                  famiglia={new Set(dati.persone.filter((m) => m.id !== ID_OSPITI).map((m) => m.id))}
                  mangiaAltro={(loro) => rimedi!.mangiaAltro(r.id, loro)}
                  aggiungiLoStesso={() => scegli({ ricetta_id: r.id, testo: null })}
                />
              )}
            </li>
          );
        })}
        {tutte.length > quante && (
          <li>
            <button type="button" className="voce" onClick={() => setQuante(quante + PER_PAGINA)}>
              Mostra altre ({tutte.length - quante})
            </button>
          </li>
        )}
        {testo.trim() && (
          <li>
            <button type="button" className="voce" onClick={() => scegli({ ricetta_id: null, testo: testo.trim() })}>
              ✏️ Scrivi «{testo.trim()}» senza ricetta
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

/**
 * Il corpo dei filtri: categoria, ingrediente principale, ⭐/💫 e, se c'è qualcosa in scadenza, quel filtro.
 * Lo stesso corpo sta sia nel foglio «Filtri» del telefono sia nella colonna fissa del tablet (`ColonnaFiltri`).
 */
function CorpoFiltri({
  indice,
  pasto,
  filtro,
  cambia,
  numeroUrgenti,
  nomiUrgenti,
  casaVuota,
}: {
  indice: Indice;
  pasto: string;
  filtro: FiltroPiatto;
  cambia: (f: FiltroPiatto) => void;
  numeroUrgenti: number;
  nomiUrgenti: string[];
  casaVuota: boolean;
}) {
  const adatte = RICETTE_PER_PASTO[pasto] ?? [];
  const categorie = [...CATEGORIE.filter((c) => adatte.includes(c.id)), ...CATEGORIE.filter((c) => !adatte.includes(c.id))];
  return (
    <>
      <p className="sopratitolo">Categoria</p>
      <div className="scelte" role="group" aria-label="Categoria">
        {categorie.map((c) => (
          <button key={c.id} type="button" aria-pressed={filtro.categoria === c.id} onClick={() => cambia({ ...filtro, categoria: filtro.categoria === c.id ? null : c.id })}>
            {c.emoji} {c.nome}
          </button>
        ))}
      </div>
      <p className="sopratitolo">Suggerisci</p>
      <div className="scelte">
        <BottoniModo modo={filtro.modo} cambia={(m) => cambia({ ...filtro, modo: m })} casaVuota={casaVuota} />
      </div>
      <p className="sopratitolo">Ingrediente principale</p>
      <div className="scelte" role="group" aria-label="Ingrediente principale">
        {PRINCIPALI.map((p) => (
          <button key={p.id} type="button" aria-pressed={filtro.principale === p.id} onClick={() => cambia({ ...filtro, principale: filtro.principale === p.id ? null : p.id })}>
            {p.emoji} {p.nome}
          </button>
        ))}
      </div>
      <p className="sopratitolo">Cucina</p>
      <div className="scelte" role="group" aria-label="Cucina">
        {indice.catalogo.cucine.map((c) => (
          <button key={c.id} type="button" aria-pressed={filtro.cucina === c.id} onClick={() => cambia({ ...filtro, cucina: filtro.cucina === c.id ? null : c.id })}>
            {c.bandiera} {c.nome}
          </button>
        ))}
      </div>
      <p className="sopratitolo">Altri filtri</p>
      <div className="scelte" role="group" aria-label="Altri filtri">
        <button type="button" aria-pressed={filtro.origine === 'famiglia'} onClick={() => cambia({ ...filtro, origine: filtro.origine === 'famiglia' ? 'tutte' : 'famiglia' })}>
          👪 Della famiglia
        </button>
        {TEMPI.map((t) => (
          <button key={t.valore} type="button" aria-pressed={filtro.minuti === t.valore} onClick={() => cambia({ ...filtro, minuti: filtro.minuti === t.valore ? null : t.valore })}>
            ⏱️ {t.nome}
          </button>
        ))}
        <button type="button" aria-pressed={filtro.archiviate} onClick={() => cambia({ ...filtro, archiviate: !filtro.archiviate })}>
          🗄️ Anche archiviate
        </button>
        {numeroUrgenti > 0 && (
          <button
            type="button"
            className="scadenza"
            aria-pressed={filtro.scadenza}
            title={`Scadono presto: ${nomiInsieme(nomiUrgenti)}`}
            onClick={() => cambia({ ...filtro, scadenza: !filtro.scadenza })}
          >
            ⏰ In scadenza ({numeroUrgenti})
          </button>
        )}
      </div>
      <p className="sopratitolo">Ricette segnate</p>
      <div className="scelte" role="group" aria-label="Ricette segnate">
        {SEGNI.map((s) => (
          <button key={s.id} type="button" aria-pressed={filtro.segno === s.id} onClick={() => cambia({ ...filtro, segno: filtro.segno === s.id ? null : s.id })}>
            {s.emoji} {s.filtro}
          </button>
        ))}
      </div>
      {filtriAttivi(filtro) > 0 && (
        <button type="button" className="bottone piccolo" onClick={() => cambia(SENZA_FILTRI)}>
          Azzera i filtri
        </button>
      )}
    </>
  );
}

/**
 * Il foglio «Filtri» del telefono: un foglio sopra il foglio (si può: vedi `ui/Foglio.tsx`), si applica
 * subito, si chiude con ✕ come ogni foglio. Sul tablet gli stessi filtri stanno a vista in `ColonnaFiltri`.
 */
function FoglioFiltri({
  indice,
  pasto,
  filtro,
  cambia,
  numeroUrgenti,
  nomiUrgenti,
  casaVuota,
  chiudi,
}: {
  indice: Indice;
  pasto: string;
  filtro: FiltroPiatto;
  cambia: (f: FiltroPiatto) => void;
  numeroUrgenti: number;
  nomiUrgenti: string[];
  casaVuota: boolean;
  chiudi: () => void;
}) {
  return (
    <Foglio titolo="Filtri" chiudi={chiudi}>
      <CorpoFiltri indice={indice} pasto={pasto} filtro={filtro} cambia={cambia} numeroUrgenti={numeroUrgenti} nomiUrgenti={nomiUrgenti} casaVuota={casaVuota} />
    </Foglio>
  );
}

/**
 * La colonna dei filtri del tablet: sempre a vista (niente foglio da aprire), più in fondo il pulsante che
 * apre l'idea di Antonino in un foglio a parte.
 */
function ColonnaFiltri({
  indice,
  pasto,
  filtro,
  cambia,
  numeroUrgenti,
  nomiUrgenti,
  casaVuota,
  mostraAntonino,
  apriAntonino,
}: {
  indice: Indice;
  pasto: string;
  filtro: FiltroPiatto;
  cambia: (f: FiltroPiatto) => void;
  numeroUrgenti: number;
  nomiUrgenti: string[];
  casaVuota: boolean;
  mostraAntonino: boolean;
  apriAntonino: () => void;
}) {
  return (
    <div className="colonna-filtri">
      <CorpoFiltri indice={indice} pasto={pasto} filtro={filtro} cambia={cambia} numeroUrgenti={numeroUrgenti} nomiUrgenti={nomiUrgenti} casaVuota={casaVuota} />
      {mostraAntonino && (
        <button type="button" className="bottone-antonino" onClick={apriAntonino}>
          ✨ Idea di Antonino →
        </button>
      )}
    </div>
  );
}

/** Un ingrediente che sta per scadere: un avviso in cima, con un tocco si vedono solo le ricette che lo usano. */
function AvvisoScadenze({ nomi, attivo, attiva, chiudi }: { nomi: string[]; attivo: boolean; attiva: () => void; chiudi: () => void }) {
  return (
    <div className="avviso scadenze">
      <div className="riga" style={{ alignItems: 'center', gap: 8 }}>
        <span className="cresce">⏰ Scadono presto: {nomiInsieme(nomi)}</span>
        <button type="button" className="chiudi-avviso" onClick={chiudi} aria-label="Chiudi l’avviso">
          ✕
        </button>
      </div>
      <button type="button" className="bottone piccolo" aria-pressed={attivo} onClick={attiva}>
        {attivo ? '✓ Mostro solo questi' : 'Mostra i piatti che li usano →'}
      </button>
    </div>
  );
}

/** I filtri scelti nel foglio «Filtri», come pillole toglibili: si vede subito cosa è attivo senza riaprirlo. */
function ChipFiltriAttivi({ indice, filtro, cambia }: { indice: Indice; filtro: FiltroPiatto; cambia: (f: FiltroPiatto) => void }) {
  const voci: { chiave: string; etichetta: string; togli: () => void }[] = [];
  const categoria = filtro.categoria && CATEGORIE.find((c) => c.id === filtro.categoria);
  if (categoria) voci.push({ chiave: 'categoria', etichetta: `${categoria.emoji} ${categoria.nome}`, togli: () => cambia({ ...filtro, categoria: null }) });
  const modo = filtro.modo && MODI.find((m) => m.id === filtro.modo);
  if (modo) voci.push({ chiave: 'modo', etichetta: `${modo.emoji} ${modo.nome}`, togli: () => cambia({ ...filtro, modo: null }) });
  const principale = filtro.principale && PRINCIPALI.find((p) => p.id === filtro.principale);
  if (principale) voci.push({ chiave: 'principale', etichetta: `${principale.emoji} ${principale.nome}`, togli: () => cambia({ ...filtro, principale: null }) });
  const cucina = filtro.cucina && indice.catalogo.cucine.find((c) => c.id === filtro.cucina);
  if (cucina) voci.push({ chiave: 'cucina', etichetta: `${cucina.bandiera} ${cucina.nome}`, togli: () => cambia({ ...filtro, cucina: null }) });
  const segno = filtro.segno && SEGNI.find((s) => s.id === filtro.segno);
  if (segno) voci.push({ chiave: 'segno', etichetta: `${segno.emoji} ${segno.filtro}`, togli: () => cambia({ ...filtro, segno: null }) });
  if (filtro.origine === 'famiglia') voci.push({ chiave: 'origine', etichetta: '👪 Della famiglia', togli: () => cambia({ ...filtro, origine: 'tutte' }) });
  const tempo = filtro.minuti && TEMPI.find((t) => t.valore === filtro.minuti);
  if (tempo) voci.push({ chiave: 'minuti', etichetta: `⏱️ ${tempo.nome}`, togli: () => cambia({ ...filtro, minuti: null }) });
  if (filtro.archiviate) voci.push({ chiave: 'archiviate', etichetta: '🗄️ Anche archiviate', togli: () => cambia({ ...filtro, archiviate: false }) });
  if (filtro.scadenza) voci.push({ chiave: 'scadenza', etichetta: '⏰ In scadenza', togli: () => cambia({ ...filtro, scadenza: false }) });
  if (!voci.length) return null;
  return (
    <div className="riga" role="group" aria-label="Filtri attivi" style={{ gap: 6, flexWrap: 'wrap' }}>
      {voci.map((v) => (
        <button key={v.chiave} type="button" className="chip-scelto" onClick={v.togli} aria-label={`Togli il filtro ${v.etichetta}`}>
          {v.etichetta} ✕
        </button>
      ))}
    </div>
  );
}

/**
 * Gli avanzi che sono in casa (in frigo, in freezer o in dispensa), da mettere nel pasto: quelli segnati con
 * «✓ Mangiato» e i piatti cucinati in anticipo, di un giorno prima o di un pasto prima nello stesso giorno.
 * Toccandone uno il pasto prende l'avanzo, non una ricetta da cucinare. Un avanzo senza il piatto d'origine
 * nel menu (piatto scritto a mano, tolto dal menu, portato dalla vecchia app) entra come piatto col suo nome.
 * Senza avanzi resta una riga che dice dove compariranno.
 */
function AvanziInCasa({
  indice,
  dati,
  data,
  categoria,
  icone,
  scegli,
  scegliTesto,
}: {
  indice: Indice;
  dati: DatiMenu;
  data: string;
  categoria: string;
  icone: Map<string, string>;
  scegli: (avanzo_di: string) => void;
  scegliTesto: (testo: string) => void;
}) {
  const vista = useVista();
  const { conferme } = useConferme(vista);
  const lotti = vista.righe.lotto;
  const avanzi = useMemo(() => avanziInCasa(indice, dati, conferme, lotti ?? [], data, categoria), [lotti, conferme, dati, indice, data, categoria]);
  if (!avanzi.length)
    return (
      <p className="avanzi-vuoto tenue piccolo">
        <IconaLuogo luogo="frigo" /> Nessun avanzo in casa. Quando segni «✓ Mangiato» e metti via le porzioni avanzate, le trovi qui.
      </p>
    );
  return (
    <div className="avanzi-in-casa" role="group" aria-label="Avanzi in casa">
      <span className="titoletto-avanzi">
        <IconaLuogo luogo="frigo" /> Avanzi in casa: toccane uno per mangiarlo qui
      </span>
      <div className="avanzi-scelte">
        {avanzi.map((a) => (
          <button
            key={a.chiave}
            type="button"
            className="voce-avanzo"
            aria-label={`Mangia l’avanzo: ${a.titolo}`}
            onClick={() => (a.origine ? scegli(a.origine.id) : scegliTesto(a.titolo))}
          >
            <span className="tondo-piatto" aria-hidden>
              {a.ricetta ? <IconaCibo valore={iconaRicetta(indice, a.ricetta, icone.get(a.ricetta.id))} /> : <IconaLuogo luogo={a.luogo} grandezza={20} />}
            </span>
            <span className="cresce">
              <strong>{a.titolo}</strong>
              <span className="tenue piccolo">
                <IconaLuogo luogo={a.luogo} /> {a.porzioni.toLocaleString('it-IT')} {a.porzioni === 1 ? 'porzione' : 'porzioni'} in {a.luogo}
                {a.entro ? ` · entro ${formattaGiorno(a.entro)}` : ''}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function NuovoPiatto({
  indice,
  dati: tutti,
  data,
  categoria,
  per,
  chiudi,
  apriOspiti,
}: {
  indice: Indice;
  dati: DatiMenu;
  data: string;
  categoria: string;
  /** Per chi è il piatto (id dei membri); di base per tutti. */
  per?: string[];
  chiudi: () => void;
  apriOspiti: () => void;
}) {
  const { esegui } = useFamiglia();
  const dati = datiAlPasto(tutti, data, categoria);
  const quanti = dati.portate.filter((p) => p.data === data && p.categoria === categoria).length;
  const largo = useLargo();
  // Di base tutti (o `per`): derivato a ogni render, non `useState`, perché in una famiglia appena creata
  // `tutti.persone` può arrivare dopo il primo render. Una volta che chi mangia viene toccato a mano, resta quella scelta.
  const [chiManuale, setChiManuale] = useState<Set<string> | null>(null);
  const chi = chiManuale ?? new Set(per ?? tutti.persone.map((x) => x.id));
  const setChi = setChiManuale;
  const [filtro, setFiltro] = useState<FiltroPiatto>(SENZA_FILTRI);
  const [testo, setTesto] = useState('');
  const [filtriAperti, setFiltriAperti] = useState(false);
  const [avvisoChiuso, setAvvisoChiuso] = useState(false);
  // Sul tablet: Cerca o Avanzi in casa stanno in due schede, invece di un avviso sempre aperto in cima.
  const [scheda, setScheda] = useState<'cerca' | 'avanzi'>('cerca');
  const [antoninoAperto, setAntoninoAperto] = useState(false);
  const [pizzeriaAperta, setPizzeriaAperta] = useState(false);
  const [ricettaInAnteprima, setRicettaInAnteprima] = useState<Ricetta | null>(null);
  const icone = useIcone();
  const inCasa = useInCasa();
  // Cosa sta per scadere (ing:avanzo escluso: è un segnaposto, non un ingrediente vero), per l'avviso e il filtro ⏰.
  const lotti = useLotti();
  const giorno = oggi();
  const inScadenza = useMemo(() => ingredientiDaUsarePresto(lotti, giorno).filter((l) => l.ingrediente_id !== 'ing:avanzo'), [lotti, giorno]);
  const idUrgenti = useMemo(() => inScadenza.map((l) => l.ingrediente_id), [inScadenza]);
  const nomiUrgenti = useMemo(() => inScadenza.map((l) => indice.nome(l.ingrediente_id)), [inScadenza, indice]);
  // Le proposte e gli avvisi guardano solo chi lo mangia (e gli ospiti del pasto, se ci sono).
  const perLoro = {
    ...dati,
    persone: dati.persone.filter((x) => chi.has(x.id) || !tutti.persone.some((m) => m.id === x.id)),
  };
  // Solo per il numero nella scheda «Avanzi in casa» del tablet: il conteggio vero sta in `AvanziInCasa`.
  const vistaAvanzi = useVista();
  const { conferme: confermeAvanzi } = useConferme(vistaAvanzi);
  const lottiAvanzi = vistaAvanzi.righe.lotto;
  const numeroAvanzi = useMemo(
    () => avanziInCasa(indice, tutti, confermeAvanzi, lottiAvanzi ?? [], data, categoria).length,
    [indice, tutti, confermeAvanzi, lottiAvanzi, data, categoria],
  );

  /** Una ricetta ⛔ che va bene togliendo un ingrediente: si sceglie per chi toglierlo prima di aggiungerla. */
  const [daTogliere, setDaTogliere] = useState<{ ricetta: Ricetta; rimedio: Rimedio; origine: 'manuale' | 'automatica' } | null>(null);
  const famiglia = new Set(tutti.persone.map((x) => x.id));
  // Se mettere in coda il comando fallisce (per esempio l'archivio del dispositivo non scrive), prima il foglio
  // restava così com'era senza dire niente: sembrava che «+» non facesse nulla. Ora si vede l'errore e si può riprovare.
  const [errore, setErrore] = useState<string | null>(null);

  /** Il piatto nuovo e, per chi non è spuntato (o `fuori`), «non mangia questo piatto». */
  async function aggiungi(campi: Record<string, unknown>, fuori: string[] = []) {
    setErrore(null);
    try {
      const id = crypto.randomUUID();
      await esegui('aggiungi_portata', { id, data, categoria, ...campi, ordine: quanti });
      for (const x of tutti.persone)
        if (!chi.has(x.id) || fuori.includes(x.id)) await esegui('imposta_eccezione', { id: crypto.randomUUID(), portata_id: id, membro_id: x.id, tipo: 'non_mangia' });
      chiudi();
    } catch {
      setErrore('Non sono riuscito ad aggiungere il piatto. Riprova.');
    }
  }

  /** Un avanzo in casa nel pasto: si mangia quello, non si cucina e non va nella spesa. */
  async function aggiungiAvanzo(avanzo_di: string) {
    setErrore(null);
    try {
      const id = crypto.randomUUID();
      await esegui('aggiungi_avanzo', { id, avanzo_di, data, categoria, ordine: quanti });
      for (const x of tutti.persone) if (!chi.has(x.id)) await esegui('imposta_eccezione', { id: crypto.randomUUID(), portata_id: id, membro_id: x.id, tipo: 'non_mangia' });
      chiudi();
    } catch {
      setErrore('Non sono riuscito ad aggiungere il piatto. Riprova.');
    }
  }

  if (daTogliere)
    return (
      <FoglioSenza
        indice={indice}
        ricetta={daTogliere.ricetta}
        rimedio={daTogliere.rimedio}
        persone={perLoro.persone}
        famiglia={famiglia}
        porzioni={perLoro.persone.reduce((t, x) => t + x.porzione, 0)}
        bottone={`Aggiungi a ${nomeCategoria(dati, categoria).toLowerCase()}`}
        conferma={(senza: Senza[]) => aggiungi({ ricetta_id: daTogliere.ricetta.id, origine: daTogliere.origine, senza })}
        chiudi={() => setDaTogliere(null)}
      />
    );

  /** Per l'anteprima 📖 e per il foglio di Antonino: le stesse persone e porzioni che vedrebbe il piatto se lo aggiungessimo ora. */
  const porzioniLoro = perLoro.persone.reduce((t, x) => t + x.porzione, 0);
  const quando = `${nomeCategoria(dati, categoria)} di ${dataLunga(data)}`;

  return (
    <Foglio titolo={quando} chiudi={chiudi} alto>
      <div className="nuovo-piatto">
        {errore && (
          <div className="avviso errore" style={{ gridColumn: '1 / -1' }}>
            {errore}
          </div>
        )}
        <button type="button" className="bottone pieno" style={{ gridColumn: '1 / -1' }} onClick={() => setPizzeriaAperta(true)}>
          🍕 Pizzeria: impasto, condimenti e quante pizze
        </button>
        {largo ? (
          <>
            <ColonnaFiltri
              indice={indice}
              pasto={categoria}
              filtro={filtro}
              cambia={setFiltro}
              numeroUrgenti={idUrgenti.length}
              nomiUrgenti={nomiUrgenti}
              casaVuota={!inCasa.size}
              mostraAntonino={chi.size > 0}
              apriAntonino={() => setAntoninoAperto(true)}
            />
            <div className="colonna-risultati">
              <div className="schede-cerca-avanzi" role="tablist" aria-label="Cerca o avanzi in casa">
                <button type="button" role="tab" aria-selected={scheda === 'cerca'} onClick={() => setScheda('cerca')}>
                  🔍 Cerca
                </button>
                <button type="button" role="tab" aria-selected={scheda === 'avanzi'} onClick={() => setScheda('avanzi')}>
                  🧊 Avanzi in casa{numeroAvanzi > 0 ? ` · ${numeroAvanzi}` : ''}
                </button>
              </div>
              {scheda === 'avanzi' ? (
                <AvanziInCasa
                  indice={indice}
                  dati={tutti}
                  data={data}
                  categoria={categoria}
                  icone={icone}
                  scegli={(avanzo_di) => aggiungiAvanzo(avanzo_di)}
                  scegliTesto={(t) => aggiungi({ testo: t })}
                />
              ) : (
                <>
                  <CercaRicetta
                    indice={indice}
                    etichetta="Cosa si mangia"
                    segnaposto="Ricetta o ingrediente: carbonara, zucchine…"
                    testo={testo}
                    cambiaTesto={setTesto}
                    filtro={filtro}
                    cambia={(f) => setFiltro({ ...filtro, ...f })}
                    tipiRapidi={false}
                  />
                  {chi.size === 0 ? (
                    <p className="tenue">Spunta almeno una persona qui sotto.</p>
                  ) : (
                    <RisultatiPiatto
                      indice={indice}
                      dati={perLoro}
                      testo={testo}
                      filtro={filtro}
                      icone={icone}
                      urgenti={idUrgenti}
                      inCasa={inCasa}
                      compatto
                      apriRicetta={(r) => setRicettaInAnteprima(r)}
                      vuoto="Scegli una categoria o un ingrediente, o scrivi un nome: qui compaiono le ricette."
                      scegli={(s) => aggiungi(s)}
                      rimedi={{
                        senza: (ricetta, x) => setDaTogliere({ ricetta, rimedio: x, origine: 'manuale' }),
                        mangiaAltro: (ricetta_id, loro) => aggiungi({ ricetta_id }, loro),
                      }}
                    />
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <AvanziInCasa
              indice={indice}
              dati={tutti}
              data={data}
              categoria={categoria}
              icone={icone}
              scegli={(avanzo_di) => aggiungiAvanzo(avanzo_di)}
              scegliTesto={(t) => aggiungi({ testo: t })}
            />
            {inScadenza.length > 0 && !avvisoChiuso && (
              <AvvisoScadenze
                nomi={nomiUrgenti}
                attivo={filtro.scadenza}
                attiva={() => setFiltro({ ...filtro, scadenza: !filtro.scadenza })}
                chiudi={() => setAvvisoChiuso(true)}
              />
            )}
            <div className="riga" style={{ alignItems: 'flex-end', gap: 8 }}>
              <div className="cresce">
                <CercaRicetta
                  indice={indice}
                  etichetta="Cosa si mangia"
                  segnaposto="Ricetta o ingrediente: carbonara, zucchine…"
                  testo={testo}
                  cambiaTesto={setTesto}
                  filtro={filtro}
                  cambia={(f) => setFiltro({ ...filtro, ...f })}
                  tipiRapidi={false}
                />
              </div>
              <button
                type="button"
                className="bottone filtri"
                aria-pressed={filtriAttivi(filtro) > 0}
                onClick={() => setFiltriAperti(true)}
              >
                <Icona nome="filtri" grandezza={16} /> Filtri{filtriAttivi(filtro) > 0 ? ` (${filtriAttivi(filtro)})` : ''}
              </button>
            </div>
            <ChipFiltriAttivi indice={indice} filtro={filtro} cambia={setFiltro} />
            {chi.size === 0 ? (
              <p className="tenue">Spunta almeno una persona qui sotto.</p>
            ) : (
              <IdeePerPasto indice={indice} dati={perLoro} data={data} categoria={categoria} filtro={filtro} conOspiti={!!ospitiDel(tutti.ospiti, data, categoria)} icone={icone} scegli={(ricetta_id, x) => {
                  const r = indice.perId.get(ricetta_id);
                  if (x && r) setDaTogliere({ ricetta: r, rimedio: x, origine: 'automatica' });
                  else aggiungi({ ricetta_id, origine: 'automatica' });
                }} />
            )}
            {chi.size > 0 && (
              <RisultatiPiatto
                indice={indice}
                dati={perLoro}
                testo={testo}
                filtro={filtro}
                icone={icone}
                urgenti={idUrgenti}
                inCasa={inCasa}
                vuoto="Scegli una categoria o un ingrediente, o scrivi un nome: qui compaiono le ricette."
                scegli={(s) => aggiungi(s)}
                rimedi={{
                  senza: (ricetta, x) => setDaTogliere({ ricetta, rimedio: x, origine: 'manuale' }),
                  mangiaAltro: (ricetta_id, loro) => aggiungi({ ricetta_id }, loro),
                }}
              />
            )}
          </>
        )}
        <div className="chi-e-ospiti">
          {tutti.persone.length > 1 && (
            <SpunteChiMangia
              compatte
              persone={tutti.persone}
              mangia={(id) => chi.has(id)}
              cambia={(id, si) => {
                const n = new Set(chi);
                if (si) n.add(id);
                else n.delete(id);
                setChi(n);
              }}
            />
          )}
          <BottoneOspiti ospiti={ospitiDel(tutti.ospiti, data, categoria)} apri={apriOspiti} />
        </div>
      </div>
      {filtriAperti && (
        <FoglioFiltri indice={indice} pasto={categoria} filtro={filtro} cambia={setFiltro} numeroUrgenti={idUrgenti.length} nomiUrgenti={nomiUrgenti} casaVuota={!inCasa.size} chiudi={() => setFiltriAperti(false)} />
      )}
      {antoninoAperto && (
        <Foglio titolo="Idea di Antonino" chiudi={() => setAntoninoAperto(false)}>
          <IdeePerPasto
            indice={indice}
            dati={perLoro}
            data={data}
            categoria={categoria}
            filtro={filtro}
            conOspiti={!!ospitiDel(tutti.ospiti, data, categoria)}
            icone={icone}
            scegli={(ricetta_id, x) => {
              const r = indice.perId.get(ricetta_id);
              if (x && r) setDaTogliere({ ricetta: r, rimedio: x, origine: 'automatica' });
              else aggiungi({ ricetta_id, origine: 'automatica' });
            }}
          />
        </Foglio>
      )}
      {ricettaInAnteprima && (
        <RicettaDelPiatto
          indice={indice}
          dati={dati}
          aperta={{ ricetta: ricettaInAnteprima, porzioni: porzioniLoro, chi: perLoro.persone.map((x) => x.id) } satisfies PiattoAperto}
          quando={quando}
          chiudi={() => setRicettaInAnteprima(null)}
        />
      )}
      {pizzeriaAperta && (
        <Pizzeria indice={indice} data={data} categoria={categoria} ordineIniziale={quanti} chiudi={() => setPizzeriaAperta(false)} fatto={chiudi} />
      )}
    </Foglio>
  );
}
