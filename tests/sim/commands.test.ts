import { describe, expect, it } from 'vitest';
import { TILE_BLOCK, TILE_EMPTY } from '../../src/core/types';
import type { Command, CommandRejectReason, WorldState } from '../../src/core/types';
import { applyCommand, createWorld, step } from '../../src/sim/index';

const clone = (w: WorldState): WorldState => JSON.parse(JSON.stringify(w)) as WorldState;

function expectRefusal(world: WorldState, cmd: Command, reason: CommandRejectReason): void {
  const before = clone(world);
  expect(applyCommand(world, cmd)).toEqual({ ok: false, reason });
  expect(world).toStrictEqual(before);
}

describe('sim/commands — applyCommand', () => {
  it('pose puis suppression : case et revision', () => {
    const w = createWorld({ width: 8, height: 4 });
    expect(applyCommand(w, { type: 'placeTile', x: 3, y: 2 })).toEqual({ ok: true });
    expect(w.tiles[2 * 8 + 3]).toBe(TILE_BLOCK);
    expect(w.revision).toBe(1);
    expect(w.tiles.filter((t) => t !== TILE_EMPTY)).toHaveLength(1);

    expect(applyCommand(w, { type: 'removeTile', x: 3, y: 2 })).toEqual({ ok: true });
    expect(w.tiles[2 * 8 + 3]).toBe(TILE_EMPTY);
    expect(w.revision).toBe(2);
  });

  it('aller-retour poser/supprimer : tiles revient à l’état vide, revision +2', () => {
    const w = createWorld({ width: 8, height: 4 });
    const empty = [...w.tiles];
    applyCommand(w, { type: 'placeTile', x: 7, y: 3 });
    applyCommand(w, { type: 'removeTile', x: 7, y: 3 });
    expect(w.tiles).toEqual(empty);
    expect(w.revision).toBe(2);
    expect(w.tick).toBe(0);
  });

  it('index = y·width + x sur grille non carrée 8×4 (coins et milieu)', () => {
    const w = createWorld({ width: 8, height: 4 });
    const cases: [number, number][] = [[0, 0], [7, 0], [0, 3], [7, 3], [5, 1]];
    for (const [x, y] of cases) applyCommand(w, { type: 'placeTile', x, y });
    const occupied = w.tiles.flatMap((t, i) => (t !== TILE_EMPTY ? [i] : []));
    expect(occupied).toEqual([0, 7, 13, 24, 31]);
    expect(w.tiles).toHaveLength(32);
  });

  it.each([
    ['placeTile', 1.5, 0],
    ['placeTile', 0, 1.5],
    ['placeTile', NaN, 0],
    ['placeTile', 0, NaN],
    ['placeTile', Infinity, 0],
    ['removeTile', 1.5, 0],
    ['removeTile', 0, NaN],
  ] as const)('%s (%s, %s) → invalidCoord, sans effet', (type, x, y) => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeTile', x: 1, y: 0 });
    step(w);
    expectRefusal(w, { type, x, y }, 'invalidCoord');
  });

  it.each([
    ['placeTile', -1, 0],
    ['placeTile', 0, -1],
    ['placeTile', 8, 0],
    ['placeTile', 0, 4],
    ['removeTile', -1, 0],
    ['removeTile', 8, 3],
    ['removeTile', 7, 4],
  ] as const)('%s (%s, %s) → outOfBounds, sans effet', (type, x, y) => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeTile', x: 1, y: 0 });
    step(w);
    expectRefusal(w, { type, x, y }, 'outOfBounds');
  });

  it('outOfBounds ne déborde pas sur une autre ligne (x = width)', () => {
    const w = createWorld({ width: 8, height: 4 });
    // (8, 0) aurait l’index 8 = (0, 1) sans contrôle des bornes
    expectRefusal(w, { type: 'placeTile', x: 8, y: 0 }, 'outOfBounds');
    expect(w.tiles[8]).toBe(TILE_EMPTY);
  });

  it('pose sur case occupée → occupied, sans effet', () => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeTile', x: 2, y: 2 });
    step(w);
    expectRefusal(w, { type: 'placeTile', x: 2, y: 2 }, 'occupied');
  });

  it('suppression sur case vide → empty, sans effet', () => {
    const w = createWorld({ width: 8, height: 4 });
    step(w);
    expectRefusal(w, { type: 'removeTile', x: 2, y: 2 }, 'empty');
  });

  it('ordre de validation : invalidCoord avant outOfBounds avant occupied/empty', () => {
    const w = createWorld({ width: 8, height: 4 });
    // non entier ET hors grille → invalidCoord
    expectRefusal(w, { type: 'placeTile', x: -1.5, y: 99 }, 'invalidCoord');
    expectRefusal(w, { type: 'removeTile', x: 100.5, y: 0 }, 'invalidCoord');
    // hors grille sur une case « vide » (removeTile) → outOfBounds, pas empty
    expectRefusal(w, { type: 'removeTile', x: -1, y: -1 }, 'outOfBounds');
  });

  it('noop : accepté, ne change rien (ni revision)', () => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeTile', x: 0, y: 0 });
    const before = clone(w);
    expect(applyCommand(w, { type: 'noop' })).toEqual({ ok: true });
    expect(w).toStrictEqual(before);
  });

  it('applyCommand ne touche jamais tick', () => {
    const w = createWorld({ width: 8, height: 4 });
    step(w);
    step(w);
    const cmds: Command[] = [
      { type: 'placeTile', x: 0, y: 0 },
      { type: 'placeTile', x: 0, y: 0 },
      { type: 'removeTile', x: 0, y: 0 },
      { type: 'removeTile', x: 0, y: 0 },
      { type: 'placeTile', x: -1, y: 0 },
      { type: 'noop' },
    ];
    for (const c of cmds) applyCommand(w, c);
    expect(w.tick).toBe(2);
    expect(w.revision).toBe(2);
  });

  it('le monde reste du JSON pur après des commandes', () => {
    const w = createWorld();
    for (let i = 0; i < 50; i++) applyCommand(w, { type: 'placeTile', x: i, y: i % 64 });
    expect(clone(w)).toStrictEqual(w);
  });
});
