/** La pagina di un giorno (che non è oggi: oggi ha la sua, `Oggi`), aperta dal Calendario: la raccolta
 * differenziata in cima, poi i pasti come riquadri, con «+ Aggiungi» per i vuoti. Si basta da sé (gestisce
 * da sé il piatto nuovo, la scheda del piatto e gli ospiti). */
import { useState } from 'react';
import { type CategoriaPasto, dataLunga, ospitiDel } from '../../dominio/menu';
import type { CalendarioRaccolta } from '../../dominio/raccolta';
import type { Indice } from '../../dominio/ricette';
import { type DatiMenu } from '../../dati/menu';
import { sigleDi } from '../../ui/Sigla';
import { RaccoltaGiorno } from './RaccoltaGiorno';
import { RiquadroMenu } from './Riquadri';
import { NuovoPiatto } from './NuovoPiatto';
import { SchedaPiatto } from './SchedaPiatto';
import { SchedaOspiti } from './ChiMangia';
import { useVista } from '../../dati/contesto';
import { ConfermaPasto, SegnaMangiato, useConferme } from '../ConfermaPasto';
import { StatoPasto } from '../Oggi';
import { descrivi } from '../../dati/menu';

export function GiornoMenu({
  giorno,
  oggiData,
  indice,
  dati,
  categorie,
  largo,
  raccolta,
}: {
  giorno: string;
  /** La data di oggi: solo per sapere se i pasti ancora vuoti valgono come «da riempire». */
  oggiData: string;
  indice: Indice;
  dati: DatiMenu;
  categorie: CategoriaPasto[];
  largo: boolean;
  raccolta: CalendarioRaccolta;
}) {
  const [nuova, setNuova] = useState<{ data: string; categoria: string; per?: string[] } | null>(null);
  const [aperta, setAperta] = useState<string | null>(null);
  const [ospiti, setOspiti] = useState<{ data: string; categoria: string } | null>(null);
  const vista = useVista();
  const { attive } = useConferme(vista);
  /** Giorno passato: si può confermare (o correggere) ogni piatto, senza limite di giorni. */
  const passato = giorno < oggiData;
  const [segnati, setSegnati] = useState<string[] | null>(null);
  const [daCorreggere, setDaCorreggere] = useState<string | null>(null);
  const sigle = sigleDi(dati.persone);
  const piatti = (categoria: string) => dati.portate.filter((p) => p.data === giorno && p.categoria === categoria);
  const portataAperta = aperta ? dati.portate.find((p) => p.id === aperta) : undefined;
  const daRiempire = categorie.filter((c) => !piatti(c.valore).length).length;
  const ospitiDelGiorno = categorie.map((c) => ({ c, o: ospitiDel(dati.ospiti, giorno, c.valore) })).filter((x) => x.o);
  // Tablet: i pasti in una riga (le merende più strette) e l'ultimo, la cena, largo sotto.
  const colonne = largo
    ? categorie
        .slice(0, -1)
        .map((c) => (c.valore === 'merenda' || c.valore === 'spuntino' ? 'minmax(0, 1fr)' : 'minmax(0, 1.5fr)'))
        .join(' ')
    : undefined;

  return (
    <div className="pagina-giorno">
      <h2 className="titolo-grande" style={{ textTransform: 'capitalize' }}>
        {dataLunga(giorno)}
      </h2>
      {/* Raccolta e pasti da riempire stanno sulla stessa riga: due schede affiancate, con lo stesso stile. */}
      {(raccolta.regole.length > 0 || (daRiempire > 0 && giorno >= oggiData)) && (
        <div className="giorno-info">
          <RaccoltaGiorno giorno={giorno} calendario={raccolta} />
          {daRiempire > 0 && giorno >= oggiData && (
            <section className="scheda oggi-raccolta da-riempire-giorno" aria-label="Pasti da riempire">
              <p style={{ margin: 0 }}>{daRiempire === 1 ? '1 pasto da riempire' : `${daRiempire} pasti da riempire`}</p>
            </section>
          )}
        </div>
      )}
      {ospitiDelGiorno.length > 0 && (
        <div className="riga" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          {ospitiDelGiorno.map(({ c, o }) => (
            <span key={c.valore} className="etichetta ospiti-giorno">
              👥 {o!.adulti + o!.bambini} ospiti a {c.nome.toLowerCase()}
            </span>
          ))}
        </div>
      )}
      {passato && dati.portate.some((p) => p.data === giorno) && (
        <section className="scheda pasti-da-confermare" aria-label="Pasti del giorno da confermare">
          <h3 style={{ marginTop: 0 }}>Com’è andata?</h3>
          <p className="tenue" style={{ marginTop: 0 }}>
            Confermare toglie dalla casa ciò che è stato usato; se avevi sbagliato, puoi correggere.
          </p>
          <ul className="elenco">
            {categorie.flatMap((c) =>
              piatti(c.valore).map((p) => {
                const titolo = descrivi(indice, dati, p).titolo;
                return (
                  <li key={p.id} className="riga" style={{ flexWrap: 'wrap' }}>
                    <span className="cresce">
                      {titolo} <span className="tenue">· {c.nome.toLowerCase()}</span>
                    </span>
                    <StatoPasto titolo={titolo} conferma={attive.get(p.id)} apri={() => setDaCorreggere(p.id)} segna={() => setSegnati([p.id])} />
                  </li>
                );
              }),
            )}
          </ul>
        </section>
      )}
      <div
        className={`riquadri${largo ? ' riquadri-menu-largo' : categorie.length >= 5 ? ' fitto' : ''}`}
        style={colonne && categorie.length > 1 ? { gridTemplateColumns: colonne } : undefined}
      >
        {categorie.map((c) => (
          <RiquadroMenu
            key={c.valore}
            indice={indice}
            dati={dati}
            sigle={sigle}
            data={giorno}
            categoria={c}
            portate={piatti(c.valore)}
            largo={largo}
            apri={setAperta}
            aggiungi={() => setNuova({ data: giorno, categoria: c.valore })}
            apriOspiti={() => setOspiti({ data: giorno, categoria: c.valore })}
          />
        ))}
      </div>

      {nuova && (
        <NuovoPiatto
          indice={indice}
          dati={dati}
          {...nuova}
          chiudi={() => setNuova(null)}
          apriOspiti={() => {
            setOspiti({ data: nuova.data, categoria: nuova.categoria });
            setNuova(null);
          }}
        />
      )}
      {portataAperta && (
        <SchedaPiatto
          indice={indice}
          dati={dati}
          portata={portataAperta}
          chiudi={() => setAperta(null)}
          apriOspiti={() => {
            setOspiti({ data: portataAperta.data, categoria: portataAperta.categoria });
            setAperta(null);
          }}
          apriNuovo={(per) => {
            setNuova({ data: portataAperta.data, categoria: portataAperta.categoria, per });
            setAperta(null);
          }}
        />
      )}
      {segnati && (
        <SegnaMangiato
          indice={indice}
          dati={dati}
          portate={dati.portate.filter((p) => segnati.includes(p.id) && !attive.has(p.id))}
          titolo={(p) => descrivi(indice, dati, p).titolo}
          altro={
            segnati.length === 1
              ? () => {
                  setDaCorreggere(segnati[0]);
                  setSegnati(null);
                }
              : undefined
          }
          chiudi={() => setSegnati(null)}
        />
      )}
      {daCorreggere && dati.portate.some((p) => p.id === daCorreggere) && (
        <ConfermaPasto
          indice={indice}
          dati={dati}
          portata={dati.portate.find((p) => p.id === daCorreggere)!}
          titolo={descrivi(indice, dati, dati.portate.find((p) => p.id === daCorreggere)!).titolo}
          attiva={attive.get(daCorreggere)}
          chiudi={() => setDaCorreggere(null)}
        />
      )}
      {ospiti && <SchedaOspiti dati={dati} {...ospiti} chiudi={() => setOspiti(null)} />}
    </div>
  );
}
