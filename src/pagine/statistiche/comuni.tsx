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
