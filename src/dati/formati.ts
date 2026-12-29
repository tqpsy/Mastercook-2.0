/** I formati delle confezioni già comprate dalla famiglia, per ingrediente (vedi `dominio/formati.ts`). */
import { useMemo } from 'react';
import { type FormatiNoti, formatiNoti } from '../dominio/formati';
import type { UnitaBase } from '../dominio/unita';
import { useVista } from './contesto';

export function useFormatiNoti(): FormatiNoti {
  const { lotto, prodotto } = useVista().righe;
  return useMemo(() => {
    const num = (x: unknown) => (x == null || x === '' ? null : Number(x));
    // Anche i lotti finiti o chiusi: il formato di una pasta di ieri vale per quella di domani.
    const lotti = (lotto ?? []).map((r) => ({ ingrediente_id: String(r.ingrediente_id), confezione: num(r.confezione), unita: r.unita as UnitaBase }));
    const prodotti = (prodotto ?? []).filter((p) => !p.eliminato_il).map((p) => ({ ingrediente_id: String(p.ingrediente_id), quantita: num(p.quantita), unita: (p.unita as UnitaBase | null) ?? null }));
    return formatiNoti(lotti, prodotti);
  }, [lotto, prodotto]);
}
