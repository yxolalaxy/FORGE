/**
 * Génération des gisements : déterminisme, graines, portée du départ,
 * couverture, grilles non carrées, aller-retour JSON.
 */
import { describe, expect, it } from 'vitest';
import eras from '../../data/eras.json';
import items from '../../data/items.json';
import resources from '../../data/resources.json';
import machines from '../../data/machines.json';
import recipes from '../../data/recipes.json';
import machineBalance from '../../data/balance/machines.json';
import worldgen from '../../data/balance/worldgen.json';
import beltBalance from '../../data/balance/belts.json';
import research from '../../data/research.json';
import researchBalance from '../../data/balance/research.json';
import { DEFAULT_WORLD_SEED, DEPOSIT_NONE, TILE_EMPTY } from '../../src/core/types';
import type { GameData, GameDataFiles, DenseWorld } from '../../src/core/types';
import { buildGameData, createRng, createWorld } from '../../src/sim/index';
import { clone, DATA } from '../fixtures/gameData';

const REAL: GameData = buildGameData(clone({ eras, items, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance }) as GameDataFiles);

function cheb(x: number, y: number, cx: number, cy: number): number {
  return Math.max(Math.abs(x - cx), Math.abs(y - cy));
}

/** Vérifie les invariants structurels des gisements. */
function checkShape(w: DenseWorld, data: GameData): void {
  const { width, height } = w.grid;
  expect(w.deposits).toHaveLength(width * height);
  expect(w.depositResources).toEqual(data.balance.worldgen.deposits.map((d) => d.resource));
  for (const v of w.deposits) {
    expect(Number.isInteger(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(w.depositResources.length);
  }
}

/** Chaque ressource a au moins une case à distance ≤ startRadius + maxSize du centre. */
function checkStartReach(w: DenseWorld, data: GameData): void {
  const { width, height } = w.grid;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  data.balance.worldgen.deposits.forEach((gen, k) => {
    let best = Infinity;
    for (let i = 0; i < w.deposits.length; i++) {
      if (w.deposits[i] !== k + 1) continue;
      best = Math.min(best, cheb(i % width, Math.floor(i / width), cx, cy));
    }
    expect(best, `ressource ${gen.resource}`).toBeLessThanOrEqual(data.balance.worldgen.startRadius + gen.maxSize);
  });
}

describe('sim/rng — createRng', () => {
  it('déterministe, entiers 32 bits non signés', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(2 ** 32);
    }
  });

  it('graines différentes → suites différentes ; graine ramenée à 32 bits', () => {
    const a = createRng(1);
    const b = createRng(2);
    const sa = Array.from({ length: 8 }, () => a());
    const sb = Array.from({ length: 8 }, () => b());
    expect(sa).not.toEqual(sb);
    const c = createRng(2 ** 32 + 5);
    const d = createRng(5);
    expect(Array.from({ length: 8 }, () => c())).toEqual(Array.from({ length: 8 }, () => d()));
  });
});

describe('sim/world — génération des gisements', () => {
  it('createWorld : forme d’un monde neuf (seed par défaut, aucune machine)', () => {
    const w = createWorld(DATA, { size: { width: 8, height: 4 } });
    expect(w.tick).toBe(0);
    expect(w.revision).toBe(0);
    expect(w.seed).toBe(DEFAULT_WORLD_SEED);
    expect(w.machines).toEqual([]);
    expect(w.nextEntityId).toBe(1);
    expect(w.tiles).toEqual(new Array(32).fill(TILE_EMPTY));
    checkShape(w, DATA);
  });

  it('seed ramené à un entier 32 bits non signé', () => {
    expect(createWorld(DATA, { seed: -1 }).seed).toBe(0xffffffff);
    expect(createWorld(DATA, { seed: 7 }).seed).toBe(7);
  });

  it.each([1, 2, 3, 12345, 0])('même (data, seed %s, size) → mondes strictement égaux', (seed) => {
    const a = createWorld(REAL, { seed });
    const b = createWorld(REAL, { seed });
    expect(a).toStrictEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('graines 1 et 2 → gisements différents (vraies données et fixture)', () => {
    expect(createWorld(REAL, { seed: 1 }).deposits).not.toEqual(createWorld(REAL, { seed: 2 }).deposits);
    const s = { width: 16, height: 16 };
    expect(createWorld(DATA, { seed: 1, size: s }).deposits).not.toEqual(createWorld(DATA, { seed: 2, size: s }).deposits);
  });

  it('sans graine = graine DEFAULT_WORLD_SEED', () => {
    expect(createWorld(REAL)).toStrictEqual(createWorld(REAL, { seed: DEFAULT_WORLD_SEED }));
  });

  it('ne dépend pas de Math.random', () => {
    const orig = Math.random;
    try {
      Math.random = () => 0.123;
      const a = createWorld(REAL, { seed: 9 });
      Math.random = () => 0.987;
      const b = createWorld(REAL, { seed: 9 });
      expect(a).toStrictEqual(b);
    } finally {
      Math.random = orig;
    }
  });

  it.each(Array.from({ length: 20 }, (_, i) => i + 1))(
    'graine %s (vraies données, 64×64) : forme, chaque ressource près du centre, couverture < 15 %%',
    (seed) => {
      const w = createWorld(REAL, { seed });
      checkShape(w, REAL);
      checkStartReach(w, REAL);
      for (let k = 1; k <= w.depositResources.length; k++) expect(w.deposits).toContain(k);
      const covered = w.deposits.filter((v) => v !== DEPOSIT_NONE).length;
      expect(covered / w.deposits.length).toBeLessThan(0.15);
      // le centre n'est pas saturé : il reste des cases libres dans le rayon de départ
      const { width } = w.grid;
      const R = REAL.balance.worldgen.startRadius;
      let free = 0;
      for (let i = 0; i < w.deposits.length; i++) {
        if (cheb(i % width, Math.floor(i / width), 32, 32) <= R && w.deposits[i] === DEPOSIT_NONE) free++;
      }
      expect(free).toBeGreaterThan(0);
    },
  );

  it('taille d’amas : jamais plus de clusters·maxSize cases par ressource', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = createWorld(REAL, { seed });
      REAL.balance.worldgen.deposits.forEach((g, k) => {
        const n = w.deposits.filter((v) => v === k + 1).length;
        expect(n).toBeLessThanOrEqual(g.clusters * g.maxSize);
        expect(n).toBeGreaterThanOrEqual(1);
      });
    }
  });

  it('grille non carrée 24×12 : forme, présence et portée du départ', () => {
    for (const seed of [1, 2, 3, 77]) {
      const w = createWorld(DATA, { seed, size: { width: 24, height: 12 } });
      expect(w.grid).toEqual({ width: 24, height: 12 });
      checkShape(w, DATA);
      checkStartReach(w, DATA);
      expect(w.deposits).toContain(1);
      expect(w.deposits).toContain(2);
    }
  });

  it('grille minuscule 3×2 (plus petite que les amas) : pas de plantage, jamais hors grille', () => {
    const w = createWorld(DATA, { seed: 5, size: { width: 3, height: 2 } });
    checkShape(w, DATA);
    expect(w.tiles).toHaveLength(6);
  });

  it('aller-retour JSON : monde égal', () => {
    const w = createWorld(REAL, { seed: 4 });
    expect(clone(w)).toStrictEqual(w);
  });

  it('palette indépendante de l’ordre de data.resources', () => {
    const swapped: GameData = { ...REAL, resources: [...REAL.resources].reverse() };
    expect(createWorld(swapped, { seed: 3 })).toStrictEqual(createWorld(REAL, { seed: 3 }));
  });

  it('createWorld ne modifie pas les données', () => {
    const before = clone(REAL);
    createWorld(REAL, { seed: 8 });
    expect(REAL).toStrictEqual(before);
  });
});
