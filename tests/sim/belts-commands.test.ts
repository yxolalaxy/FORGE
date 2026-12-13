/**
 * F1.2 — commande placeBelts (ordre de validation, tout ou rien, réorientation)
 * et interactions avec removeTile / placeTile / placeMachine.
 */
import { describe, expect, it } from 'vitest';
import {
  BELT_UNITS_PER_TILE,
  TILE_BELT,
  TILE_BLOCK,
  TILE_EMPTY,
  TILE_MACHINE,
  type BuildTool,
  type Command,
  type TileKind,
  type DenseWorld,
} from '../../src/core/types';
import { commandForTap } from '../../src/input/index';
import { applyCommand as apply, checkBelts } from '../../src/sim/index';
import { absItems, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { clone, DATA, handWorld, lineCells, MACHINE } from '../fixtures/gameData';

const U = BELT_UNITS_PER_TILE;
const applyCommand = (w: DenseWorld, c: Command) => apply(w, c, DATA);
const W = 8;
const idx = (x: number, y: number) => y * W + x;

/** Monde 8×4 : bloc en (5, 0), foreuse en (6, 3) sur minerai (sortie nord), gisement libre en (0, 3). */
function world(): DenseWorld {
  const w = handWorld({ width: 8, height: 4 }, [
    { x: 6, y: 3, k: 1 },
    { x: 0, y: 3, k: 1 },
  ]);
  expect(applyCommand(w, { type: 'placeTile', x: 5, y: 0 })).toEqual({ ok: true });
  expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 6, y: 3, dir: 0 })).toEqual({ ok: true });
  return w;
}

describe('sim/commands — placeBelts accepté', () => {
  it('pose une ligne : tiles, beltDirs, revision + 1, checkBelts vide, tick inchangé', () => {
    const w = world();
    const rev = w.revision;
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(0, 1, 1, 4) })).toEqual({ ok: true });
    for (let x = 0; x < 4; x += 1) {
      expect(w.tiles[idx(x, 1)]).toBe(TILE_BELT);
      expect(w.beltDirs[idx(x, 1)]).toBe(1);
    }
    expect(w.tiles.filter((t) => t === TILE_BELT)).toHaveLength(4);
    expect(w.revision).toBe(rev + 1); // une seule révision pour tout le tracé
    expect(w.tick).toBe(0);
    expect(w.belts).toEqual([{ tiles: [8, 9, 10, 11], next: -1, items: [], gaps: [], tailGap: 4 * U }]);
    expect(checkBelts(w)).toEqual([]);
  });

  it('cases non contiguës acceptées (blueprint), une révision', () => {
    const w = world();
    const rev = w.revision;
    const cells = [
      { x: 0, y: 0, dir: 2 as const },
      { x: 7, y: 0, dir: 3 as const },
      { x: 3, y: 2, dir: 0 as const },
    ];
    expect(applyCommand(w, { type: 'placeBelts', cells })).toEqual({ ok: true });
    expect(w.revision).toBe(rev + 1);
    expect(w.belts).toHaveLength(3);
    expect(checkBelts(w)).toEqual([]);
  });

  it('pose sur un gisement acceptée ; le gisement reste', () => {
    const w = world();
    const before = w.deposits.slice();
    expect(applyCommand(w, { type: 'placeBelts', cells: [{ x: 0, y: 3, dir: 1 }] })).toEqual({ ok: true });
    expect(w.tiles[idx(0, 3)]).toBe(TILE_BELT);
    expect(w.deposits).toEqual(before);
  });

  it('pose identique : acceptée sans effet (revision inchangée, monde strictement égal)', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const snap = clone(w);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(0, 1, 1, 3) })).toEqual({ ok: true });
    expect(w).toStrictEqual(snap);
  });

  it('réorientation : une case déjà tapis prend le nouveau sens, revision + 1, coin créé', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const rev = w.revision;
    // repartir du bout pour tourner vers le sud : (2,1) devient sud, (2,2) sud
    expect(applyCommand(w, { type: 'placeBelts', cells: [{ x: 2, y: 1, dir: 2 }, { x: 2, y: 2, dir: 2 }] })).toEqual({
      ok: true,
    });
    expect(w.beltDirs[idx(2, 1)]).toBe(2);
    expect(w.revision).toBe(rev + 1);
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 1), idx(1, 1), idx(2, 1), idx(2, 2)]]);
    expect(checkBelts(w)).toEqual([]);
  });

  it('réorientation : les objets restent à la même position dans la case', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 4), DATA);
    // objets en case 1 (décalage 30) et case 2 (décalage 100)
    injectItems(w, 0, ['fer', 'verre'], [2 * U + 100, U + 30]);
    const before = absItems(w);
    // tourne (2,1) vers le sud : la ligne se coupe en [0,1,2] + [3]
    expect(applyCommand(w, { type: 'placeBelts', cells: [{ x: 2, y: 1, dir: 2 }] })).toEqual({ ok: true });
    expect(checkBelts(w)).toEqual([]);
    expect(absItems(w)).toEqual(before);
  });

  it('tap = quart de tour (commandForTap) puis applyCommand : 4 taps = identité', () => {
    const w = world();
    placeLine(w, [{ x: 3, y: 2, dir: 1 }], DATA);
    const tool: BuildTool = { kind: 'belt', dir: 1 };
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const cmd = commandForTap(tool, w.tiles[idx(3, 2)] as TileKind, 3, 2, w.beltDirs[idx(3, 2)]);
      expect(cmd).toEqual({ type: 'placeBelts', cells: [{ x: 3, y: 2, dir: ((1 + i + 1) % 4) }] });
      expect(applyCommand(w, cmd as Command)).toEqual({ ok: true });
      seen.push(w.beltDirs[idx(3, 2)] as number);
      expect(checkBelts(w)).toEqual([]);
    }
    expect(seen).toEqual([2, 3, 0, 1]);
  });
});

describe('sim/commands — placeBelts refusé : raison, ordre, tout ou rien', () => {
  function expectRejected(w: DenseWorld, cmd: unknown, reason: string): void {
    const snap = clone(w);
    expect(applyCommand(w, cmd as Command)).toEqual({ ok: false, reason });
    expect(w).toStrictEqual(snap);
  }

  it('0. emptyPath : cells vide, absent, pas un tableau', () => {
    const w = world();
    expectRejected(w, { type: 'placeBelts', cells: [] }, 'emptyPath');
    expectRejected(w, { type: 'placeBelts' }, 'emptyPath');
    expectRejected(w, { type: 'placeBelts', cells: 'abc' }, 'emptyPath');
    expectRejected(w, { type: 'placeBelts', cells: { x: 0, y: 0, dir: 1 } }, 'emptyPath');
  });

  it('1. invalidDirection : dir hors 0..3, non entier, absent', () => {
    const w = world();
    for (const dir of [4, -1, 1.5, '1', null, undefined]) {
      expectRejected(w, { type: 'placeBelts', cells: [{ x: 0, y: 0, dir }] }, 'invalidDirection');
    }
  });

  it('2. invalidCoord : x ou y non entier', () => {
    const w = world();
    expectRejected(w, { type: 'placeBelts', cells: [{ x: 0.5, y: 0, dir: 1 }] }, 'invalidCoord');
    expectRejected(w, { type: 'placeBelts', cells: [{ x: 0, y: NaN, dir: 1 }] }, 'invalidCoord');
  });

  it('3. outOfBounds', () => {
    const w = world();
    for (const [x, y] of [[-1, 0], [8, 0], [0, 4], [0, -1]]) {
      expectRejected(w, { type: 'placeBelts', cells: [{ x, y, dir: 1 }] }, 'outOfBounds');
    }
  });

  it('4. duplicateCell : case déjà présente plus tôt', () => {
    const w = world();
    expectRejected(
      w,
      { type: 'placeBelts', cells: [{ x: 0, y: 0, dir: 1 }, { x: 1, y: 0, dir: 1 }, { x: 0, y: 0, dir: 2 }] },
      'duplicateCell',
    );
  });

  it('5. occupied : bloc ou machine', () => {
    const w = world();
    expectRejected(w, { type: 'placeBelts', cells: [{ x: 5, y: 0, dir: 1 }] }, 'occupied');
    expectRejected(w, { type: 'placeBelts', cells: [{ x: 6, y: 3, dir: 1 }] }, 'occupied');
  });

  it('ordre dans une cellule : invalidDirection > invalidCoord > outOfBounds > duplicateCell > occupied', () => {
    const w = world();
    expectRejected(w, { type: 'placeBelts', cells: [{ x: 0.5, y: 0, dir: 9 }] }, 'invalidDirection');
    expectRejected(w, { type: 'placeBelts', cells: [{ x: -1.5, y: 0, dir: 1 }] }, 'invalidCoord');
    expectRejected(
      w,
      { type: 'placeBelts', cells: [{ x: 5, y: 0, dir: 1 }, { x: 5, y: 0, dir: 1 }] },
      'occupied', // la 1re cellule (bloc) échoue avant que la 2e soit vue
    );
    // la 2e cellule est à la fois doublon et sur un bloc : duplicateCell d'abord
    const w2 = world();
    expectRejected(
      w2,
      { type: 'placeBelts', cells: [{ x: 0, y: 0, dir: 1 }, { x: 0, y: 0, dir: 1 }] },
      'duplicateCell',
    );
  });

  it('cellule par cellule : la première faute gagne (cellule 0 occupée vs cellule 1 sens invalide)', () => {
    const w = world();
    expectRejected(
      w,
      { type: 'placeBelts', cells: [{ x: 5, y: 0, dir: 1 }, { x: 0, y: 0, dir: 7 }] },
      'occupied',
    );
    expectRejected(
      w,
      { type: 'placeBelts', cells: [{ x: 0, y: 0, dir: 7 }, { x: 5, y: 0, dir: 1 }] },
      'invalidDirection',
    );
    expectRejected(
      w,
      { type: 'placeBelts', cells: [{ x: 0, y: 0, dir: 1 }, { x: 99, y: 0, dir: 1 }, { x: 5, y: 0, dir: 1 }] },
      'outOfBounds',
    );
  });

  it('tout ou rien : seule la dernière case occupée → rien posé, monde strictement égal', () => {
    const w = world();
    placeLine(w, lineCells(0, 2, 1, 2), DATA); // des tapis existants à réorienter
    expectRejected(
      w,
      {
        type: 'placeBelts',
        cells: [
          { x: 0, y: 2, dir: 0 }, // réorientation qui aurait eu lieu
          { x: 1, y: 2, dir: 0 },
          ...lineCells(0, 1, 1, 5),
          { x: 5, y: 0, dir: 1 }, // bloc
        ],
      },
      'occupied',
    );
    expect(w.beltDirs[idx(0, 2)]).toBe(1);
  });

  it('monde changé pendant le glissé : refus « occupied » lisible, rien posé', () => {
    const w = world();
    const cells = lineCells(0, 1, 1, 6);
    expect(applyCommand(w, { type: 'placeTile', x: 4, y: 1 })).toEqual({ ok: true });
    expectRejected(w, { type: 'placeBelts', cells }, 'occupied');
  });
});

describe('sim/commands — tapis et autres commandes', () => {
  it('placeMachine sur un tapis → occupied ; placeTile sur un tapis → occupied', () => {
    const w = world();
    w.deposits[idx(0, 3)] = 1;
    placeLine(w, [{ x: 0, y: 3, dir: 1 }], DATA);
    const snap = clone(w);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 3, dir: 1 })).toEqual({
      ok: false,
      reason: 'occupied',
    });
    expect(applyCommand(w, { type: 'placeTile', x: 0, y: 3 })).toEqual({ ok: false, reason: 'occupied' });
    expect(w).toStrictEqual(snap);
  });

  it('removeTile sur un tapis : case vide, beltDirs 0, revision + 1, segments recalculés', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const rev = w.revision;
    expect(applyCommand(w, { type: 'removeTile', x: 1, y: 1 })).toEqual({ ok: true });
    expect(w.tiles[idx(1, 1)]).toBe(TILE_EMPTY);
    expect(w.beltDirs[idx(1, 1)]).toBe(0);
    expect(w.revision).toBe(rev + 1);
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 1)], [idx(2, 1)]]);
    expect(checkBelts(w)).toEqual([]);
    expect(applyCommand(w, { type: 'removeTile', x: 1, y: 1 })).toEqual({ ok: false, reason: 'empty' });
  });

  it('removeTile sur un bloc ne touche pas aux segments', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const belts = clone(w.belts);
    expect(applyCommand(w, { type: 'removeTile', x: 5, y: 0 })).toEqual({ ok: true });
    expect(w.belts).toEqual(belts);
    expect(checkBelts(w)).toEqual([]);
  });

  it('placeMachine et removeTile d’une machine recalculent belts (checkBelts vide)', () => {
    const w = world();
    // (6,3) sort au nord en (6,2) : ligne (4..7, 2) vers l'est coupée en (6,2)
    applyCommand(w, { type: 'removeTile', x: 6, y: 3 });
    placeLine(w, lineCells(4, 2, 1, 4), DATA);
    expect(w.belts).toHaveLength(1);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 6, y: 3, dir: 0 })).toEqual({ ok: true });
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(4, 2), idx(5, 2)], [idx(6, 2), idx(7, 2)]]);
    expect(checkBelts(w)).toEqual([]);
    expect(applyCommand(w, { type: 'removeTile', x: 6, y: 3 })).toEqual({ ok: true });
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(4, 2), idx(5, 2), idx(6, 2), idx(7, 2)]]);
    expect(checkBelts(w)).toEqual([]);
  });

  it('démolir un tapis perd les objets de cette case seulement', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 5), DATA);
    // un objet par case : case c au décalage 60 ; plus un objet en tête (case 4, décalage 120)
    injectItems(w, 0, ['fer', 'verre', 'fer', 'verre', 'fer', 'verre'], [5 * U, 4 * U + 60, 3 * U + 60, 2 * U + 60, U + 60, 60]);
    const before = absItems(w);
    expect(applyCommand(w, { type: 'removeTile', x: 2, y: 1 })).toEqual({ ok: true });
    expect(checkBelts(w)).toEqual([]);
    expect(absItems(w)).toEqual(before.filter((a) => a.tile !== idx(2, 1)));
    expect(absItems(w)).toHaveLength(5);
    expect(segmentOf(w, 2, 1)).toBe(-1);
  });

  it('objet pile au bord (p = c·U) appartient à la case c ; tête (p = len) à la dernière case', () => {
    const w = world();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    injectItems(w, 0, ['fer', 'verre'], [3 * U, 2 * U]);
    applyCommand(w, { type: 'removeTile', x: 2, y: 1 });
    expect(absItems(w)).toEqual([]);
  });
});

describe('input/commandForTap — outil Tapis et autres outils sur un tapis', () => {
  const BELT = (dir: 0 | 1 | 2 | 3): BuildTool => ({ kind: 'belt', dir });
  it.each<[string, BuildTool, TileKind, number | undefined, Command | null]>([
    ['tapis / vide', BELT(2), TILE_EMPTY, undefined, { type: 'placeBelts', cells: [{ x: 4, y: 7, dir: 2 }] }],
    ['tapis / tapis sens 0', BELT(2), TILE_BELT, 0, { type: 'placeBelts', cells: [{ x: 4, y: 7, dir: 1 }] }],
    ['tapis / tapis sens 3', BELT(2), TILE_BELT, 3, { type: 'placeBelts', cells: [{ x: 4, y: 7, dir: 0 }] }],
    ['tapis / bloc', BELT(2), TILE_BLOCK, undefined, null],
    ['tapis / machine', BELT(2), TILE_MACHINE, undefined, { type: 'rotate', x: 4, y: 7 }],
    ['bloc / tapis', { kind: 'block' }, TILE_BELT, 1, { type: 'rotate', x: 4, y: 7 }],
    ['machine / tapis', { kind: 'machine', machine: MACHINE, dir: 1 }, TILE_BELT, 1, { type: 'rotate', x: 4, y: 7 }],
    ['démolir / tapis', { kind: 'demolish' }, TILE_BELT, 1, { type: 'removeTile', x: 4, y: 7 }],
  ])('%s', (_l, tool, kind, dir, expected) => {
    expect(commandForTap(tool, kind, 4, 7, dir)).toEqual(expected);
  });

  it('tapis / tapis sans sens connu : repli sur 0 → 1', () => {
    expect(commandForTap(BELT(3), TILE_BELT, 0, 0)).toEqual({ type: 'placeBelts', cells: [{ x: 0, y: 0, dir: 1 }] });
  });
});
