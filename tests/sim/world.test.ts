import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID_SIZE, TILE_BLOCK, TILE_EMPTY } from '../../src/core/types';
import type { WorldState } from '../../src/core/types';
import { applyCommand as apply, createMarket, createWorld as create, step as stepRaw } from '../../src/sim/index';
import { DATA } from '../fixtures/gameData';

const createWorld = (size?: { width: number; height: number }) => create(DATA, size ? { size } : {});
const step = (w: WorldState) => stepRaw(w, DATA);
const applyCommand = (w: WorldState, c: Parameters<typeof apply>[1]) => apply(w, c, DATA);

function run(world: WorldState, ticks: number): WorldState {
  for (let i = 0; i < ticks; i += 1) step(world);
  return world;
}

describe('sim/world — monde minimal', () => {
  it('un monde neuf commence au tick 0 avec une grille 64×64', () => {
    expect(createWorld()).toEqual({
      tick: 0,
      grid: { width: 64, height: 64 },
      tiles: new Array(64 * 64).fill(0),
      revision: 0,
      seed: 1,
      deposits: create(DATA, { seed: 1 }).deposits,
      depositResources: ['minerai', 'sable'],
      machines: [],
      nextEntityId: 1,
      beltDirs: new Array(64 * 64).fill(0),
      cables: {},
      belts: [],
      research: { done: [], active: null, progress: {} },
      gold: 0,
      grantedStartingGold: true,
      market: createMarket(1),
      power: { capacityKw: 0, demandKw: 0, suppliedKw: 0 },
    });
  });

  it('createWorld respecte une taille de grille fournie', () => {
    const w = createWorld({ width: 8, height: 4 });
    expect(w).toEqual({
      tick: 0,
      grid: { width: 8, height: 4 },
      tiles: new Array(32).fill(0),
      revision: 0,
      seed: 1,
      deposits: w.deposits,
      depositResources: ['minerai', 'sable'],
      machines: [],
      nextEntityId: 1,
      beltDirs: new Array(32).fill(0),
      cables: {},
      belts: [],
      research: { done: [], active: null, progress: {} },
      gold: 0,
      grantedStartingGold: true,
      market: createMarket(1),
      power: { capacityKw: 0, demandKw: 0, suppliedKw: 0 },
    });
    expect(w.deposits).toHaveLength(32);
  });

  it('grid est une copie : ni DEFAULT_GRID_SIZE ni l’argument ne sont partagés', () => {
    const w = createWorld();
    expect(w.grid).not.toBe(DEFAULT_GRID_SIZE);
    w.grid.width = 1;
    expect(DEFAULT_GRID_SIZE).toEqual({ width: 64, height: 64 });
    expect(createWorld().grid).toEqual({ width: 64, height: 64 });

    const size = { width: 8, height: 4 };
    const v = createWorld(size);
    expect(v.grid).not.toBe(size);
    v.grid.height = 99;
    expect(size).toEqual({ width: 8, height: 4 });
  });

  it('deux mondes n’ont pas la même grille (référence)', () => {
    expect(createWorld().grid).not.toBe(createWorld().grid);
  });

  it('step ne modifie pas la grille', () => {
    const w = run(createWorld({ width: 10, height: 12 }), 500);
    expect(w.grid).toEqual({ width: 10, height: 12 });
  });

  it('chaque appel à step avance exactement d’un tick', () => {
    const world = createWorld();
    step(world);
    expect(world.tick).toBe(1);
    run(world, 99);
    expect(world.tick).toBe(100);
  });

  it('step mute le monde en place (même référence)', () => {
    const world = createWorld();
    const ref = world;
    step(world);
    expect(ref).toBe(world);
    expect(ref.tick).toBe(1);
  });

  it('createWorld renvoie des mondes indépendants', () => {
    const a = createWorld();
    const b = createWorld();
    expect(a).not.toBe(b);
    step(a);
    expect(b.tick).toBe(0);
  });

  it('déterminisme : deux mondes soumis à la même séquence restent identiques', () => {
    const a = createWorld();
    const b = createWorld();
    for (const n of [1, 7, 20, 1000]) {
      run(a, n);
      run(b, n);
      expect(a).toEqual(b);
    }
    expect(a.tick).toBe(1028);
  });

  it('une minute de jeu (60 s à TICK_RATE) donne 1200 ticks', () => {
    expect(run(createWorld(), 60 * 20).tick).toBe(1200);
  });

  it('sauvegarde puis chargement JSON : le monde est identique', () => {
    const world = run(createWorld({ width: 8, height: 4 }), 123);
    const copy = JSON.parse(JSON.stringify(world)) as WorldState;
    expect(copy).toEqual(world);
    expect(copy).not.toBe(world);
    expect(copy.grid).toEqual({ width: 8, height: 4 });
  });

  it('un monde rechargé continue exactement comme l’original', () => {
    const original = run(createWorld(), 50);
    const reloaded = JSON.parse(JSON.stringify(original)) as WorldState;
    run(original, 75);
    run(reloaded, 75);
    expect(reloaded).toEqual(original);
    expect(reloaded.tick).toBe(125);
  });

  it('tiles : tableau ordinaire (pas de TypedArray), longueur width·height, tout vide', () => {
    const w = createWorld({ width: 5, height: 3 });
    expect(Array.isArray(w.tiles)).toBe(true);
    expect(w.tiles).toHaveLength(15);
    expect(w.tiles.every((t) => t === TILE_EMPTY)).toBe(true);
    expect(w.revision).toBe(0);
  });

  it('tiles indépendants entre deux mondes', () => {
    const a = createWorld();
    const b = createWorld();
    expect(a.tiles).not.toBe(b.tiles);
    a.tiles[0] = TILE_BLOCK;
    expect(b.tiles[0]).toBe(TILE_EMPTY);
    expect(createWorld().tiles[0]).toBe(TILE_EMPTY);
  });

  it('step ne modifie ni tiles ni revision', () => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeTile', x: 3, y: 2 });
    const tiles = [...w.tiles];
    const rev = w.revision;
    run(w, 200);
    expect(w.tiles).toEqual(tiles);
    expect(w.revision).toBe(rev);
    expect(w.tick).toBe(200);
  });

  it('sauvegarde puis chargement JSON avec tuiles posées : identique, et continue pareil', () => {
    const w = createWorld({ width: 8, height: 4 });
    for (const [x, y] of [[0, 0], [7, 3], [2, 1], [5, 0]] as const) {
      expect(applyCommand(w, { type: 'placeTile', x, y })).toEqual({ ok: true });
    }
    applyCommand(w, { type: 'removeTile', x: 2, y: 1 });
    run(w, 37);
    const copy = JSON.parse(JSON.stringify(w)) as WorldState;
    expect(copy).toEqual(w);
    expect(copy.tiles).not.toBe(w.tiles);
    expect(copy.revision).toBe(5);
    for (const target of [w, copy]) {
      applyCommand(target, { type: 'placeTile', x: 1, y: 1 });
      applyCommand(target, { type: 'removeTile', x: 0, y: 0 });
      run(target, 10);
    }
    expect(copy).toEqual(w);
  });
});
