/** La memoria delle correzioni sullo scontrino: «questo testo → questo ingrediente», consultata prima di indovinare. */
import { useMemo } from 'react';
import { useVista } from './contesto';

/** Chiave (le parole della descrizione, da `chiaveMemoria`) → ingrediente_id, per la famiglia. */
export function useMemoriaScontrini(): Map<string, string> {
  const vista = useVista();
  const righe = vista.righe.descrizione_nota;
  return useMemo(() => new Map((righe ?? []).filter((r) => !r.eliminato_il).map((r) => [String(r.chiave), String(r.ingrediente_id)])), [righe]);
}
