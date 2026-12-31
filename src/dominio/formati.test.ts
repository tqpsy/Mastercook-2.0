import { describe, expect, it } from 'vitest';
import { confezioniPerVoce, descriviConfezioni, formatiNoti } from './formati';

describe('formati noti', () => {
  it('l’ultimo lotto vince sul codice a barre, i pezzi non sono un formato', () => {
    const m = formatiNoti(
      [
        { ingrediente_id: 'ing:pasta', confezione: 500, unita: 'g' },
        { ingrediente_id: 'ing:pasta', confezione: 1000, unita: 'g' },
        { ingrediente_id: 'ing:uova', confezione: 6, unita: 'pz' },
      ],
      [
        { ingrediente_id: 'ing:pasta', quantita: 250, unita: 'g' },
        { ingrediente_id: 'ing:latte', quantita: 1000, unita: 'ml' },
      ],
    );
    expect(m.get('ing:pasta')).toEqual({ quantita: 1000, unita: 'g' });
    expect(m.get('ing:latte')).toEqual({ quantita: 1000, unita: 'ml' });
    expect(m.has('ing:uova')).toBe(false);
  });
  it('descrive la spesa in confezioni', () => {
    expect(descriviConfezioni(2, { quantita: 500, unita: 'g' })).toBe('2 confezioni da 500 g');
    expect(descriviConfezioni(1)).toBe('1 confezione');
  });
  it('la spesa in confezioni: per eccesso, solo se si conosce il formato', () => {
    const f = { quantita: 500, unita: 'g' as const };
    expect(confezioniPerVoce(450, 'g', f, true)).toBe(1);
    expect(confezioniPerVoce(520, 'g', f, true)).toBe(1);
    expect(confezioniPerVoce(900, 'g', f, true)).toBe(2);
    expect(confezioniPerVoce(900, 'g', undefined, true)).toBeNull();
    expect(confezioniPerVoce(900, 'g', f, false)).toBeNull();
    expect(confezioniPerVoce(900, 'ml', f, true)).toBeNull();
  });
});
