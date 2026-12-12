import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID_SIZE } from '../../src/core/types';
import type { WorldState } from '../../src/core/types';
import { createWorld, step } from '../../src/sim/index';

function run(world: WorldState, ticks: number): WorldState {
  for (let i = 0; i < ticks; i += 1) step(world);
  return world;
}

describe('sim/world — monde minimal', () => {
  it('un monde neuf commence au tick 0 avec une grille 64×64', () => {
    expect(createWorld()).toEqual({ tick: 0, grid: { width: 64, height: 64 } });
  });

  it('createWorld respecte une taille de grille fournie', () => {
    expect(createWorld({ width: 8, height: 4 })).toEqual({ tick: 0, grid: { width: 8, height: 4 } });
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
});
