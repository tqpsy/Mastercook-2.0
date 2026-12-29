import { type ReactNode, useMemo, useState } from 'react';
import { IconaCibo } from '../ui/IconaCibo';
import { iconaIngrediente } from '../dominio/iconeCibo';
import { useFamiglia, useVista, type Vista } from '../dati/contesto';
import { avanziDi, type ConfermaPasto as Conferma, confermeAttive, type Consumo, type EsitoPasto, giorniAvanzo, NOME_ESITO, porzioniPortata, previstoPortata } from '../dominio/consumi';
import type { PortataMenu } from '../dominio/menu';
import { iconaRicetta, type Indice, normalizza, numeroONull, type Ricetta } from '../dominio/ricette';
import { oggi, piuGiorni } from '../dominio/scadenze';
import { formatta, formattaGiorno, leggiNumero } from '../dominio/unita';
import { Foglio } from '../ui/Foglio';
import { ConsiglioRipiano } from '../ui/Frigo';
import { ripianoPer } from '../dominio/cucinato';
import { usePronti } from './Cucinato';
import { AggiornaAOcchio } from '../ui/AggiornaAOcchio';
import type { DatiMenu } from '../dati/menu';
import { useIcone } from './Ricette';
import { useLotti } from '../dati/lotti';
import { useModiConteggio } from '../dati/modi';
import { cambiaInCasa, dopoPasto, type LottoPasto, type RigaDopoPasto } from '../dominio/dopoPasto';
import { VistaStatoCasa } from '../ui/ConfezioneLivello';


/** Le conferme dei pasti e le righe di consumo, come le vede l'app. */
export function useConferme(vista: Vista) {
  const { conferma_pasto, consumo_riga } = vista.righe;
  return useMemo(() => {
    const conferme = (conferma_pasto ?? [])
      .filter((c) => !c.eliminato_il)
      .map((c) => ({ ...(c as unknown as Conferma), porzioni: numeroONull(c.porzioni), revisione: Number(c.revisione) }));
    const righe = (consumo_riga ?? [])
      .filter((c) => !c.eliminato_il)
      .map((c) => ({
        conferma_id: String(c.conferma_id),
        ingrediente_id: String(c.ingrediente_id),
        unita: c.unita as Consumo['unita'],
        prevista: numeroONull(c.quantita_prevista),
        usata: Number(c.quantita_usata),
      }));
    return { conferme, righe, attive: confermeAttive(conferme) };
  }, [conferma_pasto, consumo_riga]);
}

/**
 * L'avanzo da mettere in casa: in frigo con la data stimata dalla regola dei cotti, se c'è; altrimenti da scrivere.
 * Il tempo in frigo parte da quando l'avanzo si segna e si mette via (`messoIl`, oggi), non dal giorno del pasto.
 */
export function lottoAvanzo(nome: string, quantita: number, luogo: 'frigo' | 'freezer', giorni: number | null, messoIl = oggi()) {
  const stimata = luogo === 'frigo' && giorni !== null;
  return {
    lotto_id: crypto.randomUUID(),
    nome: nome.slice(0, 120) || 'Avanzo',
    quantita,
    luogo,
    data_acquisto: messoIl,
    ...(stimata
      ? { tipo_data: 'stimata', data_limite: piuGiorni(messoIl, giorni), fonte_data: 'app', calcolata_il: new Date().toISOString(), affidabilita: 'bassa' }
      : { tipo_data: 'sconosciuta' }),
  };
}

export const testoNumero = (n: number) => String(n).replace('.', ',');

/** Quante porzioni: − e + di una porzione, oppure si scrive (anche mezze, «1,5»). `grande`: al centro del foglio. */
export function PorzioniAvanzate({
  valore,
  cambia,
  piatto,
  nome = 'Porzioni avanzate',
  grande,
}: {
  valore: string;
  cambia: (v: string) => void;
  piatto?: string;
  nome?: string;
  grande?: boolean;
}) {
  const di = piatto ? `: ${piatto}` : '';
  const etichetta = `${nome}${di}`;
  const n = leggiNumero(valore) ?? 0;
  const passo = (d: number) => cambia(testoNumero(Math.max(0, Math.round((n + d) * 2) / 2)));
  return (
    <span className={`porzioni-contatore${grande ? ' grande' : ''}`}>
      <button type="button" className="bottone tondo" aria-label={`Una porzione in meno${di}`} disabled={n <= 0} onClick={() => passo(-1)}>
        −
      </button>
      <input className="dato" inputMode="decimal" aria-label={etichetta} value={valore} onChange={(e) => cambia(e.target.value)} onFocus={(e) => e.target.select()} />
      <button type="button" className="bottone tondo piu" aria-label={`Una porzione in più${di}`} onClick={() => passo(1)}>
        +
      </button>
    </span>
  );
}

/** Frigo o freezer: due riquadri grandi, con sotto fino a quando si tiene. */
export function SceltaLuogo({
  luogo,
  cambia,
  frigo,
  freezer,
  consigliato,
  etichetta = 'Dove va l’avanzo',
}: {
  luogo: 'frigo' | 'freezer';
  cambia: (l: 'frigo' | 'freezer') => void;
  frigo?: string;
  freezer?: string;
  consigliato?: 'frigo' | 'freezer';
  etichetta?: string;
}) {
  const voci = [
    { id: 'frigo', icona: '🧊', nome: 'In frigo', dettaglio: frigo },
    { id: 'freezer', icona: '❄️', nome: 'In freezer', dettaglio: freezer ?? 'fino a 3 mesi' },
  ] as const;
  return (
    <div className="scelta-luogo" role="radiogroup" aria-label={etichetta}>
      {voci.map((v) => (
        <button key={v.id} type="button" role="radio" aria-checked={luogo === v.id} aria-pressed={luogo === v.id} aria-label={v.nome} onClick={() => cambia(v.id)}>
          <span className="icona-luogo" aria-hidden>
            {v.icona}
          </span>
          <span className="nome-luogo">{v.nome}</span>
          {v.dettaglio && <span className="dettaglio-luogo">{v.dettaglio}</span>}
          {consigliato === v.id && <span className="consigliato">Consigliato</span>}
        </button>
      ))}
    </div>
  );
}

/** Il piatto in testa a un foglio: icona nel tondo, nome e una riga sotto. */
export function TestaPiatto({ icona, titolo, sotto }: { icona?: string; titolo: string; sotto?: ReactNode }) {
  return (
    <div className="testa-piatto">
      <span className="tondo-piatto" aria-hidden>
        <IconaCibo valore={icona ?? '🍽️'} />
      </span>
      <span className="cresce">
        <strong>{titolo}</strong>
        {sotto && <span className="tenue piccolo">{sotto}</span>}
      </span>
    </div>
  );
}

/** La regola di conservazione dei cotti di una ricetta, se ce l'ha. */
const regolaDi = (indice: Indice, ricettaId: string | null | undefined) => {
  const c = ricettaId ? indice.perId.get(ricettaId)?.conservazione : undefined;
  return c ? indice.catalogo.regole_cotti.find((r) => r.id === c) : undefined;
};

const STIMA = (giorni: number) => `da mangiare entro ${giorni === 1 ? 'domani' : `${giorni} giorni`} (stima, controlla sempre)`;

/** L'icona di un piatto del menu: la ricetta (con l'icona scelta dalla famiglia) o l'avanzo del piatto di prima. */
function iconaPortata(indice: Indice, icone: Map<string, string>, p: PortataMenu, tutte: PortataMenu[]) {
  const id = p.ricetta_id ?? (p.avanzo_di ? tutte.find((x) => x.id === p.avanzo_di)?.ricetta_id : null);
  const r = id ? indice.perId.get(id) : undefined;
  return r ? iconaRicetta(indice, r, icone.get(r.id)) : '🍽️';
}

/**
 * «✓ Mangiato»: prima di confermare chiede se è avanzato qualcosa e quante porzioni, piatto per piatto.
 * Gli avanzi vanno in Casa (e in «Da usare presto»). Se il piatto durava più giorni, propone le porzioni messe
 * nel menu dei giorni dopo; con 0 non resta niente in casa. Si conferma tutto «come previsto».
 */
export function SegnaMangiato({
  indice,
  dati,
  portate,
  titolo,
  altro,
  chiudi,
}: {
  indice: Indice;
  dati: DatiMenu;
  portate: PortataMenu[];
  titolo: (p: PortataMenu) => string;
  /** Per un piatto solo: apre le altre domande (quantità diverse, altro piatto, saltato). */
  altro?: (esito: EsitoPasto) => void;
  chiudi: () => void;
}) {
  const { esegui } = useFamiglia();
  const pronti = usePronti();
  const icone = useIcone();
  const piatti = useMemo(
    () =>
      portate.map((p) => {
        const pronto = pronti.get(p.id);
        // Cucinato in anticipo: avanza quel che resta del piatto pronto dopo questo pasto.
        const perDopo = pronto
          ? Math.max(0, pronto.quantita - porzioniPortata(p, dati.persone, dati.eccezioni, dati.ospiti))
          : avanziDi(p, dati.portate).reduce((t, a) => t + porzioniPortata(a, dati.persone, dati.eccezioni, dati.ospiti), 0);
        const origine = p.avanzo_di ? dati.portate.find((x) => x.id === p.avanzo_di) : undefined;
        const ricettaId = p.ricetta_id ?? origine?.ricetta_id;
        return {
          p,
          titolo: titolo(p),
          icona: iconaPortata(indice, icone, p, dati.portate),
          mangiano: porzioniPortata(p, dati.persone, dati.eccezioni, dati.ospiti),
          perDopo,
          pronto,
          giorni: giorniAvanzo(ricettaId ? indice.perId.get(ricettaId) : null, indice.catalogo.regole_cotti),
          ripiano: ripianoPer(regolaDi(indice, ricettaId)),
        };
      }),
    [portate, dati, indice, titolo, pronti, icone],
  );
  const [quante, setQuante] = useState<Record<string, string>>(() => Object.fromEntries(piatti.map((x) => [x.p.id, testoNumero(Math.round(x.perDopo * 2) / 2)])));
  // Cosa cambia in casa: i consumi di ogni piatto si tolgono dai lotti, uno dopo l'altro. Un ingrediente si può togliere dal conto.
  const lotti = useLotti();
  const modi = useModiConteggio();
  const [nonUsati, setNonUsati] = useState<Set<string>>(new Set());
  const conti = useMemo(() => {
    let attuali: LottoPasto[] = lotti;
    const risultati: { id: string; righe: RigaDopoPasto[]; tutte: RigaDopoPasto[]; conto: boolean }[] = [];
    for (const x of piatti) {
      if (x.pronto || x.p.avanzo_di) {
        risultati.push({ id: x.p.id, righe: [], tutte: [], conto: false });
        continue;
      }
      const previsto = previstoPortata(indice, x.p, dati.persone, dati.eccezioni, dati.portate, dati.ospiti);
      const tutte = dopoPasto(previsto, attuali, indice, modi).righe;
      const usati = previsto.filter((c) => !nonUsati.has(`${c.ingrediente_id}|${c.unita}`));
      const esito = dopoPasto(usati, attuali, indice, modi);
      attuali = esito.lottiDopo;
      risultati.push({ id: x.p.id, righe: esito.righe, tutte, conto: previsto.length > 0 });
    }
    return risultati;
  }, [piatti, lotti, modi, indice, dati, nonUsati]);
  const daMostrare = useMemo(() => {
    const m = new Map<string, RigaDopoPasto>();
    for (const c of conti) for (const r of c.tutte) if (!m.has(`${r.ingrediente_id}|${r.unita}`)) m.set(`${r.ingrediente_id}|${r.unita}`, r);
    return [...m].filter(([, r]) => cambiaInCasa(r) || r.mancante > 0);
  }, [conti]);
  // Ogni piatto il suo posto: la lasagna in frigo, il dolce in freezer.
  const [luoghi, setLuoghi] = useState<Record<string, 'frigo' | 'freezer'>>({});
  const [errore, setErrore] = useState<string | null>(null);
  const valori = piatti.map((x) => ({ ...x, q: leggiNumero(quante[x.p.id] ?? ''), luogo: luoghi[x.p.id] ?? ('frigo' as const) }));
  const totale = valori.reduce((t, x) => t + (x.q && x.q > 0 ? x.q : 0), 0);
  const uno = valori.length === 1;

  async function conferma() {
    const sbagliato = valori.find((x) => x.q === null || x.q < 0);
    if (sbagliato) return setErrore(`Scrivi quante porzioni di ${sbagliato.titolo} sono avanzate (anche 0).`);
    for (const x of valori) {
      await esegui('conferma_pasto', {
        id: crypto.randomUUID(),
        portata_id: x.p.id,
        esito: 'come_previsto',
        // Le quantità come si vedono in casa: pezzi interi a pezzi, il peso esatto a confezione; senza conto, come previsto.
        ...(conti.find((c) => c.id === x.p.id)?.conto ? { righe: conti.find((c) => c.id === x.p.id)!.righe.map((r) => ({ ingrediente_id: r.ingrediente_id, unita: r.unita, quantita: r.usata })) } : {}),
        // Sempre detto: 0 vuol dire finito tutto, anche per un piatto che durava più giorni.
        avanzi: x.q! > 0 ? [lottoAvanzo(x.titolo, x.q!, x.luogo, x.giorni)] : [],
      });
    }
    chiudi();
  }

  const nota = (x: (typeof valori)[number]) =>
    x.pronto
      ? `🍳 Cucinato: in ${x.pronto.luogo} ce ne sono ${testoNumero(x.pronto.quantita)}`
      : x.perDopo > 0
        ? `Nel menu dei giorni dopo ne avete messe ${testoNumero(x.perDopo)}`
        : `${testoNumero(x.mangiano)} ${x.mangiano === 1 ? 'porzione' : 'porzioni'} a tavola`;
  return (
    <Foglio titolo="È avanzato qualcosa?" chiudi={chiudi}>
      <ul className={`avanzi-mangiato${uno ? ' uno' : ''}`} aria-label="Porzioni avanzate">
        {valori.map((x) => (
          <li key={x.p.id}>
            <div className="riga-piatto">
              <TestaPiatto icona={x.icona} titolo={x.titolo} sotto={nota(x)} />
              {!uno && <PorzioniAvanzate piatto={x.titolo} valore={quante[x.p.id] ?? ''} cambia={(v) => setQuante({ ...quante, [x.p.id]: v })} />}
            </div>
            {uno && (
              <div className="porzioni-blocco">
                <PorzioniAvanzate grande piatto={x.titolo} valore={quante[x.p.id] ?? ''} cambia={(v) => setQuante({ ...quante, [x.p.id]: v })} />
                <span className="tenue piccolo">{x.q ? (x.q === 1 ? 'porzione avanzata' : 'porzioni avanzate') : 'finito tutto'}</span>
              </div>
            )}
            {!!x.q && x.q > 0 && (
              <div className="dove-avanzo">
                <span className="tenue piccolo">{uno ? 'Dove le metti?' : `Dove metti ${x.titolo}?`}</span>
                <SceltaLuogo
                  etichetta={`Dove va l’avanzo: ${x.titolo}`}
                  luogo={x.luogo}
                  cambia={(l) => setLuoghi({ ...luoghi, [x.p.id]: l })}
                  frigo={x.giorni !== null ? `entro ${formattaGiorno(piuGiorni(oggi(), x.giorni))}` : 'data da scrivere'}
                />
                <p className="tenue piccolo" style={{ margin: 0 }}>
                  {x.luogo === 'frigo' && x.giorni !== null ? `In frigo: ${STIMA(x.giorni)}.` : 'La data per consumarlo la puoi scrivere in Casa.'}
                </p>
                {x.luogo === 'frigo' && <ConsiglioRipiano ripiano={x.ripiano} compatto={!uno} />}
              </div>
            )}
          </li>
        ))}
      </ul>
      {totale > 0 && <p className="tenue piccolo">Gli avanzi li trovi in Casa, tra le cose da usare presto.</p>}
      {daMostrare.length > 0 && (
        <section className="dopo-pasto" aria-label="Cosa cambia in casa">
          <span className="tenue piccolo">In casa cambia così. Se un ingrediente non l’hai usato, toccalo.</span>
          <ul className="elenco">
            {daMostrare.map(([chiaveRiga, r]) => {
              const no = nonUsati.has(chiaveRiga);
              return (
                <li key={chiaveRiga}>
                  <button
                    type="button"
                    className="voce"
                    aria-pressed={no}
                    aria-label={`${indice.nome(r.ingrediente_id)}: ${no ? 'non usato, tocca per toglierlo di nuovo' : 'tocca se non l’hai usato'}`}
                    onClick={() => setNonUsati((n) => { const y = new Set(n); if (y.has(chiaveRiga)) y.delete(chiaveRiga); else y.add(chiaveRiga); return y; })}
                  >
                    <span className="cresce" style={no ? { textDecoration: 'line-through' } : undefined}>
                      <strong>{indice.nome(r.ingrediente_id)}</strong>
                      {r.mancante > 0 && !no && <span className="tenue piccolo" style={{ display: 'block' }}>in casa non c’è abbastanza: da comprare</span>}
                      {no && <span className="tenue piccolo" style={{ display: 'block' }}>non usato</span>}
                    </span>
                    <VistaStatoCasa stato={r.prima} />
                    <span aria-hidden>→</span>
                    <VistaStatoCasa stato={no ? r.prima : r.dopo} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <AggiornaAOcchio
        indice={indice}
        ingredienti={valori.flatMap((x) => (x.p.avanzo_di || x.pronto ? [] : ((x.p.ricetta_id && indice.perId.get(x.p.ricetta_id)?.ingredienti) || []).map((g) => g.ingrediente_id)))}
      />
      {errore && (
        <div className="avviso errore" role="alert">
          {errore}
        </div>
      )}
      <button className="bottone primario pieno grande" onClick={conferma}>
        {totale > 0 ? `✓ Mangiato · ${testoNumero(totale)} ${totale === 1 ? 'porzione avanzata' : 'porzioni avanzate'}` : '✓ Mangiato, niente avanzi'}
      </button>
      {altro && (
        <div className="non-previsto">
          <span className="tenue piccolo">Non è andata così?</span>
          <div className="riga" role="group" aria-label="Non è andata così?">
            {ESITI.filter((e) => e.id !== 'come_previsto' && !(valori[0]?.pronto && e.id === 'quantita_diverse')).map((e) => (
              <button key={e.id} type="button" className="bottone piccolo" onClick={() => altro(e.id)}>
                {e.nome}
              </button>
            ))}
          </div>
        </div>
      )}
    </Foglio>
  );
}

const ESITI: { id: EsitoPasto; nome: string; spiega: string }[] = [
  { id: 'come_previsto', nome: 'Come previsto', spiega: 'Tolgo dalla casa quello che prevedeva il menu.' },
  { id: 'quantita_diverse', nome: 'Quantità diverse', spiega: 'Scrivi quanto hai usato di ogni ingrediente.' },
  { id: 'altro_piatto', nome: 'Altro piatto', spiega: 'Il menu resta com’era; tolgo quello che hai mangiato davvero.' },
  { id: 'saltato', nome: 'Saltato', spiega: 'Non tolgo niente dalla casa.' },
];

/**
 * Com'è andato il pasto: le domande di R-CON-1 (preparato? come previsto? altro piatto? quantità diverse?
 * avanzi? saltato?). Con una conferma già fatta è una correzione: il database sposta solo la differenza.
 */
export function ConfermaPasto({
  indice,
  dati,
  portata,
  titolo,
  attiva,
  esitoIniziale,
  chiudi,
}: {
  indice: Indice;
  dati: DatiMenu;
  portata: PortataMenu;
  titolo: string;
  attiva?: Conferma;
  /** Arrivando da «Non è andata così?»: la risposta già scelta. */
  esitoIniziale?: EsitoPasto;
  chiudi: () => void;
}) {
  const { esegui } = useFamiglia();
  const vista = useVista();
  const { righe: consumi, conferme } = useConferme(vista);
  // In una correzione: le porzioni avanzate segnate prima (anche quelle già mangiate da allora).
  // In una correzione l'avanzo era già in frigo: il suo tempo parte da quando era stato messo via la prima volta.
  const messoIlPrima = useMemo(() => {
    if (!attiva) return undefined;
    const diQuesta = new Set(conferme.filter((c) => c.portata_id === portata.id).map((c) => c.id));
    const date = (vista.righe.lotto ?? [])
      .filter((l) => l.origine === 'avanzo' && diQuesta.has(String(l.conferma_id)) && !l.eliminato_il && l.data_acquisto)
      .map((l) => String(l.data_acquisto).slice(0, 10))
      .sort();
    return date[0];
  }, [attiva, conferme, portata.id, vista.righe.lotto]);
  const avanzatePrima = useMemo(() => {
    if (!attiva) return 0;
    const diQuesta = new Set(conferme.filter((c) => c.portata_id === portata.id).map((c) => c.id));
    const lotti = (vista.righe.lotto ?? []).filter((l) => l.origine === 'avanzo' && diQuesta.has(String(l.conferma_id)) && !l.eliminato_il);
    const ids = new Set(lotti.map((l) => l.id));
    const restano = lotti.filter((l) => !l.chiuso_il).reduce((t, l) => t + Number(l.quantita), 0);
    const mangiate = (vista.righe.movimento ?? [])
      .filter((m) => ids.has(m.lotto_id as string) && m.causale !== 'carico' && m.causale !== 'annullo')
      .reduce((t, m) => t - Number(m.variazione), 0);
    return Math.max(0, Math.round((restano + mangiate) * 2) / 2);
  }, [attiva, conferme, portata.id, vista.righe.lotto, vista.righe.movimento]);
  const previsto = useMemo(() => previstoPortata(indice, portata, dati.persone, dati.eccezioni, dati.portate, dati.ospiti), [indice, portata, dati]);
  // Porzioni messe nel menu dei giorni dopo (piatto che dura più giorni): sono l'avanzo atteso.
  const pronto = usePronti().get(portata.id);
  const perDopo = pronto
    ? Math.max(0, pronto.quantita - porzioniPortata(portata, dati.persone, dati.eccezioni, dati.ospiti))
    : avanziDi(portata, dati.portate).reduce((t, a) => t + porzioniPortata(a, dati.persone, dati.eccezioni, dati.ospiti), 0);
  const usatePrima = attiva ? consumi.filter((c) => c.conferma_id === attiva.id) : [];
  const [esito, setEsito] = useState<EsitoPasto>(attiva?.esito ?? esitoIniziale ?? 'come_previsto');
  const [quantita, setQuantita] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      previsto.map((c) => {
        const prima = usatePrima.find((u) => u.ingrediente_id === c.ingrediente_id && u.unita === c.unita);
        return [`${c.ingrediente_id}|${c.unita}`, String(prima ? prima.usata : c.quantita).replace('.', ',')];
      }),
    ),
  );
  const [cerca, setCerca] = useState('');
  const [ricetta, setRicetta] = useState<Ricetta | null>(attiva?.ricetta_id ? (indice.perId.get(attiva.ricetta_id) ?? null) : null);
  const [testo, setTesto] = useState(attiva?.testo ?? '');
  const [porzioni, setPorzioni] = useState(String(attiva?.porzioni ?? portata.porzioni ?? (previsto.length ? '' : 1)).replace('.', ','));
  const [porzioniAvanzo, setPorzioniAvanzo] = useState(testoNumero(attiva ? (pronto ? pronto.quantita : avanzatePrima) : Math.round(perDopo * 2) / 2));
  /** In una correzione gli avanzi cambiano solo se si toccano. */
  const [avanziToccati, setAvanziToccati] = useState(!attiva);
  const [luogoAvanzo, setLuogoAvanzo] = useState<'frigo' | 'freezer'>('frigo');
  const [nota, setNota] = useState(attiva?.nota ?? '');
  const [errore, setErrore] = useState<string | null>(null);

  const trovate = cerca.trim()
    ? indice.ricette.filter((r) => !r.archiviata && normalizza(r.titolo).includes(normalizza(cerca))).slice(0, 6)
    : [];
  const piatto = esito === 'altro_piatto' ? (ricetta?.titolo ?? testo.trim()) : titolo;
  const ricettaAvanzo = esito === 'altro_piatto' ? ricetta : portata.ricetta_id ? indice.perId.get(portata.ricetta_id) : null;
  const giorni = giorniAvanzo(ricettaAvanzo, indice.catalogo.regole_cotti);

  async function salva() {
    const d: Record<string, unknown> = { id: crypto.randomUUID(), portata_id: portata.id, esito, nota: nota.trim() || null };
    if (attiva) d.revisione_attesa = attiva.revisione;
    if (esito === 'quantita_diverse') {
      const righe = [];
      for (const c of previsto) {
        const q = leggiNumero(quantita[`${c.ingrediente_id}|${c.unita}`] ?? '');
        if (q === null || q < 0) return setErrore(`Scrivi quanto ${indice.nome(c.ingrediente_id)} hai usato (anche 0).`);
        righe.push({ ingrediente_id: c.ingrediente_id, unita: c.unita, quantita: q });
      }
      d.righe = righe;
    }
    if (esito === 'altro_piatto') {
      if (!ricetta && !testo.trim()) return setErrore('Scegli una ricetta o scrivi cosa avete mangiato.');
      if (ricetta) {
        const p = leggiNumero(porzioni);
        if (p === null || p <= 0) return setErrore('Scrivi quante porzioni.');
        Object.assign(d, { ricetta_id: ricetta.id, porzioni: p });
      } else d.testo = testo.trim();
    }
    const q = leggiNumero(porzioniAvanzo);
    if (esito !== 'saltato' && avanziToccati) {
      if (q === null || q < 0) return setErrore('Scrivi quante porzioni sono avanzate (anche 0).');
      // Sempre detto: 0 vuol dire finito tutto (anche per un piatto che durava più giorni).
      d.avanzi = q > 0 ? [lottoAvanzo(piatto, q, luogoAvanzo, giorni, messoIlPrima)] : [];
    }
    await esegui('conferma_pasto', d);
    chiudi();
  }

  return (
    <Foglio titolo={attiva ? 'Correggi il pasto' : 'Com’è andato il pasto?'} chiudi={chiudi}>
      <p className="tenue" style={{ marginTop: 0 }}>
        {titolo} · {formattaGiorno(portata.data)}
        {attiva && ` · ora: ${NOME_ESITO[attiva.esito].toLowerCase()}`}
      </p>
      <div className="scelte" role="radiogroup" aria-label="Com’è andata">
        {ESITI.filter((e) => !(pronto && e.id === 'quantita_diverse')).map((e) => (
          <button key={e.id} role="radio" aria-checked={esito === e.id} aria-pressed={esito === e.id} onClick={() => setEsito(e.id)}>
            {e.nome}
          </button>
        ))}
      </div>
      <p className="tenue">{ESITI.find((e) => e.id === esito)?.spiega}</p>

      {pronto && esito === 'come_previsto' ? (
        <p className="tenue">🍳 Cucinato in anticipo: gli ingredienti sono già stati tolti dalla casa.</p>
      ) : (esito === 'come_previsto' || esito === 'quantita_diverse') &&
        (previsto.length === 0 ? (
          <p className="tenue">Questo piatto non ha ingredienti da togliere dalla casa.</p>
        ) : (
          <ul className="elenco" aria-label="Ingredienti">
            {previsto.map((c) => {
              const k = `${c.ingrediente_id}|${c.unita}`;
              const nome = indice.nome(c.ingrediente_id);
              return (
                <li key={k} className="riga spazio">
                  <span>
                    <IconaCibo valore={iconaIngrediente(indice.ingrediente(c.ingrediente_id))} /> {nome}
                  </span>
                  {esito === 'quantita_diverse' ? (
                    <label className="riga">
                      <input
                        className="dato"
                        inputMode="decimal"
                        aria-label={`Quanto ${nome} hai usato`}
                        value={quantita[k] ?? ''}
                        onChange={(e) => setQuantita({ ...quantita, [k]: e.target.value })}
                        style={{ width: 80 }}
                      />
                      <span>{c.unita}</span>
                      <span className="tenue">(previsti {formatta({ valore: c.quantita, unita: c.unita })})</span>
                    </label>
                  ) : (
                    <span className="tenue">{formatta({ valore: c.quantita, unita: c.unita })}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ))}

      {esito === 'altro_piatto' &&
        (ricetta ? (
          <div className="riga" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <button className="bottone piccolo" onClick={() => setRicetta(null)} aria-label={`Cambia ricetta: ${ricetta.titolo}`}>
              {ricetta.titolo}
            </button>
            <label className="campo">
              <span>Porzioni</span>
              <input inputMode="decimal" value={porzioni} onChange={(e) => setPorzioni(e.target.value)} style={{ width: 80 }} />
            </label>
          </div>
        ) : (
          <>
            <label className="campo">
              <span>Cosa avete mangiato?</span>
              <input
                value={cerca}
                onChange={(e) => {
                  setCerca(e.target.value);
                  setTesto(e.target.value);
                }}
                placeholder="Cerca una ricetta o scrivi (es. pizza fuori)"
                maxLength={120}
              />
            </label>
            {trovate.length > 0 && (
              <ul className="elenco risultati" aria-label="Ricette trovate">
                {trovate.map((r) => (
                  <li key={r.id}>
                    <button className="voce" onClick={() => setRicetta(r)}>
                      {r.titolo}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ))}

      {esito !== 'saltato' && (
        <div className="campo">
          <div className="riga spazio" style={{ flexWrap: 'wrap' }}>
            <span>Porzioni avanzate</span>
            <PorzioniAvanzate
              valore={porzioniAvanzo}
              cambia={(v) => {
                setPorzioniAvanzo(v);
                setAvanziToccati(true);
              }}
            />
          </div>
          {pronto ? (
            <p className="tenue" style={{ margin: '4px 0 0' }}>
              🍳 Cucinato: in {pronto.luogo} ce ne sono {testoNumero(pronto.quantita)}.
            </p>
          ) : (
            perDopo > 0 && (
              <p className="tenue" style={{ margin: '4px 0 0' }}>
                Nel menu dei giorni dopo ne avete messe {testoNumero(perDopo)}.
              </p>
            )
          )}
          {avanziToccati && (leggiNumero(porzioniAvanzo) ?? 0) > 0 && (
            <div style={{ marginTop: 8 }}>
              <SceltaLuogo luogo={luogoAvanzo} cambia={setLuogoAvanzo} />
              <p className="tenue" style={{ margin: '4px 0 0' }}>
                {luogoAvanzo === 'frigo' && giorni !== null ? `In frigo: ${STIMA(giorni)}.` : 'La data per consumarlo la puoi scrivere in Casa.'}
              </p>
              {luogoAvanzo === 'frigo' && <ConsiglioRipiano ripiano={ripianoPer(regolaDi(indice, ricettaAvanzo?.id))} />}
            </div>
          )}
        </div>
      )}

      <label className="campo">
        <span>Nota (facoltativa)</span>
        <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} />
      </label>
      {errore && (
        <div className="avviso errore" role="alert">
          {errore}
        </div>
      )}
      <button className="bottone primario pieno" onClick={salva}>
        {attiva ? 'Salva la correzione' : 'Conferma'}
      </button>
    </Foglio>
  );
}
