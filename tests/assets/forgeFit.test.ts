import { describe, expect, it } from 'vitest';
import { fitFootprint } from '../../src/assets/forgeAssets';
import { TILE_SIZE } from '../../src/core/types';

describe('image ramenée dans une emprise', () => {
  it('ne change rien à emprise égale', () => {
    expect(fitFootprint(2, 2, [2, 2])).toEqual({ scale: 1, dx: 0, dy: 0 });
  });

  it('agrandit ou réduit sans déformer', () => {
    expect(fitFootprint(2, 2, [1, 1]).scale).toBe(2);
    expect(fitFootprint(1, 1, [2, 2]).scale).toBe(0.5);
  });

  it('centre une image plus étroite que la case', () => {
    expect(fitFootprint(2, 2, [2, 1])).toEqual({ scale: 1, dx: TILE_SIZE / 2, dy: -TILE_SIZE / 4 });
    expect(fitFootprint(2, 2, [1, 2])).toEqual({ scale: 1, dx: -TILE_SIZE / 2, dy: -TILE_SIZE / 4 });
  });
});
