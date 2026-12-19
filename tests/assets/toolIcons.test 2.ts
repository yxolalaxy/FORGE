import { describe, expect, it } from 'vitest';
import looks from '../../data/sprites.json';
import { toolIconFiles } from '../../src/assets/toolIcons';

const images = Object.keys(import.meta.glob('../../public/assets/**/*.png', { query: '?url' }));

describe('images de la barre de construction', () => {
  it('chaque bouton pointe vers un fichier présent', () => {
    for (const [id, file] of Object.entries(toolIconFiles(looks.machines))) expect(images, id).toContain(`../../public/assets/${file}.png`);
  });
});
