/**
 * Legge il calendario della raccolta differenziata da un PDF del comune, sul telefono, senza mandarlo a Gemini:
 * molti di questi PDF non sono una scansione ma una pagina disegnata, con ogni giorno colorato davvero — si
 * campiona il colore vero con pdf.js e un canvas, invece di farlo descrivere a un modello che può sbagliare un
 * giorno su cento (src/dominio/raccoltaPdf.ts, src/dominio/raccolta.ts fanno il lavoro vero, qui c'è solo
 * l'apertura del file). `null` se il documento non ha questa forma (una foto, una scansione, un disegno
 * diverso): l'app allora torna a leggerlo con Gemini, come già faceva.
 */
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { type Eccezione, raccoltaDaGiorniLetti, type Regola } from '../dominio/raccolta';
import { leggiCalendarioPdf } from '../dominio/raccoltaPdf';

const SCALA = 2;

/** `null` se il file non sembra questo tipo di PDF (niente di sbagliato: si prova con Gemini). */
export async function leggiRaccoltaDaPdfLocale(file: Blob): Promise<{ regole: Regola[]; eccezioni: Eccezione[]; giorniLetti: number } | null> {
  let pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs');
  try {
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  } catch {
    return null;
  }
  const dati = new Uint8Array(await file.arrayBuffer());
  const caricamento = pdfjs.getDocument({ data: dati });
  try {
    const documento = await caricamento.promise;
    const pagina = await documento.getPage(1);
    const contenuto = await pagina.getTextContent();
    const testi = contenuto.items.filter((i): i is TextItem => 'str' in i && i.str.trim() !== '').map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width }));

    const viewport = pagina.getViewport({ scale: SCALA });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const contesto = canvas.getContext('2d', { willReadFrequently: true });
    if (!contesto) return null;
    await pagina.render({ canvasContext: contesto, viewport, canvas }).promise;
    const alto = canvas.height;
    const campiona = (x: number, y: number): [number, number, number] | null => {
      const px = Math.round(x * SCALA);
      const py = Math.round(alto - y * SCALA);
      if (px < 0 || py < 0 || px >= canvas.width || py >= alto) return null;
      const d = contesto.getImageData(px, py, 1, 1).data;
      return [d[0], d[1], d[2]];
    };

    const giorni = leggiCalendarioPdf(testi, campiona);
    if (!giorni || !giorni.length) return null;
    return { ...raccoltaDaGiorniLetti(giorni), giorniLetti: giorni.length };
  } catch {
    return null;
  } finally {
    await caricamento.destroy();
  }
}
