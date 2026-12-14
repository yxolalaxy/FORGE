import { describe, expect, it } from 'vitest';
import { splitSymbols } from '../../src/assets/emojiSkin';

describe('emojis remplacés par des images', () => {
  it('isole les symboles connus du reste du texte', () => {
    expect(splitSymbols('⚡ 3 / 5')).toEqual(['', '⚡', ' 3 / 5']);
    expect(splitSymbols('+2 ⚙️ · 🔒')).toEqual(['+2 ', '⚙️', ' · ', '🔒', '']);
  });

  it('laisse un texte sans symbole', () => {
    expect(splitSymbols('Fermer')).toEqual(['Fermer']);
  });
});
