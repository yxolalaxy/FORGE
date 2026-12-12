import { describe, expect, it } from 'vitest';
import {
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  DEFAULT_GRID_SIZE,
  TICK_MS,
  TICK_RATE,
  TILE_SIZE,
} from '../../src/core/types';

describe('core/types — constantes de temps', () => {
  it('la simulation tourne à 20 ticks par seconde', () => {
    expect(TICK_RATE).toBe(20);
  });

  it('un tick dure 50 ms', () => {
    expect(TICK_MS).toBe(50);
  });

  it('TICK_MS et TICK_RATE sont cohérents (1 s = TICK_RATE ticks)', () => {
    expect(TICK_MS * TICK_RATE).toBe(1000);
  });
});

describe('core/types — grille et vue', () => {
  it('la grille par défaut fait 64×64', () => {
    expect(DEFAULT_GRID_SIZE).toEqual({ width: 64, height: 64 });
  });

  it('TILE_SIZE est un entier strictement positif', () => {
    expect(TILE_SIZE).toBeGreaterThan(0);
    expect(Number.isInteger(TILE_SIZE)).toBe(true);
  });

  it('0 < CAMERA_MIN_ZOOM < 1 < CAMERA_MAX_ZOOM', () => {
    expect(CAMERA_MIN_ZOOM).toBeGreaterThan(0);
    expect(CAMERA_MIN_ZOOM).toBeLessThan(CAMERA_MAX_ZOOM);
    expect(CAMERA_MIN_ZOOM).toBeLessThanOrEqual(1);
    expect(CAMERA_MAX_ZOOM).toBeGreaterThanOrEqual(1);
  });
});
