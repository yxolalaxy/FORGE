import { describe, expect, it } from 'vitest';
import manifest from '../../public/assets/forge_assets/manifest.json';
import { GRASS_KEYS, SHORE_KEYS, grassKey, shoreKey } from '../../src/render/terrainLook';

const wetAt = (...cells: Array<[number, number]>) => (dx: number, dy: number) => cells.some(([x, y]) => x === dx && y === dy);

describe('tuiles de terrain', () => {
  it('les clés existent dans le pack', () => {
    const keys = new Set(manifest.assets.map((a) => a.key));
    for (const key of [...GRASS_KEYS, ...SHORE_KEYS]) expect(keys).toContain(key);
  });

  it('l’herbe varie et reste la même d’une partie à l’autre', () => {
    const draw = () => Array.from({ length: 256 }, (_, i) => grassKey(i % 16, i >> 4));
    expect(draw()).toEqual(draw());
    expect(new Set(draw()).size).toBe(GRASS_KEYS.length);
  });

  it('choisit le rivage selon les voisines en eau', () => {
    expect(shoreKey(wetAt())).toBeNull();
    expect(shoreKey(wetAt([0, -1]))).toBe('tiles/shore_ne');
    expect(shoreKey(wetAt([0, 1]))).toBe('tiles/shore_sw');
    expect(shoreKey(wetAt([0, -1], [-1, 0]))).toBe('tiles/shore_out_n');
    expect(shoreKey(wetAt([1, 0], [0, 1]))).toBe('tiles/shore_out_s');
    expect(shoreKey(wetAt([1, 1]))).toBe('tiles/shore_in_s');
  });
});
