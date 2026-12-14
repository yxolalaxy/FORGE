import { describe, expect, it } from 'vitest';
import manifest from '../../public/assets/forge_assets/manifest.json';
import { anchorRatio, getAsset, indexManifest, southCorner } from '../../src/assets/forgeAssets';

const index = indexManifest(manifest.assets);

describe('pack forge_assets', () => {
  it('indexe chaque entrée par sa clé', () => {
    expect(index.size).toBe(manifest.assets.length);
    expect(index.get('machines/furnace')?.footprint_tiles).toEqual([2, 2]);
  });

  it('une icône sans ancre est centrée', () => {
    expect(anchorRatio(index.get('icons/sand')!)).toEqual([0.5, 0.5]);
  });

  it('une tuile est ancrée sur son coin sud', () => {
    expect(anchorRatio(index.get('tiles/grass')!)).toEqual([0.5, 1]);
  });

  it('place le coin sud et la profondeur de l’emprise', () => {
    expect(southCorner(3, 1, [2, 1])).toEqual({ x: 96, y: 112, zIndex: 7 });
  });

  it('refuse un asset non chargé', () => {
    expect(() => getAsset('tiles/grass')).toThrow();
  });
});
