/** Pop-ups des boîtes : logique de gain et d'accueil. */
import { describe, expect, it } from 'vitest';
import type { BoxView } from '../../src/core/types';
import { gainPopup, snapshotOf, welcomePopup } from '../../src/ui/boxPopups';

const view = (owned: number[], free = 0): BoxView => ({
  paliers: ['caisse-bois', 'coffret-fer'].map((id, i) => ({ id, nom: id === 'caisse-bois' ? 'Caisse en bois' : 'Coffret de fer', icone: '📦', couleur: '#000000', delai: 0, tirages: [2, 2], possedees: owned[i] ?? 0, taux: {} as never })),
  pitie: { actuelle: 0, seuil: 40, garantie: 120 },
  ouverture: null,
  dernier: null,
  gratuit: { disponibles: free, plafond: 3, palier: 'caisse-bois', prochaine: null },
});

describe('pop-ups des boîtes', () => {
  it('accueil : rien sans boîte, sinon le stock et les gratuites', () => {
    expect(welcomePopup(view([0, 0]))).toBeNull();
    const p = welcomePopup(view([2, 0], 1))!;
    expect(p.lines).toEqual(['📦 2 × Caisse en bois', '🎁 1 boîte gratuite à récupérer']);
  });

  it('gain : seulement ce qui augmente ; une ouverture ne dit rien', () => {
    const before = snapshotOf(view([1, 1]));
    expect(gainPopup(before, view([1, 1]))).toBeNull();
    expect(gainPopup(before, view([0, 1]))).toBeNull();
    const p = gainPopup(before, view([1, 2]))!;
    expect(p.title).toBe('🎁 Boîte gagnée !');
    expect(p.lines).toEqual(['📦 1 × Coffret de fer']);
    expect(gainPopup(before, view([1, 1], 1))!.title).toBe('🎁 Boîte gratuite !');
  });
});
