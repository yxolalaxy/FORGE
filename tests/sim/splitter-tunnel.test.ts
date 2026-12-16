import { describe, expect, it } from 'vitest';
import { TILE_EMPTY } from '../../src/core/types';
import type { Command, DenseWorld, ItemId } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { applyCommand, checkBelts, step } from '../../src/sim/index';
import { absItems, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { DATA, handWorld, lineCells } from '../fixtures/gameData';

const W = 12;
const world = (): DenseWorld => handWorld({ width: W, height: 5 });
const run = (w: DenseWorld, c: Command) => applyCommand(w, c, DATA);
const ticks = (w: DenseWorld, n: number) => {
  for (let i = 0; i < n; i += 1) step(w, DATA);
  expect(checkBelts(w)).toEqual([]);
};
/** Objets présents dans le segment qui contient (x, y). */
const itemsAt = (w: DenseWorld, x: number, y: number): ItemId[] => w.belts[segmentOf(w, x, y)]?.items ?? [];

/** Tapis d'entrée (0..2, 2), splitter en (3, 2) vers l'est, sorties nord (3, 1) et sud (3, 3). */
function splitter(): DenseWorld {
  const w = world();
  placeLine(w, lineCells(0, 2, 1, 3), DATA);
  expect(run(w, { type: 'placeSplitter', x: 3, y: 2, dir: 1 })).toEqual({ ok: true });
  placeLine(w, [{ x: 3, y: 1, dir: 0 }], DATA);
  placeLine(w, [{ x: 3, y: 3, dir: 2 }], DATA);
  return w;
}

describe('sim — splitter', () => {
  it('répartit les objets un sur deux', () => {
    const w = splitter();
    injectItems(w, segmentOf(w, 0, 2), ['fer', 'verre'], [300, 200]);
    ticks(w, 100);
    expect(itemsAt(w, 3, 3)).toEqual(['fer']); // droite d'abord
    expect(itemsAt(w, 3, 1)).toEqual(['verre']);
  });

  it('filtres : deux sorties filtrées et une « reste »', () => {
    const w = splitter();
    placeLine(w, [{ x: 4, y: 2, dir: 1 }], DATA);
    const set = (slot: number, item: string | null) => run(w, { type: 'setSplitterFilter', x: 3, y: 2, slot, item });
    expect(set(0, 'fer')).toEqual({ ok: true }); // devant : fer
    expect(set(2, 'verre')).toEqual({ ok: true }); // gauche (nord) : verre ; droite (sud) : le reste
    injectItems(w, segmentOf(w, 0, 2), ['fer', 'verre', 'bois'], [340, 250, 160]);
    ticks(w, 100);
    expect(itemsAt(w, 4, 2)).toEqual(['fer']);
    expect(itemsAt(w, 3, 1)).toEqual(['verre']);
    expect(itemsAt(w, 3, 3)).toEqual(['bois']);
    expect(set(3, 'fer')).toEqual({ ok: false, reason: 'invalidSlot' });
    expect(set(1, 'nope')).toEqual({ ok: false, reason: 'unknownItem' });
    expect(run(w, { type: 'setSplitterFilter', x: 0, y: 0, slot: 0, item: 'fer' })).toEqual({ ok: false, reason: 'empty' });
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))).not.toBeNull();
  });

  it('sortie bouchée : tout passe par l’autre', () => {
    const w = splitter();
    injectItems(w, segmentOf(w, 3, 3), ['fer', 'fer', 'fer', 'fer', 'fer'], [120, 90, 60, 30, 0]);
    injectItems(w, segmentOf(w, 0, 2), ['verre', 'verre'], [300, 200]);
    ticks(w, 100);
    expect(itemsAt(w, 3, 1)).toEqual(['verre', 'verre']);
  });

  it('un tracé qui passe dessus ne le change pas ; démolir l’enlève', () => {
    const w = splitter();
    run(w, { type: 'placeBelts', cells: [{ x: 3, y: 2, dir: 0 }] });
    expect(w.beltDirs[2 * W + 3]).toBe(1);
    run(w, { type: 'removeTile', x: 3, y: 2 });
    expect(w.beltKinds?.[2 * W + 3]).toBeUndefined();
    expect(checkBelts(w)).toEqual([]);
  });
});

describe('sim — tapis souterrain', () => {
  const tunnel = (fromX: number, toX: number): Command => ({ type: 'placeTunnel', from: { x: fromX, y: 2 }, to: { x: toX, y: 2 } });

  it('refuse diagonale, bouts collés et plus de 4 cases cachées', () => {
    const w = world();
    expect(run(w, { type: 'placeTunnel', from: { x: 0, y: 0 }, to: { x: 2, y: 1 } })).toEqual({ ok: false, reason: 'tunnelShape' });
    expect(run(w, tunnel(0, 1))).toEqual({ ok: false, reason: 'tunnelShape' });
    expect(run(w, tunnel(0, 6))).toEqual({ ok: false, reason: 'tunnelTooLong' });
    expect(run(w, tunnel(0, 5))).toEqual({ ok: true });
  });

  it('passe sous un tapis et met le même temps qu’en surface', () => {
    const w = world();
    placeLine(w, lineCells(3, 0, 2, 5), DATA); // tapis croisé
    expect(run(w, tunnel(1, 5))).toEqual({ ok: true });
    placeLine(w, [{ x: 0, y: 2, dir: 1 }], DATA);
    const surface = world();
    placeLine(surface, lineCells(0, 2, 1, 6), DATA);
    for (const v of [w, surface]) injectItems(v, segmentOf(v, 0, 2), ['fer'], [0]);
    for (let n = 0; n < 40; n += 1) {
      ticks(w, 1);
      ticks(surface, 1);
    }
    const cell = (v: DenseWorld) => absItems(v).map((i) => i.tile);
    ticks(w, 60);
    ticks(surface, 60);
    expect(cell(w)).toEqual(cell(surface));
  });

  it('démolir un bout retire la paire ; sauvegarde conservée', () => {
    const w = world();
    run(w, tunnel(1, 4));
    injectItems(w, segmentOf(w, 1, 2), ['fer'], [200]);
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(back?.world.belts).toEqual(w.belts);
    run(w, { type: 'removeTile', x: 4, y: 2 });
    expect(w.tiles.every((t) => t === TILE_EMPTY)).toBe(true);
    expect(w.tunnels).toEqual({});
    expect(checkBelts(w)).toEqual([]);
  });
});
