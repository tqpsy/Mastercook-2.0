/**
 * Il formato di una confezione che la famiglia ha già comprato («500 g» di pasta, «125 g» di mozzarella): serve a non
 * chiedere la misura a ogni scontrino e a dire la spesa in confezioni. Si ricorda da ciò che c'è stato in casa (anche i
 * lotti finiti) e dai codici a barre salvati; non si inventa mai: senza formato noto, si dice solo quanti pezzi.
 */
import { confezioniDaComprare } from './scaricoConfezioni';
import type { UnitaBase } from './unita';

export interface Formato {
  quantita: number;
  unita: UnitaBase;
}

export type FormatiNoti = ReadonlyMap<string, Formato>;

export interface FonteFormato {
  ingrediente_id: string;
  confezione?: number | null;
  quantita?: number | null;
  unita?: UnitaBase | null;
}

/**
 * Per ogni ingrediente l'ultimo formato noto. `lotti` in ordine di arrivo (il più recente per ultimo), anche i lotti
 * chiusi; `prodotti` (codici a barre) valgono solo dove i lotti non dicono niente.
 */
export function formatiNoti(lotti: readonly FonteFormato[], prodotti: readonly FonteFormato[] = []): FormatiNoti {
  const m = new Map<string, Formato>();
  for (const p of prodotti) if (p.quantita && p.quantita > 0 && p.unita && p.unita !== 'pz') m.set(p.ingrediente_id, { quantita: p.quantita, unita: p.unita });
  for (const l of lotti) if (l.confezione && l.confezione > 0 && l.unita && l.unita !== 'pz') m.set(l.ingrediente_id, { quantita: l.confezione, unita: l.unita });
  return m;
}

/** «2 confezioni da 500 g», «1 confezione»: la spesa come si compra. */
export const descriviConfezioni = (n: number, formato?: Formato | null): string => `${n} ${n === 1 ? 'confezione' : 'confezioni'}${formato ? ` da ${formato.quantita} ${formato.unita}` : ''}`;

/**
 * Quante confezioni comprare per una voce della spesa, se si può dire: la voce è in grammi o ml, il prodotto si conta a
 * confezioni e se ne conosce il formato. Altrimenti `null`, e la voce resta com'è (grammi o pezzi).
 */
export function confezioniPerVoce(quantita: number | null, unita: UnitaBase | null, formato: Formato | undefined, aConfezioni: boolean): number | null {
  if (!aConfezioni || !formato || quantita == null || !(quantita > 0) || unita !== formato.unita) return null;
  return confezioniDaComprare(quantita, 0, formato.quantita);
}
