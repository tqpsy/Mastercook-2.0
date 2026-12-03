import { useVista } from '../../dati/contesto';

/**
 * Da quando contano spreco, spesa e fedeltà al menu (null = da sempre). Si imposta in
 * Impostazioni › Statistiche, per non far contare il periodo in cui si sta ancora sistemando l'app.
 * La qualità nutrizionale in dispensa non c'entra: è una foto di adesso, non una tendenza nel tempo.
 */
export function useInizioStatistiche(): string | null {
  const impostazioni = useVista().righe.famiglia?.find((r) => !r.eliminato_il)?.impostazioni as Record<string, unknown> | undefined;
  return (impostazioni?.statistiche_da as string | undefined) ?? null;
}

/** Statistiche: una riga con etichetta, numero e barra (quanto vale sul totale del gruppo). */
export function BarraValore({ etichetta, valore, totale }: { etichetta: string; valore: number; totale: number }) {
  if (!valore) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="riga spazio">
        <span>{etichetta}</span>
        <span className="tenue">{valore}</span>
      </div>
      <div className="avanzamento">
        <progress value={valore} max={totale} aria-label={`${etichetta}: ${valore} su ${totale}`} />
      </div>
    </div>
  );
}
