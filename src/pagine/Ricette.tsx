import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { IconaCibo } from '../ui/IconaCibo';
import { DISEGNI_CIBO, DISEGNO_PER_ID } from '../ui/disegniCibo';
import { disegno, eDisegno, iconaIngrediente, PREFISSO_DISEGNO } from '../dominio/iconeCibo';
import { CATEGORIE, type Categoria, type Cucina } from '../catalogo/tipi';
import { righeAttive, useFamiglia, useVista } from '../dati/contesto';
import { useIndice } from '../dati/indice';
import { type Esito, type Motivo, NOME_ESITO, valutaPerFamiglia, type ValutazioneFamiglia, type Verifica, type Vincolo } from '../dominio/compatibilita';
import { CATEGORIE_COMPONENTE, righeEBasi, testoDosi, titoloBase } from '../dominio/basi';
import { copertura, filtra, iconaRicetta, type Indice, type Ricetta, type RigaRicetta } from '../dominio/ricette';
import { formatta, scala } from '../dominio/unita';
import { Foglio } from '../ui/Foglio';
import { Foto } from '../ui/Foto';
import { ModalitaCucina } from '../ui/ModalitaCucina';
import { FineCucina } from './Cucinato';
import { EditorRicetta, type Bozza, spostaPiatti } from './EditorRicetta';
import { useLotti, useScorteAOcchio } from '../dati/lotti';
import { avvisoScorta } from '../dominio/livello';
import { type Senza, valutaFamigliaSenza } from '../dominio/senza';
import { dataLunga } from '../dominio/menu';
import { type DatiMenu, nomeCategoria, useDatiMenu } from '../dati/menu';
import { toltiDellaPortata } from './Senza';
import { BottoniModo, BottoniSegno, CercaRicetta, type FiltroIngredienti, MODI, type Segno, SEGNI } from '../ui/FiltriRicetta';
import { haPrincipale, usaIngrediente } from '../dominio/principale';
import { daUsarePresto, ingredientiDaUsarePresto, oggi, scadutoVero, type TipoData } from '../dominio/scadenze';
import { type ModoSuggerimento, type Segni, segniDa, suggerisci, ultimeVolte } from '../dominio/suggerimenti';
import { useLargo } from './menu/gesti';

const PAGINA = 40;
export const TEMPI: { valore: number; nome: string }[] = [
  { valore: 20, nome: '≤ 20 min' },
  { valore: 40, nome: '≤ 40 min' },
  { valore: 60, nome: '≤ 1 ora' },
];

export const ICONA_ESITO: Record<Esito, string> = { adatta: '✅', da_verificare: '❔', non_adatta: '⛔' };

/** Un motivo in poche parole: per un ⛔ l'ingrediente che non va, per un ❔ cosa controllare. */
export function inBreve(d: Motivo): string {
  return d.esito === 'non_adatta' && d.cosa ? d.cosa : d.testo;
}

/** I motivi in una riga sola, per gli elenchi stretti. */
export function motiviInBreve(v: { motivi: string[]; dettagli?: Motivo[] }): string {
  const ordinati = [...(v.dettagli ?? [])].sort((a, b) => (a.esito === b.esito ? 0 : a.esito === 'non_adatta' ? -1 : 1));
  return ordinati.length ? [...new Set(ordinati.map(inBreve))].join(', ') : v.motivi.join('; ');
}

/** Una persona per cui il piatto non va, o va controllato. */
export interface RigaAvviso {
  id: string;
  nome: string;
  esito: Esito;
  testo: string;
  azioni?: ReactNode;
}

/**
 * L'avviso «adatto a chi lo mangia», il più asciutto possibile: se va bene a tutti una spunta sola, senza
 * nomi; altrimenti solo le persone con un problema, ognuna con l'ingrediente che non va.
 */
export function AvvisoAdatto({ esito, adatto, righe }: { esito: Esito; adatto: string; righe: RigaAvviso[] }) {
  // Chi è a posto non si nomina, salvo chi è stato segnato «va bene» a mano (per poterlo togliere).
  const problemi = righe.filter((r) => r.esito !== 'adatta' || r.azioni);
  const tutti = esito === 'adatta' || !righe.some((r) => r.esito !== 'adatta');
  return (
    <>
      {tutti && (
        <p className="adatto-spunta">
          <span aria-hidden>✓</span> {adatto}
        </p>
      )}
      {problemi.length > 0 && (
        <ul className={`adatto-avviso ${tutti ? 'adatta' : esito}`} aria-label={tutti ? 'Segnate a mano' : NOME_ESITO[esito]}>
          {problemi.map((r) => (
            <li key={r.id}>
              <span aria-hidden>{ICONA_ESITO[r.esito]}</span>
              <span className="cresce">
                <strong>{r.nome}</strong> · {r.testo}
              </span>
              {r.azioni}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Gli ingredienti presenti in casa: i lotti aperti con qualcosa dentro. */
export function useInCasa(): Set<string> {
  const vista = useVista();
  const lotti = vista.righe.lotto;
  const giorno = oggi();
  return useMemo(
    () =>
      new Set(
        (lotti ?? [])
          .filter((l) => !l.eliminato_il && !l.chiuso_il && Number(l.quantita) > 0 && !scadutoVero({ tipo_data: l.tipo_data as TipoData, data_limite: (l.data_limite as string | null) ?? null }, giorno))
          .map((l) => String(l.ingrediente_id)),
      ),
    [lotti, giorno],
  );
}

/** Le icone scelte dalla famiglia, per ricetta. */
export function useIcone(): Map<string, string> {
  const righe = useVista().righe.icona_ricetta;
  return useMemo(() => new Map((righe ?? []).filter((r) => !r.eliminato_il).map((r) => [String(r.ricetta_id), String(r.emoji)])), [righe]);
}

/** Le ricette ⭐ preferite e 💫 da ospiti della famiglia (nelle impostazioni della famiglia). */
export function useSegni(): Segni {
  const righe = useVista().righe.famiglia;
  const impostazioni = righe?.find((r) => !r.eliminato_il)?.impostazioni;
  const i = impostazioni as Record<string, unknown> | undefined;
  const chiave = JSON.stringify([i?.preferite, i?.per_ospiti, i?.modificate]);
  return useMemo(() => segniDa(impostazioni), [chiave]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** ⭐ e 💫 accanto al titolo di una ricetta. */
export function MarchiSegni({ id, segni }: { id: string; segni: Segni }) {
  const preferita = segni.preferite.has(id);
  const ospiti = segni.perOspiti.has(id);
  if (!preferita && !ospiti) return null;
  const nomi = [preferita && 'preferita', ospiti && 'da ospiti'].filter(Boolean).join(' e ');
  return (
    <span className="segni-ricetta" role="img" aria-label={nomi} title={nomi}>
      {preferita && '⭐'}
      {ospiti && '💫'}
    </span>
  );
}

/** Icone di piatti da proporre, oltre a quelle degli ingredienti della ricetta. */
const ICONE_PIATTI = ['🍝', '🍚', '🍛', '🍜', '🍲', '🥘', '🍕', '🥗', '🥙', '🌮', '🍔', '🥪', '🍳', '🥩', '🍗', '🐟', '🍣', '🦐', '🥦', '🥔', '🍆', '🥕', '🍅', '🫘', '🧀', '🥟', '🍰', '🍪', '🍮', '🍨', '🥧', '☕'];

/** La prima emoji di un testo (un'emoji può essere fatta di più codici), o null se non è un'emoji. */
function primaEmoji(testo: string): string | null {
  const t = testo.trim();
  if (!t) return null;
  const pezzo = [...new Intl.Segmenter('it', { granularity: 'grapheme' }).segment(t)][0]?.segment ?? '';
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(pezzo) && pezzo.length <= 16 ? pezzo : null;
}

function CambiaIcona({ indice, ricetta: r, scelta, chiudi }: { indice: Indice; ricetta: Ricetta; scelta?: string; chiudi: () => void }) {
  const { esegui } = useFamiglia();
  const [scritta, setScritta] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const attuale = iconaRicetta(indice, r, scelta);
  const automatica = iconaRicetta(indice, r);
  const proposte = [...new Set([automatica, ...r.ingredienti.map((g) => iconaIngrediente(indice.ingrediente(g.ingrediente_id))).filter((e): e is string => !!e), ...ICONE_PIATTI])];
  async function scegli(emoji: string | null) {
    await esegui('scegli_icona', { id: crypto.randomUUID(), ricetta_id: r.id, emoji });
    chiudi();
  }
  const bottone = (valore: string, nome: string) => (
    <button key={valore} className="bottone icona-scelta" aria-label={`Usa ${nome}`} title={nome} aria-pressed={valore === attuale} onClick={() => scegli(valore)}>
      <IconaCibo valore={valore} />
    </button>
  );
  const nomeDi = (valore: string) => (eDisegno(valore) ? (DISEGNO_PER_ID.get(valore.slice(PREFISSO_DISEGNO.length))?.nome ?? valore) : valore);
  const gruppi = [...new Set(DISEGNI_CIBO.map((x) => x.gruppo))];
  return (
    <Foglio titolo="Cambia icona" chiudi={chiudi}>
      <p className="tenue" style={{ marginTop: 0 }}>
        {r.titolo}: ora <IconaCibo valore={attuale} />
        {scelta ? ' (scelta dalla famiglia)' : ' (automatica)'}. Vale per tutta la famiglia.
      </p>
      <h3 className="titoletto-icone">Per questa ricetta</h3>
      <div className="scelte" role="group" aria-label="Icone proposte">
        {proposte.map((e) => bottone(e, nomeDi(e)))}
      </div>
      {gruppi.map((g) => (
        <div key={g}>
          <h3 className="titoletto-icone">{g}</h3>
          <div className="scelte" role="group" aria-label={`Icone disegnate: ${g}`}>
            {DISEGNI_CIBO.filter((x) => x.gruppo === g).map((x) => bottone(disegno(x.id), x.nome))}
          </div>
        </div>
      ))}
      <label className="campo">
        <span>Oppure scrivi un’emoji</span>
        <input value={scritta} onChange={(e) => setScritta(e.target.value)} maxLength={16} style={{ width: 90 }} />
      </label>
      <button
        className="bottone"
        onClick={() => {
          const e = primaEmoji(scritta);
          if (!e) return setErrore('Scrivi un’emoji, per esempio 🍛.');
          void scegli(e);
        }}
      >
        Usa questa
      </button>
      {errore && (
        <div className="avviso errore" role="alert">
          {errore}
        </div>
      )}
      {scelta && (
        <button className="bottone pieno" style={{ marginTop: 12 }} onClick={() => scegli(null)}>
          Torna all’icona automatica
        </button>
      )}
    </Foglio>
  );
}

/** Chi mangia a casa e i suoi vincoli, nella forma che serve alla valutazione. */
export function useCommensali() {
  const vista = useVista();
  const { membro, vincolo_alimentare, ricetta_verificata } = vista.righe;
  return useMemo(() => {
    const membri = (membro ?? []).filter((m) => !m.eliminato_il && !m.archiviato).map((m) => ({ id: m.id, nome: String(m.nome) }));
    const vincoli = (vincolo_alimentare ?? []).filter((v) => !v.eliminato_il) as unknown as Vincolo[];
    const verifiche: Verifica[] = (ricetta_verificata ?? [])
      .filter((v) => !v.eliminato_il)
      .map((v) => ({ membro_id: String(v.membro_id), ricetta_id: String(v.ricetta_id), versione_ricetta: Number(v.versione_ricetta), va_bene: v.va_bene !== false }));
    return { membri, vincoli, verifiche };
  }, [membro, vincolo_alimentare, ricetta_verificata]);
}

/** I tasti di categoria, uguali sul telefono (sopra l'elenco) e sul tablet (in colonna). */
function PulsantiCategoria({ categoria, cambia }: { categoria: Categoria | null; cambia: (c: Categoria | null) => void }) {
  return (
    <div className="scelte" role="group" aria-label="Categoria">
      {CATEGORIE.map((c) => (
        <button key={c.id} aria-pressed={categoria === c.id} onClick={() => cambia(categoria === c.id ? null : c.id)}>
          {c.emoji} {c.nome}
        </button>
      ))}
    </div>
  );
}

/**
 * La colonna dei filtri del tablet: lo stesso corpo del telefono (categoria, suggerisci, segnate, altri filtri),
 * ma sempre a vista in una colonna fissa a sinistra, senza la tendina «Altri filtri» da aprire. Lo stesso schema
 * della colonna dei filtri di «Aggiungi piatto» (`pagine/menu/NuovoPiatto.tsx`).
 */
function ColonnaFiltriRicette({
  categoria,
  cambiaCategoria,
  modo,
  cambiaModo,
  casaVuota,
  segno,
  cambiaSegno,
  origine,
  cambiaOrigine,
  minuti,
  cambiaMinuti,
  cucina,
  cambiaCucina,
  cucine,
  archiviate,
  cambiaArchiviate,
  scadenza,
  cambiaScadenza,
  numeroUrgenti,
  nomiUrgenti,
}: {
  categoria: Categoria | null;
  cambiaCategoria: (c: Categoria | null) => void;
  modo: ModoSuggerimento | null;
  cambiaModo: (m: ModoSuggerimento | null) => void;
  casaVuota: boolean;
  segno: Segno | null;
  cambiaSegno: (s: Segno | null) => void;
  origine: 'tutte' | 'famiglia';
  cambiaOrigine: (o: 'tutte' | 'famiglia') => void;
  minuti: number | null;
  cambiaMinuti: (m: number | null) => void;
  cucina: string | null;
  cambiaCucina: (c: string | null) => void;
  cucine: Cucina[];
  archiviate: boolean;
  cambiaArchiviate: (a: boolean) => void;
  scadenza: boolean;
  cambiaScadenza: (s: boolean) => void;
  numeroUrgenti: number;
  nomiUrgenti: string[];
}) {
  return (
    <div className="colonna-filtri">
      <p className="sopratitolo">Categoria</p>
      <PulsantiCategoria categoria={categoria} cambia={cambiaCategoria} />
      <div>
        <p className="sopratitolo">Suggerisci</p>
        <div className="scelte">
          <BottoniModo modo={modo} cambia={cambiaModo} casaVuota={casaVuota} />
        </div>
      </div>
      <div>
        <p className="sopratitolo">Ricette segnate</p>
        <div className="scelte">
          <BottoniSegno segno={segno} cambia={cambiaSegno} />
        </div>
      </div>
      <div>
        <p className="sopratitolo">Altri filtri</p>
        <div className="scelte" role="group" aria-label="Filtri">
          <button aria-pressed={origine === 'famiglia'} onClick={() => cambiaOrigine(origine === 'famiglia' ? 'tutte' : 'famiglia')}>
            👪 Della famiglia
          </button>
          {TEMPI.map((t) => (
            <button key={t.valore} aria-pressed={minuti === t.valore} onClick={() => cambiaMinuti(minuti === t.valore ? null : t.valore)}>
              ⏱️ {t.nome}
            </button>
          ))}
          {cucine.map((c) => (
            <button key={c.id} aria-pressed={cucina === c.id} onClick={() => cambiaCucina(cucina === c.id ? null : c.id)}>
              {c.bandiera} {c.nome}
            </button>
          ))}
          <button aria-pressed={archiviate} onClick={() => cambiaArchiviate(!archiviate)}>
            🗄️ Anche archiviate
          </button>
          {numeroUrgenti > 0 && (
            <button className="scadenza" aria-pressed={scadenza} title={`Scadono presto: ${nomiUrgenti.join(', ')}`} onClick={() => cambiaScadenza(!scadenza)}>
              ⏰ In scadenza ({numeroUrgenti})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Ricette() {
  const largo = useLargo();
  const vista = useVista();
  const indice = useIndice(vista);
  const inCasa = useInCasa();
  const icone = useIcone();
  const { membri, vincoli, verifiche } = useCommensali();
  const [testo, setTesto] = useState('');
  const [categoria, setCategoria] = useState<Categoria | null>(null);
  const [cucina, setCucina] = useState<string | null>(null);
  const [minuti, setMinuti] = useState<number | null>(null);
  const [ingredienti, setIngredienti] = useState<FiltroIngredienti>({ principale: null, ingrediente: null });
  const [segno, setSegno] = useState<Segno | null>(null);
  const [modo, setModo] = useState<ModoSuggerimento | null>(null);
  const segni = useSegni();
  const lotti = useLotti();
  const menu = useDatiMenu(vista);
  const [origine, setOrigine] = useState<'tutte' | 'famiglia'>('tutte');
  const [archiviate, setArchiviate] = useState(false);
  const [scadenza, setScadenza] = useState(false);
  const [quante, setQuante] = useState(PAGINA);
  const [aperta, setAperta] = useState<string | null>(null);
  const [bozza, setBozza] = useState<Bozza | null>(null);

  // Cosa sta per scadere (ing:avanzo escluso: è un segnaposto, non un ingrediente vero), per il filtro ⏰.
  const giornoOggi = oggi();
  const inScadenza = useMemo(() => ingredientiDaUsarePresto(lotti, giornoOggi).filter((l) => l.ingrediente_id !== 'ing:avanzo'), [lotti, giornoOggi]);
  const idUrgenti = useMemo(() => inScadenza.map((l) => l.ingrediente_id), [inScadenza]);
  const nomiUrgenti = useMemo(() => (indice ? inScadenza.map((l) => indice.nome(l.ingrediente_id)) : []), [inScadenza, indice]);

  const conVincoli = vincoli.length > 0;
  const filtrate = useMemo(
    () =>
      indice
        ? filtra(indice, { testo, categoria, cucina, minuti, inCasa: null, origine, archiviate })
            .filter((r) => haPrincipale(indice, r, ingredienti.principale) && usaIngrediente(indice, r, ingredienti.ingrediente))
            .filter((r) => (segno === 'preferita' ? segni.preferite.has(r.id) : segno === 'ospiti' ? segni.perOspiti.has(r.id) : true))
            .filter((r) => !scadenza || idUrgenti.some((id) => usaIngrediente(indice, r, id)))
        : [],
    [indice, testo, categoria, cucina, minuti, origine, archiviate, ingredienti, segno, segni, scadenza, idUrgenti],
  );
  // Suggerite: in ordine di suggerimento, con il perché; fuori quelle non adatte a qualcuno della famiglia.
  const suggerite = useMemo(() => {
    if (!indice || !modo) return null;
    const giorno = oggi();
    const adatte = conVincoli ? filtrate.filter((r) => valutaPerFamiglia(indice, r, membri, vincoli, verifiche).esito !== 'non_adatta') : filtrate;
    return suggerisci(indice, adatte, {
      modo,
      inCasa,
      urgenti: daUsarePresto(lotti, giorno).map((l) => l.ingrediente_id),
      segni,
      persone: menu.persone,
      gusti: menu.gusti,
      ultimaVolta: ultimeVolte(menu.portate, giorno),
      oggi: giorno,
    });
  }, [indice, modo, filtrate, conVincoli, membri, vincoli, verifiche, inCasa, lotti, segni, menu]);
  const trovate = suggerite ? suggerite.map((x) => x.ricetta) : filtrate;
  const perche = useMemo(() => new Map((suggerite ?? []).map((x) => [x.ricetta.id, x.motivi.join(' · ')])), [suggerite]);

  if (!vista.pronta || !indice) return <p className="tenue">Sto caricando le ricette…</p>;
  const ricetta = aperta ? indice.perId.get(aperta) : undefined;
  const filtriAttivi = !!(cucina || minuti || origine !== 'tutte' || archiviate || scadenza);

  return (
    <>
      <div className="riga spazio" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Ricette</h2>
        <button className="bottone primario piccolo" onClick={() => setBozza({ tipo: 'nuova' })}>
          + Ricetta
        </button>
      </div>
      <div className={largo ? 'ricette-corpo' : undefined}>
        {largo && (
          <ColonnaFiltriRicette
            categoria={categoria}
            cambiaCategoria={(c) => (setCategoria(c), setQuante(PAGINA))}
            modo={modo}
            cambiaModo={(m) => (setModo(m), setQuante(PAGINA))}
            casaVuota={!inCasa.size}
            segno={segno}
            cambiaSegno={(x) => (setSegno(x), setQuante(PAGINA))}
            origine={origine}
            cambiaOrigine={(o) => (setOrigine(o), setQuante(PAGINA))}
            minuti={minuti}
            cambiaMinuti={(m) => (setMinuti(m), setQuante(PAGINA))}
            cucina={cucina}
            cambiaCucina={(c) => (setCucina(c), setQuante(PAGINA))}
            cucine={indice.catalogo.cucine}
            archiviate={archiviate}
            cambiaArchiviate={(a) => (setArchiviate(a), setQuante(PAGINA))}
            scadenza={scadenza}
            cambiaScadenza={(s) => (setScadenza(s), setQuante(PAGINA))}
            numeroUrgenti={idUrgenti.length}
            nomiUrgenti={nomiUrgenti}
          />
        )}
        <div className={largo ? 'colonna-risultati' : undefined}>
          <CercaRicetta
            indice={indice}
            etichetta="Cerca"
            segnaposto="Ricetta o ingrediente: carbonara, zucchine…"
            testo={testo}
            cambiaTesto={(t) => (setTesto(t), setQuante(PAGINA))}
            filtro={ingredienti}
            cambia={(f) => (setIngredienti({ ...ingredienti, ...f }), setQuante(PAGINA))}
          />
          {!largo && (
            <>
              <div style={{ marginBottom: 8 }}>
                <PulsantiCategoria categoria={categoria} cambia={(c) => (setCategoria(c), setQuante(PAGINA))} />
              </div>
              <div className="scelte compatte suggerisci" style={{ marginTop: 10, marginBottom: 8 }}>
                <BottoniModo modo={modo} cambia={(m) => (setModo(m), setQuante(PAGINA))} casaVuota={!inCasa.size} />
                <span className="separatore" aria-hidden />
                <BottoniSegno segno={segno} cambia={(x) => (setSegno(x), setQuante(PAGINA))} />
              </div>
              <details style={{ marginBottom: 12 }} open={filtriAttivi}>
                <summary>Altri filtri</summary>
                <div className="scelte" role="group" aria-label="Filtri" style={{ marginTop: 8 }}>
                  <button aria-pressed={origine === 'famiglia'} onClick={() => setOrigine(origine === 'famiglia' ? 'tutte' : 'famiglia')}>
                    👪 Della famiglia
                  </button>
                  {TEMPI.map((t) => (
                    <button key={t.valore} aria-pressed={minuti === t.valore} onClick={() => setMinuti(minuti === t.valore ? null : t.valore)}>
                      ⏱️ {t.nome}
                    </button>
                  ))}
                  {indice.catalogo.cucine.map((c) => (
                    <button key={c.id} aria-pressed={cucina === c.id} onClick={() => setCucina(cucina === c.id ? null : c.id)}>
                      {c.bandiera} {c.nome}
                    </button>
                  ))}
                  <button aria-pressed={archiviate} onClick={() => setArchiviate(!archiviate)}>
                    🗄️ Anche archiviate
                  </button>
                  {idUrgenti.length > 0 && (
                    <button className="scadenza" aria-pressed={scadenza} title={`Scadono presto: ${nomiUrgenti.join(', ')}`} onClick={() => setScadenza(!scadenza)}>
                      ⏰ In scadenza ({idUrgenti.length})
                    </button>
                  )}
                </div>
              </details>
            </>
          )}
          {modo && (
            <p className="tenue" aria-live="polite" style={{ marginBottom: 2 }}>
              ✨ {MODI.find((m) => m.id === modo)!.nome}: {MODI.find((m) => m.id === modo)!.spiega}.
            </p>
          )}
          <p className="tenue" aria-live="polite">
            {trovate.length === 1 ? '1 ricetta' : `${trovate.length} ricette`}
            {conVincoli && ' · ✅ adatta a tutti · ❔ da verificare · ⛔ non adatta a qualcuno'}
          </p>
          {trovate.length === 0 && (
            <div className="avviso info">
              {modo === 'casa' ? 'Con ciò che c’è in casa manca troppo per queste ricette: prova «📖 Dal ricettario» o togli un filtro.' : 'Nessuna ricetta con questi filtri.'}
            </div>
          )}
          <div className="scheda" style={{ padding: trovate.length ? undefined : 0 }}>
            <ul className="elenco">
              {trovate.slice(0, quante).map((r) => (
                <VoceRicetta key={r.id} indice={indice} ricetta={r} icona={iconaRicetta(indice, r, icone.get(r.id))} segni={segni} perche={perche.get(r.id)} inCasa={inCasa} esito={conVincoli ? valutaPerFamiglia(indice, r, membri, vincoli, verifiche).esito : null} apri={() => setAperta(r.id)} />
              ))}
            </ul>
          </div>
          {trovate.length > quante && (
            <button className="bottone pieno" onClick={() => setQuante(quante + PAGINA)}>
              Mostra altre {Math.min(PAGINA, trovate.length - quante)}
            </button>
          )}
        </div>
      </div>
      {ricetta && !bozza && (
        <SchedaRicetta
          indice={indice}
          ricetta={ricetta}
          iconaScelta={icone.get(ricetta.id)}
          inCasa={inCasa}
          valutazione={conVincoli ? valutaPerFamiglia(indice, ricetta, membri, vincoli, verifiche) : null}
          chiudi={() => setAperta(null)}
          modifica={(b) => setBozza(b)}
          dati={menu}
        />
      )}
      {bozza && (
        <EditorRicetta
          indice={indice}
          bozza={bozza}
          chiudi={(id) => {
            setBozza(null);
            if (id) setAperta(id);
          }}
        />
      )}
    </>
  );
}

function VoceRicetta({
  indice,
  ricetta: r,
  icona,
  segni,
  perche,
  inCasa,
  esito,
  apri,
}: {
  indice: Indice;
  ricetta: Ricetta;
  icona: string;
  segni: Segni;
  /** Perché è suggerita (quando le ricette sono in ordine di suggerimento). */
  perche?: string;
  inCasa: Set<string>;
  esito: Esito | null;
  apri: () => void;
}) {
  const cat = CATEGORIE.find((c) => c.id === r.categoria);
  const cucina = r.cucina !== 'italiana' ? indice.catalogo.cucine.find((c) => c.id === r.cucina) : undefined;
  const cop = inCasa.size ? copertura(indice, r, inCasa) : null;
  // Stato della ricetta (modificata, della famiglia, archiviata): un'etichetta a parte, non mescolata ai dati.
  const origine = !r.di_sistema ? (indice.sostituite.get(r.derivata_da ?? '')?.id === r.id ? 'modificata da voi' : 'della famiglia') : null;
  return (
    <li>
      <button className="voce" onClick={apri} aria-label={`Apri ${r.titolo}`}>
        <span className="emoji" aria-hidden>
          <IconaCibo valore={icona} />
        </span>
        <span className="cresce">
          <strong>{r.titolo}</strong>
          <MarchiSegni id={r.id} segni={segni} />
          {r.in_attesa && <span className="etichetta attesa" style={{ marginLeft: 8 }}>in invio</span>}
          <span className="tenue" style={{ display: 'block' }}>
            {[cat?.nome, cucina && `${cucina.bandiera} ${cucina.nome}`, minutiDi(r) && `${minutiDi(r)} min`, cop && cop.totali > 0 && `${cop.presenti}/${cop.totali} in casa`]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {(origine || r.archiviata) && (
            <span style={{ display: 'block', marginTop: 4 }}>
              {origine && <span className="etichetta">{origine}</span>}
              {r.archiviata && <span className="etichetta" style={{ marginLeft: origine ? 6 : 0 }}>archiviata</span>}
            </span>
          )}
          {perche && (
            <span className="perche" style={{ display: 'block' }}>
              ✨ {perche}
            </span>
          )}
        </span>
        {esito && (
          <span title={NOME_ESITO[esito]} aria-label={NOME_ESITO[esito]}>
            {ICONA_ESITO[esito]}
          </span>
        )}
      </button>
    </li>
  );
}

export function minutiDi(r: Ricetta): number | null {
  return r.minuti_totali ?? (r.minuti_preparazione || r.minuti_cottura ? (r.minuti_preparazione ?? 0) + (r.minuti_cottura ?? 0) : null);
}

/** La ricetta aperta. Senza `modifica` (da Oggi) si legge soltanto: niente icona, copie, modifiche o eliminazioni. */
export function SchedaRicetta({
  indice,
  ricetta: r,
  iconaScelta,
  inCasa,
  valutazione,
  chiudi,
  modifica,
  porzioniIniziali,
  sopra,
  tolti,
  dati,
}: {
  indice: Indice;
  ricetta: Ricetta;
  iconaScelta?: string;
  inCasa: Set<string>;
  valutazione: ValutazioneFamiglia | null;
  chiudi: () => void;
  modifica?: (b: Bozza) => void;
  porzioniIniziali?: number;
  /** Cosa mostrare in cima, per esempio il pasto e chi mangia il piatto. */
  sopra?: ReactNode;
  /** Ingredienti tolti dal piatto di oggi (✂️): l'etichetta («non per Sara») e quanta parte se ne usa. */
  tolti?: Map<string, { etichetta: string; quota: number; nomi: string[] }>;
  /** Solo dalla pagina Ricette: i dati del menu, per poter aggiungere il piatto a un pasto del calendario. */
  dati?: DatiMenu;
}) {
  const { esegui } = useFamiglia();
  const vista = useVista();
  const nelMenu = righeAttive(vista, 'portata').some((p) => p.ricetta_id === r.id) || righeAttive(vista, 'eccezione_membro').some((e) => e.ricetta_id === r.id);
  const [porzioni, setPorzioni] = useState(() => (porzioniIniziali && porzioniIniziali > 0 ? porzioniIniziali : r.porzioni));
  const casa = indice.estendi(inCasa);
  // A occhio (formaggio, olio…): la ricetta non toglie grammi, ma se ne resta poco lo dice.
  const scorte = useScorteAOcchio(indice);
  const origine = r.derivata_da ? indice.perId.get(r.derivata_da) : undefined;
  const [cambiaIcona, setCambiaIcona] = useState(false);
  const [cucina, setCucina] = useState(false);
  const segni = useSegni();
  const segnata = (s: Segno) => (s === 'preferita' ? segni.preferite : segni.perOspiti).has(r.id);
  const chiudiCucina = useCallback(() => setCucina(false), [setCucina]);
  /** Dopo «Fine» in «Cucina passo passo»: si tolgono dalla casa gli ingredienti usati. */
  const [finito, setFinito] = useState(false);
  const fineCucina = useCallback(() => {
    setCucina(false);
    setFinito(true);
  }, []);

  /** ✅ «va bene» o ❌ «non va bene» chiudono il dubbio per quella persona; «togli» lo riapre. */
  async function segna(membro_id: string, nome: string, scelta: 'va_bene' | 'non_va_bene' | 'togli', escluso: boolean) {
    if (scelta === 'va_bene' && escluso && !window.confirm(`Per ${nome} la ricetta non rispetta un’esigenza. L’avete controllata e va bene lo stesso?`)) return;
    await esegui('verifica_ricetta', { id: crypto.randomUUID(), membro_id, ricetta_id: r.id, versione_ricetta: r.versione ?? 1, va_bene: scelta === 'va_bene', scelta });
  }

  // Le basi collegate (la besciamella…): ingredienti raggruppati e la loro preparazione prima dei passaggi.
  const collegate = righeEBasi(r);
  const passiBasi = collegate.basi.flatMap((b) => (indice.perId.get(b.ricetta_id)?.passi ?? []).map((p) => `${titoloBase(indice, b.ricetta_id)}: ${p.testo}`));
  /** La quantità per le porzioni scelte; un ingrediente tolto a qualcuno solo per gli altri. */
  const quantitaDi = (g: RigaRicetta) => {
    if (g.qb) return 'q.b.';
    const t = tolti?.get(g.ingrediente_id);
    if (t?.quota === 0) return '—';
    return formatta(g.quantita === null ? null : scala({ valore: g.quantita * (t?.quota ?? 1), unita: g.unita }, r.porzioni, porzioni));
  };
  const rigaIngrediente = (g: RigaRicetta) => {
    const ing = indice.ingrediente(g.ingrediente_id);
    const presente = !!ing?.base || casa.has(g.ingrediente_id);
    const t = tolti?.get(g.ingrediente_id);
    return (
      <li key={g.id} className="riga">
        <span aria-hidden>{ing?.emoji}</span>
        <span className="cresce">
          <span className={t?.quota === 0 ? 'ingrediente-tolto' : undefined}>{g.testo || indice.nome(g.ingrediente_id)}</span>
          {t && <span className="etichetta-taglio" style={{ marginLeft: 6 }}>✂️ {t.etichetta}</span>}
          {g.opzionale && <span className="tenue"> (facoltativo)</span>}
          {inCasa.size > 0 && presente && !t && (avvisoScorta(scorte.get(g.ingrediente_id)) ? <span className="avviso-scorta"> · {avvisoScorta(scorte.get(g.ingrediente_id))}</span> : <span className="tenue"> · in casa</span>)}
        </span>
        <span>{quantitaDi(g)}</span>
      </li>
    );
  };

  // La versione modificata di una ricetta di Mastercook: per la famiglia ne prende il posto.
  const modificata = !r.di_sistema && !r.archiviata && indice.sostituite.get(r.derivata_da ?? '')?.id === r.id;
  async function tornaAllOriginale() {
    if (!origine || !window.confirm(`Tornare alla ricetta originale «${origine.titolo}»? La vostra versione va tra le archiviate e i piatti in programma riprendono l’originale.`)) return;
    await spostaPiatti(esegui, vista, r.id, origine.id);
    await esegui('segna_ricetta', { ricetta_id: r.id, segno: 'modificata', attivo: false });
    await archivia(true);
    chiudi();
  }

  async function archivia(archiviata: boolean) {
    await esegui('salva_ricetta', { id: r.id, versione_attesa: r.versione, campi: { archiviata } });
  }
  async function elimina() {
    if (nelMenu) {
      if (window.confirm(`«${r.titolo}» è nel menu e non si può eliminare. Vuoi archiviarla? Resterà nei menu ma non comparirà più tra le ricette.`)) await archivia(true);
      return;
    }
    if (!window.confirm(`Eliminare «${r.titolo}»? Non si potrà recuperare, se non da un file di esportazione.`)) return;
    await esegui('elimina_ricetta', { id: r.id });
    chiudi();
  }

  if (cambiaIcona) return <CambiaIcona indice={indice} ricetta={r} scelta={iconaScelta} chiudi={() => setCambiaIcona(false)} />;
  return (
    <Foglio titolo={r.titolo} chiudi={chiudi}>
      {sopra}
      <Foto percorso={r.foto} alt={`Foto di ${r.titolo}`} />
      {modifica && (
        <button className="bottone piccolo" onClick={() => setCambiaIcona(true)} aria-label={`Cambia icona: ${r.titolo}`} style={{ marginBottom: 8 }}>
          <IconaCibo valore={iconaRicetta(indice, r, iconaScelta)} /> Cambia icona
        </button>
      )}
      <p className="tenue">
        {[CATEGORIE.find((c) => c.id === r.categoria)?.nome, minutiDi(r) && `${minutiDi(r)} min`, r.difficolta && ['facile', 'media', 'impegnativa'][r.difficolta - 1], r.di_sistema ? 'ricetta di Mastercook' : 'ricetta della famiglia']
          .filter(Boolean)
          .join(' · ')}
        {origine && ` · tratta da «${origine.titolo}»`}
      </p>
      {modifica && !CATEGORIE_COMPONENTE.has(r.categoria) && (
        <div className="segni-scheda" role="group" aria-label="Segna la ricetta">
          {SEGNI.map((x) => {
            const si = segnata(x.id);
            return (
              <button
                key={x.id}
                type="button"
                className="segno-ricetta"
                aria-pressed={si}
                aria-label={x.nome}
                title={si ? `Tocca per togliere «${x.acceso}»` : `Tocca per segnarla per tutta la famiglia`}
                onClick={() => esegui('segna_ricetta', { ricetta_id: r.id, segno: x.id, attivo: !si })}
              >
                <span className="segno-emoji" aria-hidden>
                  {x.emoji}
                </span>
                <span>{si ? x.acceso : x.spento}</span>
                {si && (
                  <span className="segno-spunta" aria-hidden>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {r.descrizione && <p>{r.descrizione}</p>}

      {valutazione && (
        <AvvisoAdatto
          esito={valutazione.esito}
          adatto={NOME_ESITO.adatta}
          righe={valutazione.perMembro.map((m) => ({
            id: m.membro_id,
            nome: m.nome,
            esito: m.valutazione.esito,
            testo: motiviInBreve(m.valutazione) || 'da controllare',
            azioni: m.valutazione.verificabile ? (
              m.valutazione.verificata || m.valutazione.scartata ? (
                <button
                  className="bottone piccolo"
                  aria-label={m.valutazione.verificata ? `Togli «va bene» per ${m.nome}` : `Togli «non va bene» per ${m.nome}`}
                  onClick={() => segna(m.membro_id, m.nome, 'togli', false)}
                >
                  Annulla
                </button>
              ) : (
                <span className="riga" style={{ gap: 6 }}>
                  <button className="bottone piccolo" aria-label={`Va bene per ${m.nome}`} onClick={() => segna(m.membro_id, m.nome, 'va_bene', m.valutazione.esito === 'non_adatta')}>
                    Va bene
                  </button>
                  {m.valutazione.esito === 'da_verificare' && (
                    <button className="bottone piccolo" aria-label={`Non va bene per ${m.nome}`} onClick={() => segna(m.membro_id, m.nome, 'non_va_bene', false)}>
                      No
                    </button>
                  )}
                </span>
              )
            ) : undefined,
          }))}
        />
      )}

      {dati && !CATEGORIE_COMPONENTE.has(r.categoria) && <AggiungiAlMenu dati={dati} ricettaId={r.id} />}

      <div className="riga spazio" style={{ margin: '12px 0' }}>
        <h3 style={{ margin: 0 }}>Ingredienti</h3>
        <div className="riga" role="group" aria-label="Porzioni">
          <button className="bottone piccolo" onClick={() => setPorzioni(Math.max(1, porzioni - 1))} aria-label="Una porzione in meno">
            −
          </button>
          <span aria-live="polite">{porzioni === 1 ? '1 porzione' : `${porzioni.toLocaleString('it-IT')} porzioni`}</span>
          <button className="bottone piccolo" onClick={() => setPorzioni(Math.min(50, porzioni + 1))} aria-label="Una porzione in più">
            +
          </button>
        </div>
      </div>
      <ul className="elenco">{collegate.proprie.map(rigaIngrediente)}</ul>
      {collegate.basi.map((b) => (
        <div key={b.ricetta_id}>
          <h4 style={{ margin: '12px 0 4px' }}>
            🥣 {titoloBase(indice, b.ricetta_id)} <span className="tenue">· {testoDosi(b.dosi)}</span>
          </h4>
          <ul className="elenco">{b.righe.map(rigaIngrediente)}</ul>
        </div>
      ))}
      {porzioni !== r.porzioni && <p className="tenue">Quantità ricalcolate da {r.porzioni} porzioni: i pezzi sono arrotondati al mezzo.</p>}

      <h3>Preparazione</h3>
      {r.passi.length > 0 && (
        <button className="bottone primario pieno cucina-apri" onClick={() => setCucina(true)}>
          👩‍🍳 Cucina passo passo
        </button>
      )}
      {cucina && (
        <ModalitaCucina
          titolo={r.titolo}
          passi={[...passiBasi, ...r.passi.map((p) => p.testo)]}
          ingredienti={r.ingredienti.map((g) => {
            const ing = indice.ingrediente(g.ingrediente_id);
            return {
              nome: indice.nome(g.ingrediente_id),
              parole: [indice.nome(g.ingrediente_id), ...(ing?.sinonimi ?? [])],
              quantita:
                tolti?.get(g.ingrediente_id)?.quota === 0
                  ? 'non metterlo'
                  : tolti?.get(g.ingrediente_id)
                    ? `${quantitaDi(g)} (prima metti da parte la porzione di ${tolti.get(g.ingrediente_id)!.nomi.join(' e ')})`
                    : quantitaDi(g),
            };
          })}
          chiudi={chiudiCucina}
          fine={fineCucina}
        />
      )}
      {finito && <FineCucina indice={indice} ricetta={r} porzioni={porzioni} chiudi={() => setFinito(false)} />}
      {collegate.basi.map((b) => (
        <details key={b.ricetta_id} style={{ marginBottom: 8 }}>
          <summary>🥣 Come si fa: {titoloBase(indice, b.ricetta_id)}</summary>
          <ol style={{ paddingLeft: 20 }}>
            {(indice.perId.get(b.ricetta_id)?.passi ?? []).map((p) => (
              <li key={p.id} style={{ marginBottom: 8 }}>
                {p.testo}
              </li>
            ))}
          </ol>
        </details>
      ))}
      <ol style={{ paddingLeft: 20 }}>
        {r.passi.map((p) => (
          <li key={p.id} style={{ marginBottom: 8 }}>
            {p.testo}
          </li>
        ))}
      </ol>

      {modifica && (
        <>
          <div className="riga" style={{ flexWrap: 'wrap', marginTop: 16 }}>
            {r.di_sistema ? (
              <>
                <button className="bottone primario" onClick={() => modifica({ tipo: 'copia', da: r, sostituisce: true })}>
                  Modifica
                </button>
                <button className="bottone" onClick={() => modifica({ tipo: 'copia', da: r })}>
                  Duplica
                </button>
              </>
            ) : (
              <>
                <button className="bottone primario" onClick={() => modifica({ tipo: 'modifica', ricetta: r })}>
                  Modifica
                </button>
                <button className="bottone" onClick={() => modifica({ tipo: 'copia', da: r })}>
                  Duplica
                </button>
                {modificata && origine ? (
                  <button className="bottone" onClick={tornaAllOriginale}>
                    Torna alla ricetta originale
                  </button>
                ) : (
                  <>
                    <button className="bottone" onClick={() => archivia(!r.archiviata)}>
                      {r.archiviata ? 'Riporta tra le ricette' : 'Archivia'}
                    </button>
                    <button className="bottone pericolo" onClick={elimina} style={{ marginLeft: 'auto' }}>
                      Elimina
                    </button>
                  </>
                )}
              </>
            )}
          </div>
          {r.di_sistema && <p className="tenue">«Modifica» cambia la ricetta solo per la vostra famiglia (l’originale di Mastercook resta com’è); «Duplica» ne fa una ricetta nuova accanto a questa.</p>}
          {modificata && origine && <p className="tenue">È la vostra versione di «{origine.titolo}»: ne prende il posto in ricette, menu e proposte.</p>}
        </>
      )}
    </Foglio>
  );
}

/** Metti questa ricetta in un pasto del menu: giorno e pasto, poi va al calendario. */
function AggiungiAlMenu({ dati, ricettaId }: { dati: DatiMenu; ricettaId: string }) {
  const { esegui } = useFamiglia();
  const [aperto, setAperto] = useState(false);
  const [data, setData] = useState(oggi());
  const attive = useMemo(() => dati.categorie.filter((c) => c.attiva), [dati.categorie]);
  const [categoria, setCategoria] = useState(() => attive[0]?.valore ?? dati.categorie[0]?.valore ?? '');
  const [fatto, setFatto] = useState<{ data: string; categoria: string } | null>(null);

  if (!aperto && !fatto)
    return (
      <button className="bottone primario pieno" style={{ margin: '12px 0' }} onClick={() => setAperto(true)}>
        📅 Aggiungi al menu
      </button>
    );

  if (fatto)
    return (
      <div style={{ margin: '12px 0' }}>
        <p className="adatto-spunta" style={{ margin: '0 0 6px' }}>
          <span aria-hidden>✓</span> Aggiunto a {nomeCategoria(dati, fatto.categoria).toLowerCase()} di {dataLunga(fatto.data)}
        </p>
        <button className="bottone piccolo" onClick={() => setFatto(null)}>
          Aggiungi anche a un altro pasto
        </button>
      </div>
    );

  return (
    <form
      className="campo"
      style={{ margin: '12px 0' }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!categoria) return;
        const ordine = dati.portate.filter((p) => p.data === data && p.categoria === categoria).length;
        await esegui('aggiungi_portata', { id: crypto.randomUUID(), data, categoria, ricetta_id: ricettaId, ordine });
        setAperto(false);
        setFatto({ data, categoria });
      }}
    >
      <span>Aggiungi al menu</span>
      <div className="riga" style={{ flexWrap: 'wrap' }}>
        <input type="date" aria-label="Giorno" value={data} onChange={(e) => setData(e.target.value)} style={{ width: 'auto' }} />
        <select aria-label="Pasto" value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ width: 'auto' }}>
          {attive.map((c) => (
            <option key={c.valore} value={c.valore}>
              {c.nome}
            </option>
          ))}
        </select>
        <button className="bottone primario piccolo">Aggiungi</button>
        <button type="button" className="bottone piccolo" onClick={() => setAperto(false)}>
          Annulla
        </button>
      </div>
    </form>
  );
}

/** Un piatto in programma aperto per leggerne la ricetta: per chi e per quante porzioni. */
export interface PiattoAperto {
  ricetta: Ricetta;
  porzioni: number;
  /** Chi mangia questo piatto (id dei membri). */
  chi: string[];
  /** Ingredienti tolti dal piatto, per tutti o per qualcuno. */
  senza?: Senza[];
}

/**
 * La ricetta di un piatto in programma (da Oggi o dal Menu), solo da leggere:
 * per le porzioni del pasto e valutata per chi lo mangia. `quando` va in cima, per esempio «Pranzo di oggi».
 */
export function RicettaDelPiatto({ indice, dati, aperta, quando, chiudi }: { indice: Indice; dati: DatiMenu; aperta: PiattoAperto; quando: string; chiudi: () => void }) {
  const inCasa = useInCasa();
  const { membri, vincoli, verifiche } = useCommensali();
  const loro = membri.filter((m) => aperta.chi.includes(m.id));
  const conVincoli = vincoli.some((v) => aperta.chi.includes(v.membro_id));
  const nomi = loro.map((m) => m.nome).join(', ');
  return (
    <SchedaRicetta
      key={`${aperta.ricetta.id}|${aperta.porzioni}`}
      indice={indice}
      ricetta={aperta.ricetta}
      inCasa={inCasa}
      porzioniIniziali={aperta.porzioni}
      valutazione={conVincoli ? valutaFamigliaSenza(indice, aperta.ricetta, loro, vincoli, verifiche, aperta.senza) : null}
      tolti={aperta.senza?.length ? toltiDellaPortata(aperta.senza, dati.persone, new Set(dati.persone.filter((x) => !aperta.chi.includes(x.id)).map((x) => x.id)), aperta.porzioni) : undefined}
      chiudi={chiudi}
      sopra={
        <p className="tenue" style={{ marginTop: 0 }}>
          {quando}
          {nomi && dati.persone.length > 1 ? ` · per ${nomi}` : ''}
        </p>
      }
    />
  );
}
