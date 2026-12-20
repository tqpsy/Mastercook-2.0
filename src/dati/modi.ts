/** Come la famiglia conta ogni prodotto («Come la conti?»): la scelta vale per il prodotto, su tutti i telefoni. */
import { useMemo } from 'react';
import { modiCorrettiDa } from '../dominio/conteggio';
import { useVista } from './contesto';

export function useModiConteggio() {
  const impostazioni = (useVista().righe.famiglia ?? []).find((r) => !r.eliminato_il)?.impostazioni as Record<string, unknown> | undefined;
  const testo = JSON.stringify(impostazioni?.modi_conteggio ?? {});
  return useMemo(() => modiCorrettiDa({ modi_conteggio: JSON.parse(testo) }), [testo]);
}
