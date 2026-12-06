/**
 * Icone a linea per la navigazione e le azioni: uguali su ogni telefono, a differenza delle emoji.
 * Disegnate su una griglia 24×24, prendono il colore del testo intorno.
 */
const DISEGNI = {
  oggi: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </>
  ),
  menu: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  spesa: (
    <>
      <circle cx="8" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </>
  ),
  casa: (
    <>
      <path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    </>
  ),
  ricette: (
    <>
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </>
  ),
  impostazioni: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  famiglia: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  statistiche: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 16v-4M12 16V8M17 16v-7" />
    </>
  ),
  frigo: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M5 9h14M8.5 5v1.5M8.5 12v3.5" />
    </>
  ),
  freezer: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M5 7.5h14M8.5 4.2v1" />
      <path d="M12 11v8M8.6 13l6.8 4M8.6 17l6.8-4" />
    </>
  ),
  dispensa: (
    <>
      <rect x="3" y="2" width="18" height="20" rx="2" />
      <path d="M12 2v20M3 12h18M9.5 6.5v2M14.5 6.5v2M9.5 15.5v2M14.5 15.5v2" />
    </>
  ),
  scadenze: (
    <>
      <path d="M6 3h12M6 21h12" />
      <path d="M7 3v3.2c0 1.6.8 3 2.1 3.9L12 12l2.9-1.9A4.7 4.7 0 0 0 17 6.2V3M7 21v-3.2c0-1.6.8-3 2.1-3.9L12 12l2.9 1.9c1.3.9 2.1 2.3 2.1 3.9V21" />
    </>
  ),
  spunta: <path d="M20 6 9 17l-5-5" />,
  // Filtri (Ricette, «Aggiungi piatto»): l'imbuto classico, non la rotella delle impostazioni.
  filtri: <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />,
  // Maniglia per trascinare una riga e riordinarla (EditorRicetta: ingredienti, passaggi).
  trascina: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>
  ),
  avanti: <path d="m9 18 6-6-6-6" />,
  indietro: <path d="m15 18-6-6 6-6" />,
  chiudi: <path d="M18 6 6 18M6 6l12 12" />,
  // Esci da schermo intero: quattro angoli tirati verso il centro (come «comprimi» dei lettori video).
  comprimi: (
    <>
      <path d="M6 9H9V6" />
      <path d="M18 9H15V6" />
      <path d="M6 15H9V18" />
      <path d="M18 15H15V18" />
    </>
  ),
  // Raccolta differenziata: una per tipo (src/dominio/raccolta.ts), colorate da IconaRaccolta.
  organico: (
    <>
      <path d="M5 16c0-7 5-12 13-12 1.3 5-1 10-5 13-4 3-8 1-8-1Z" />
      <path d="M6.3 17.3C9 13.5 12.5 10.8 17.3 6.8" />
    </>
  ),
  vetro: <path d="M10 2.5h4v3.1c0 .45.18.87.5 1.18l.7.68c.6.58.9 1.38.9 2.22V19a2.3 2.3 0 0 1-2.3 2.3h-3.6A2.3 2.3 0 0 1 8 19V9.68c0-.84.3-1.64.9-2.22l.7-.68c.32-.31.5-.73.5-1.18V2.5Z" />,
  plastica: (
    <>
      <path d="M9.7 2.5h4.6v2.5c0 .4.16.78.44 1.06l.76.76c.56.56.9 1.33.9 2.13V19a2.3 2.3 0 0 1-2.3 2.3h-4a2.3 2.3 0 0 1-2.3-2.3V8.95c0-.8.34-1.57.9-2.13l.76-.76c.28-.28.44-.66.44-1.06V2.5Z" />
      <path d="M8 11.5h8" />
    </>
  ),
  indifferenziato: (
    <>
      <path d="M5 7h14" />
      <path d="M10 4h4a1 1 0 0 1 1 1v2H9V5a1 1 0 0 1 1-1Z" />
      <path d="M6.5 7l.9 12.3a1.2 1.2 0 0 0 1.2 1.1h6.8a1.2 1.2 0 0 0 1.2-1.1L17.5 7" />
      <path d="M10 10.5v7M14 10.5v7" />
    </>
  ),
  carta: (
    <>
      <path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M15 3v4h4" />
    </>
  ),
  // Pasti standard (src/dominio/menu.ts), colorati da IconaPasto: tazza, piatto, scodella fumante.
  colazione: (
    <>
      <rect x="5" y="9" width="11" height="9" rx="2" />
      <path d="M16 11h1.5a2.5 2.5 0 1 1 0 5H16" />
      <path d="M9 3c0 .9-1 1.2-1 2.1s1 1.2 1 2.1M14 3c0 .9-1 1.2-1 2.1s1 1.2 1 2.1" />
    </>
  ),
  pranzo: (
    <>
      <circle cx="12" cy="13" r="7" />
      <circle cx="12" cy="13" r="3.6" />
      <path d="M12 3v3" />
    </>
  ),
  cena: (
    <>
      <path d="M4 13a8 8 0 0 0 16 0" />
      <path d="M9 17.5h6" />
      <path d="M9 4c0 .9-1 1.2-1 2.1s1 1.2 1 2.1M14 4c0 .9-1 1.2-1 2.1s1 1.2 1 2.1" />
    </>
  ),
};

export type NomeIcona = keyof typeof DISEGNI;

export function Icona({ nome, grandezza = 24 }: { nome: NomeIcona; grandezza?: number }) {
  return (
    <svg
      className="icona-linea"
      width={grandezza}
      height={grandezza}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {DISEGNI[nome]}
    </svg>
  );
}

/** Dov'è un avanzo (o un cibo in casa): frigo, freezer o dispensa, in riga col testo. */
export function IconaLuogo({ luogo, grandezza = 16 }: { luogo: 'frigo' | 'freezer' | 'dispensa'; grandezza?: number }) {
  return (
    <span className={`icona-luogo luogo-${luogo}`} aria-hidden="true">
      <Icona nome={luogo} grandezza={grandezza} />
    </span>
  );
}

/** Un tipo di raccolta differenziata, nel suo colore (src/dominio/raccolta.ts). */
export function IconaRaccolta({
  tipo,
  grandezza = 16,
  titolo,
}: {
  tipo: 'organico' | 'carta' | 'plastica' | 'vetro' | 'indifferenziato';
  grandezza?: number;
  /** Nome del tipo da dare in lettura a chi usa uno screen reader, quando l'icona non ha testo accanto. */
  titolo?: string;
}) {
  return (
    <span className={`icona-raccolta tipo-${tipo}`} role={titolo ? 'img' : undefined} aria-label={titolo} aria-hidden={titolo ? undefined : true}>
      <Icona nome={tipo} grandezza={grandezza} />
    </span>
  );
}

/**
 * Un pasto nella sua intestazione: colazione, pranzo e cena hanno l'icona a linea dello stesso tile della
 * raccolta differenziata; gli altri (spuntino, merenda, pasti creati dalla famiglia) restano con l'emoji scelta.
 */
export function IconaPasto({ valore, emoji, className }: { valore: string; emoji: string; className?: string }) {
  const classi = ['icona-pasto', className].filter(Boolean).join(' ');
  if (valore === 'colazione' || valore === 'pranzo' || valore === 'cena') {
    return (
      <span className={`${classi} tipo-${valore}`} aria-hidden="true">
        <Icona nome={valore} />
      </span>
    );
  }
  return (
    <span className={className} aria-hidden="true">
      {emoji}
    </span>
  );
}
