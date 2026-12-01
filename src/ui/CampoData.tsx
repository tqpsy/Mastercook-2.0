import { useRef, useState } from 'react';

function soloCifre(testo: string) {
  return testo.replace(/\D/g, '').slice(0, 2);
}

interface StatoCampoData {
  gg: string;
  mm: string;
  aa: string;
  valore: string;
}

function daValore(valore: string): StatoCampoData {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valore);
  return { gg: m?.[3] ?? '', mm: m?.[2] ?? '', aa: m ? m[1].slice(2) : '', valore };
}

/**
 * Data scritta a mano con 3 caselle a 2 cifre (giorno, mese, anno): niente calendario, così sul telefono
 * si apre subito il tastierino numerico invece della tastiera. L'anno a 2 cifre è sempre 20xx.
 */
export function CampoData({ value, cambia, autoFocus }: { value: string; cambia: (v: string) => void; autoFocus?: boolean }) {
  const [stato, setStato] = useState(() => daValore(value));
  // Se `value` cambia da fuori (es. la foto della data letta con FotoData), si risincronizzano le 3 caselle.
  if (value !== stato.valore) setStato(daValore(value));
  const meseRef = useRef<HTMLInputElement>(null);
  const annoRef = useRef<HTMLInputElement>(null);

  function cambiato(campo: 'gg' | 'mm' | 'aa', testo: string) {
    const v = soloCifre(testo);
    const gg = campo === 'gg' ? v : stato.gg;
    const mm = campo === 'mm' ? v : stato.mm;
    const aa = campo === 'aa' ? v : stato.aa;
    const valore = gg.length === 2 && mm.length === 2 && aa.length === 2 ? `20${aa}-${mm}-${gg}` : '';
    setStato({ gg, mm, aa, valore });
    cambia(valore);
    if (campo === 'gg' && v.length === 2) meseRef.current?.focus();
    if (campo === 'mm' && v.length === 2) annoRef.current?.focus();
  }

  return (
    <span className="riga campo-data">
      <input
        className="dato"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        placeholder="GG"
        aria-label="Giorno"
        value={stato.gg}
        autoFocus={autoFocus}
        onChange={(e) => cambiato('gg', e.target.value)}
        onFocus={(e) => e.target.select()}
      />
      <span aria-hidden>/</span>
      <input
        className="dato"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        placeholder="MM"
        aria-label="Mese"
        value={stato.mm}
        ref={meseRef}
        onChange={(e) => cambiato('mm', e.target.value)}
        onFocus={(e) => e.target.select()}
      />
      <span aria-hidden>/</span>
      <input
        className="dato"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        placeholder="AA"
        aria-label="Anno"
        value={stato.aa}
        ref={annoRef}
        onChange={(e) => cambiato('aa', e.target.value)}
        onFocus={(e) => e.target.select()}
      />
    </span>
  );
}
