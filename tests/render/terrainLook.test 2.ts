import { describe, expect, it } from 'vitest';
import manifest from '../../public/assets/forge_assets/manifest.json';
import { DECOR_ALL, FOAM_KEYS, GULL_KEYS, RIVER_KEYS, dirtStoneKey, riverTile, GRASS_KEYS, SHORE_KEYS, TRANSITION_KEYS, decorKey, grassKey, shoreKey, transitionKey } from '../../src/render/terrainLook';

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

describe('transitions et décor', () => {
  it('les clés existent dans le pack', () => {
    const keys = new Set(manifest.assets.map((a) => a.key));
    for (const key of [...TRANSITION_KEYS, ...DECOR_ALL]) expect(keys).toContain(key);
  });

  it('choisit la transition selon la matière voisine (sable avant terre)', () => {
    const at = (cells: Record<string, 'sand' | 'dirt'>) => (dx: number, dy: number) => cells[`${dx},${dy}`] ?? null;
    expect(transitionKey(at({}))).toBeNull();
    expect(transitionKey(at({ '0,-1': 'sand' }))).toBe('tiles/tr_grass_sand_ne');
    expect(transitionKey(at({ '1,1': 'dirt' }))).toBe('tiles/tr_grass_dirt_s');
    expect(transitionKey(at({ '0,-1': 'dirt', '-1,0': 'sand' }))).toBe('tiles/tr_grass_sand_nw');
  });

  it('le décor est stable et clairsemé', () => {
    const draw = () => Array.from({ length: 1000 }, (_, i) => decorKey(i % 40, i >> 5, false));
    expect(draw()).toEqual(draw());
    const n = draw().filter((k) => k !== null).length;
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(120);
  });
});

describe('rivières et roche', () => {
  const wetOf = (...cells: Array<[number, number]>) => (dx: number, dy: number) => cells.some(([x, y]) => x === dx && y === dy);
  it('choisit droite, coude et miroir selon les voisines d’eau', () => {
    expect(riverTile(wetOf([0, -1], [0, 1]))).toEqual({ key: 'tiles/river_straight', flip: false });
    expect(riverTile(wetOf([-1, 0], [1, 0]))).toEqual({ key: 'tiles/river_straight', flip: true });
    expect(riverTile(wetOf([0, -1], [1, 0]))).toEqual({ key: 'tiles/river_bend', flip: false });
    expect(riverTile(wetOf([-1, 0], [0, 1]))).toEqual({ key: 'tiles/river_bend', flip: true });
  });
  it('laisse l’eau ordinaire sinon (bout, confluence, bord nord ou sud)', () => {
    expect(riverTile(wetOf([0, -1]))).toBeNull();
    expect(riverTile(wetOf([0, -1], [0, 1], [1, 0]))).toBeNull();
    expect(riverTile(wetOf([0, -1], [-1, 0]))).toBeNull();
  });
  it('transition terre → roche', () => {
    expect(dirtStoneKey(() => false)).toBeNull();
    expect(dirtStoneKey((dx, dy) => dx === 1 && dy === 0)).toBe('tiles/tr_dirt_stone_se');
  });
  it('les clés existent dans le pack', () => {
    const keys = new Set(manifest.assets.map((a) => a.key));
    for (const key of [...RIVER_KEYS, ...FOAM_KEYS, ...GULL_KEYS]) expect(keys).toContain(key);
  });
});
