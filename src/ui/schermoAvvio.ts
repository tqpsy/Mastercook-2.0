/**
 * Apri sempre in Modalità schermo all'avvio: impostazione per questo dispositivo (non per la famiglia),
 * per un tablet fisso in cucina che deve ripartire in sola lettura a ogni accensione, qualunque fosse
 * lo stato lasciato dall'ultima volta.
 */
const CHIAVE = 'mc-schermo-avvio';

export function apriSempreInModalitaSchermo(): boolean {
  try {
    return localStorage.getItem(CHIAVE) === '1';
  } catch {
    return false;
  }
}

export function impostaApriSempreInModalitaSchermo(valore: boolean) {
  try {
    if (valore) localStorage.setItem(CHIAVE, '1');
    else localStorage.removeItem(CHIAVE);
  } catch {
    // Senza memoria del browser la scelta vale solo finché l'app resta aperta.
  }
}
