import { describe, expect, it } from 'vitest';
import { TILE_BLOCK, TILE_EMPTY, TILE_MACHINE } from '../../src/core/types';
import type { Command, CommandRejectReason, Direction, DenseWorld } from '../../src/core/types';
import { applyCommand as apply, createWorld as create, step as stepRaw } from '../../src/sim/index';
import { clone, DATA, handWorld, MACHINE } from '../fixtures/gameData';

const createWorld = (size?: { width: number; height: number }) => create(DATA, size ? { size } : {});
const step = (w: DenseWorld) => stepRaw(w, DATA);
const applyCommand = (w: DenseWorld, c: Command) => apply(w, c, DATA);

function expectRefusal(world: DenseWorld, cmd: Command, reason: CommandRejectReason): void {
  const before = clone(world);
  expect(applyCommand(world, cmd)).toEqual({ ok: false, reason });
  expect(world).toStrictEqual(before);
}

describe('sim/commands — applyCommand', () => {
  it('rotate : tourne un tapis d’un quart ; refus sur case vide ou bloc', () => {
    const w = createWorld({ width: 8, height: 4 });
    applyCommand(w, { type: 'placeBelts', cells: [{ x: 1, y: 1, dir: 3 }] });
    expect(applyCommand(w, { type: 'rotate', x: 1, y: 1 })).toEqual({ ok: true });
    expect(w.beltDirs[9]).toBe(0);
    expect(w.revision).toBe(2);
    expectRefusal(w, { type: 'rotate', x: 2, y: 2 }, 'empty');
    applyCommand(w, { type: 'placeTile', x: 3, y: 2 });
    expectRefusal(w, { type: 'rotate', x: 3, y: 2 }, 'empty');
  });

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

/** Monde 8×4 : minerai (k=1) en (1,1), (2,1), (5,3) ; sable (k=2) en (3,1). */
function depWorld(): DenseWorld {
  return handWorld({ width: 8, height: 4 }, [
    { x: 1, y: 1, k: 1 },
    { x: 2, y: 1, k: 1 },
    { x: 5, y: 3, k: 1 },
    { x: 3, y: 1, k: 2 },
  ]);
}

const pm = (x: number, y: number, dir: Direction = 1, machine = MACHINE): Command => ({
  type: 'placeMachine',
  machine,
  x,
  y,
  dir,
});

describe('sim/commands — placeMachine (F1.1)', () => {
  it('accepté sur gisement compatible : case, machine, id, nextEntityId, revision', () => {
    const w = depWorld();
    step(w);
    expect(applyCommand(w, pm(1, 1, 2))).toEqual({ ok: true });
    expect(w.tiles[1 * 8 + 1]).toBe(TILE_MACHINE);
    expect(w.machines).toEqual([{ id: 1, machine: MACHINE, x: 1, y: 1, dir: 2, progress: 0, buffer: [], input: [], recetteId: null }]);
    expect(w.nextEntityId).toBe(2);
    expect(w.revision).toBe(1);
    expect(w.tick).toBe(1);
    expect(w.deposits[1 * 8 + 1]).toBe(1);
    expect(applyCommand(w, pm(5, 3, 0))).toEqual({ ok: true });
    expect(w.machines.map((m) => m.id)).toEqual([1, 2]);
    expect(w.nextEntityId).toBe(3);
    expect(w.revision).toBe(2);
  });

  it.each([0, 1, 2, 3] as const)('dir %s conservé', (dir) => {
    const w = depWorld();
    applyCommand(w, pm(2, 1, dir));
    expect(w.machines[0]?.dir).toBe(dir);
  });

  it.each<[string, Command, CommandRejectReason]>([
    ['machine inconnue', pm(1, 1, 1, 'fantome'), 'unknownMachine'],
    ['dir 4', { type: 'placeMachine', machine: MACHINE, x: 1, y: 1, dir: 4 as Direction }, 'invalidDirection'],
    ['dir -1', { type: 'placeMachine', machine: MACHINE, x: 1, y: 1, dir: -1 as Direction }, 'invalidDirection'],
    ['dir 1,5', { type: 'placeMachine', machine: MACHINE, x: 1, y: 1, dir: 1.5 as Direction }, 'invalidDirection'],
    ['x non entier', pm(1.5, 1), 'invalidCoord'],
    ['y NaN', pm(1, NaN), 'invalidCoord'],
    ['x hors grille', pm(8, 1), 'outOfBounds'],
    ['y négatif', pm(1, -1), 'outOfBounds'],
    ['case occupée (machine)', pm(2, 1), 'occupied'],
    ['case occupée (bloc sur gisement)', pm(5, 3), 'occupied'],
  ])('%s → refus, monde strictement inchangé', (_label, cmd, reason) => {
    const w = depWorld();
    expect(applyCommand(w, pm(2, 1))).toEqual({ ok: true });
    expect(applyCommand(w, { type: 'placeTile', x: 5, y: 3 })).toEqual({ ok: true });
    for (let i = 0; i < 25; i++) step(w);
    expectRefusal(w, cmd, reason);
  });

  it('extracteur hors gisement ou sur un gisement incompatible : posé mais à l’arrêt', () => {
    const w = depWorld();
    expect(applyCommand(w, pm(0, 0))).toEqual({ ok: true });
    expect(applyCommand(w, pm(3, 1))).toEqual({ ok: true });
    for (let i = 0; i < 200; i++) step(w);
    expect(w.machines.map((m) => m.buffer)).toEqual([[], []]);
  });

  it('ordre de validation', () => {
    const w = depWorld();
    applyCommand(w, pm(2, 1));
    // machine inconnue + dir invalide + hors grille → unknownMachine
    expectRefusal(w, { type: 'placeMachine', machine: 'x', x: 99, y: 0.5, dir: 7 as Direction }, 'unknownMachine');
    // dir invalide + non entier → invalidDirection
    expectRefusal(w, { type: 'placeMachine', machine: MACHINE, x: 0.5, y: 0, dir: 7 as Direction }, 'invalidDirection');
    // non entier + hors grille → invalidCoord
    expectRefusal(w, pm(-1.5, 99), 'invalidCoord');
    // hors grille → outOfBounds
    expectRefusal(w, pm(-1, 0), 'outOfBounds');
    // occupée → occupied, même sur gisement compatible
    expectRefusal(w, pm(2, 1), 'occupied');
    applyCommand(w, { type: 'placeTile', x: 0, y: 0 });
    expectRefusal(w, pm(0, 0), 'occupied');
    applyCommand(w, { type: 'placeTile', x: 3, y: 1 });
    expectRefusal(w, pm(3, 1), 'occupied');
  });

  it('removeTile sur machine : machine retirée, case vide, gisement intact, ordre conservé', () => {
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    applyCommand(w, pm(2, 1));
    applyCommand(w, pm(5, 3));
    for (let i = 0; i < 100; i++) step(w);
    const rev = w.revision;
    expect(applyCommand(w, { type: 'removeTile', x: 2, y: 1 })).toEqual({ ok: true });
    expect(w.tiles[1 * 8 + 2]).toBe(TILE_EMPTY);
    expect(w.deposits[1 * 8 + 2]).toBe(1);
    expect(w.machines.map((m) => m.id)).toEqual([1, 3]);
    expect(w.revision).toBe(rev + 1);
    expect(w.nextEntityId).toBe(4);
    // les autres machines n'ont pas bougé
    expect(w.machines.map((m) => [m.x, m.y])).toEqual([[1, 1], [5, 3]]);
  });

  it('ids jamais réutilisés après démolition', () => {
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    applyCommand(w, { type: 'removeTile', x: 1, y: 1 });
    expect(w.machines).toEqual([]);
    applyCommand(w, pm(1, 1));
    expect(w.machines[0]?.id).toBe(2);
    expect(w.nextEntityId).toBe(3);
  });

  it('removeTile sur bloc : machines intactes', () => {
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    applyCommand(w, { type: 'placeTile', x: 0, y: 0 });
    const machines = clone(w.machines);
    expect(applyCommand(w, { type: 'removeTile', x: 0, y: 0 })).toEqual({ ok: true });
    expect(w.machines).toEqual(machines);
  });

  it('placeTile sur gisement accepté, puis placeMachine → occupied ; démolir puis poser → ok', () => {
    const w = depWorld();
    expect(applyCommand(w, { type: 'placeTile', x: 1, y: 1 })).toEqual({ ok: true });
    expect(w.deposits[1 * 8 + 1]).toBe(1);
    expectRefusal(w, pm(1, 1), 'occupied');
    applyCommand(w, { type: 'removeTile', x: 1, y: 1 });
    expect(applyCommand(w, pm(1, 1))).toEqual({ ok: true });
  });

  it('placeTile sur une machine → occupied', () => {
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    expectRefusal(w, { type: 'placeTile', x: 1, y: 1 }, 'occupied');
  });

  it('aucune commande ne modifie deposits ni depositResources', () => {
    const w = depWorld();
    const d = [...w.deposits];
    const r = [...w.depositResources];
    applyCommand(w, pm(1, 1));
    applyCommand(w, { type: 'placeTile', x: 3, y: 1 });
    applyCommand(w, { type: 'removeTile', x: 1, y: 1 });
    applyCommand(w, { type: 'removeTile', x: 3, y: 1 });
    expect(w.deposits).toEqual(d);
    expect(w.depositResources).toEqual(r);
  });

  it('applyCommand ne modifie pas les données', () => {
    const before = clone(DATA);
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    applyCommand(w, pm(3, 1));
    expect(DATA).toStrictEqual(before);
  });

  it('monde JSON pur après des machines', () => {
    const w = depWorld();
    applyCommand(w, pm(1, 1));
    applyCommand(w, pm(2, 1, 3));
    for (let i = 0; i < 300; i++) step(w);
    expect(clone(w)).toStrictEqual(w);
  });
});
