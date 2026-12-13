import { describe, expect, it } from 'vitest';
import {
  BELT_UNITS_PER_TILE,
  TILE_BELT,
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  DEFAULT_GRID_SIZE,
  DEFAULT_WORLD_SEED,
  DEPOSIT_NONE,
  DIRECTION_DX,
  DIRECTION_DY,
  TICK_MS,
  TICKS_PER_MINUTE,
  TILE_BLOCK,
  TILE_EMPTY,
  TILE_MACHINE,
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

describe('core/types — F1.1', () => {
  it('TICKS_PER_MINUTE = 1200 = TICK_RATE · 60', () => {
    expect(TICKS_PER_MINUTE).toBe(1200);
    expect(TICKS_PER_MINUTE).toBe(TICK_RATE * 60);
  });

  it('TILE_MACHINE est distinct de TILE_EMPTY et TILE_BLOCK, et occupé (> 0)', () => {
    expect([TILE_EMPTY, TILE_BLOCK]).not.toContain(TILE_MACHINE);
    expect(TILE_MACHINE).toBeGreaterThan(0);
    expect(TILE_EMPTY).toBe(0);
  });

  it('DEPOSIT_NONE = 0, DEFAULT_WORLD_SEED entier 32 bits', () => {
    expect(DEPOSIT_NONE).toBe(0);
    expect(DEFAULT_WORLD_SEED >>> 0).toBe(DEFAULT_WORLD_SEED);
  });

  it('DIRECTION_DX/DY : vecteurs unitaires N, E, S, O (sens horaire, y vers le bas)', () => {
    expect(DIRECTION_DX).toEqual([0, 1, 0, -1]);
    expect(DIRECTION_DY).toEqual([-1, 0, 1, 0]);
    for (let d = 0; d < 4; d++) {
      expect(Math.abs(DIRECTION_DX[d] ?? 9) + Math.abs(DIRECTION_DY[d] ?? 9)).toBe(1);
      // rotation horaire de 90° (écran, y vers le bas) : (dx, dy) → (−dy, dx)
      const n = (d + 1) % 4;
      expect(DIRECTION_DX[n]).toBe(-(DIRECTION_DY[d] ?? 0) + 0);
      expect(DIRECTION_DY[n]).toBe((DIRECTION_DX[d] ?? 0) + 0);
    }
  });
});

describe('core/types — F1.2', () => {
  it('TILE_BELT = 3, distinct des autres valeurs de case, occupé (> 0)', () => {
    expect(TILE_BELT).toBe(3);
    expect(new Set([TILE_EMPTY, TILE_BLOCK, TILE_MACHINE, TILE_BELT]).size).toBe(4);
    expect(TILE_BELT).toBeGreaterThan(0);
  });

  it('BELT_UNITS_PER_TILE entier > 0, divisible par les espacements usuels', () => {
    expect(Number.isInteger(BELT_UNITS_PER_TILE)).toBe(true);
    expect(BELT_UNITS_PER_TILE).toBeGreaterThan(0);
    for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 40, 60]) expect(BELT_UNITS_PER_TILE % d).toBe(0);
  });
});
