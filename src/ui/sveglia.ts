/** Il suono della sveglia quando un timer della modalità cucina finisce (mani sporche, telefono non guardato). */

let contesto: AudioContext | null = null;

function prendiContesto(): AudioContext | null {
  try {
    contesto ??= new AudioContext();
    return contesto;
  } catch {
    return null; // Audio non disponibile: il timer funziona comunque, solo senza suono.
  }
}

/** Da chiamare dentro il tocco che avvia un timer, per sbloccare l'audio sul telefono prima che serva. */
export function sbloccaAudio(): void {
  const ctx = prendiContesto();
  if (ctx?.state === 'suspended') void ctx.resume();
}

function bip(ctx: AudioContext, quando: number) {
  const oscillatore = ctx.createOscillator();
  const volume = ctx.createGain();
  oscillatore.frequency.value = 880;
  oscillatore.connect(volume);
  volume.connect(ctx.destination);
  volume.gain.setValueAtTime(0.0001, quando);
  volume.gain.exponentialRampToValueAtTime(0.5, quando + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, quando + 0.3);
  oscillatore.start(quando);
  oscillatore.stop(quando + 0.32);
}

/** Avvia la sveglia a ripetizione (due bip ogni tanto) finché non si chiama la funzione che torna, per fermarla. */
export function avviaSveglia(): () => void {
  const ctx = prendiContesto();
  if (!ctx) return () => {};
  if (ctx.state === 'suspended') void ctx.resume();
  const suona = () => {
    const adesso = ctx.currentTime;
    bip(ctx, adesso);
    bip(ctx, adesso + 0.4);
  };
  suona();
  const id = setInterval(suona, 1500);
  return () => clearInterval(id);
}
