import { describe, expect, it } from 'vitest';
import { TILE_EMPTY } from '../../src/core/types';
import type { Command, DenseWorld, Direction } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { applyCommand, buildGameData, checkBelts, step } from '../../src/sim/index';
import { handWorld, lineCells } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const DATA = buildGameData(realFiles());
const W = 10;

function world(): DenseWorld {
  const w = handWorld({ width: W, height: 10 });
  w.depositResources = DATA.balance.worldgen.deposits.map((d) => d.resource);
  w.gold = 1_000_000;
  w.research.done = DATA.research.map((r) => r.id);
  return w;
}
const run = (w: DenseWorld, c: Command) => applyCommand(w, c, DATA);
const place = (w: DenseWorld, machine: string, x: number, y: number, dir: Direction = 1) =>
  expect(run(w, { type: 'placeMachine', machine, x, y, dir })).toEqual({ ok: true });
const ticks = (w: DenseWorld, n: number) => {
  for (let t = 0; t < n; t += 1) step(w, DATA);
};

describe('sim — face d’entrée', () => {
  it('une usine ne prend que ce qui arrive par l’arrière', () => {
    for (const [cells, taken] of [
      [lineCells(1, 2, 1, 3), 1],
      [lineCells(4, 0, 2, 2), 0],
    ] as const) {
      const w = world();
      place(w, 'scierie', 4, 2);
      run(w, { type: 'placeBelts', cells: [...cells] });
      w.belts[0]!.items = ['bois'];
      w.belts[0]!.gaps = [0];
      w.belts[0]!.tailGap = w.belts[0]!.tiles.length * 120;
      ticks(w, 1);
      expect(w.machines[0]!.input.length).toBe(taken);
    }
  });
});

describe('sim — stockage', () => {
  it('garde les objets sans tapis de sortie, puis les rend quand il y en a un', () => {
    const w = world();
    place(w, 'entrepot', 4, 2);
    run(w, { type: 'placeBelts', cells: lineCells(1, 2, 1, 3) });
    w.belts[0]!.items = ['bois'];
    w.belts[0]!.gaps = [0];
    w.belts[0]!.tailGap = 360;
    ticks(w, 1);
    expect(w.machines[0]!.buffer).toEqual([{ item: 'bois', count: 1 }]);
    run(w, { type: 'placeBelts', cells: lineCells(5, 2, 1, 2) });
    ticks(w, 1);
    expect(w.machines[0]!.buffer).toEqual([]);
    expect(checkBelts(w)).toEqual([]);
  });
});

describe('sim — démolition d’une zone', () => {
  it('retire tout ce qui touche le rectangle en une commande, coins dans n’importe quel ordre', () => {
    const w = world();
    place(w, 'entrepot', 2, 2);
    place(w, 'entrepot', 8, 8);
    run(w, { type: 'placeBelts', cells: lineCells(1, 4, 1, 4) });
    run(w, { type: 'placeTile', x: 3, y: 3 });
    const revision = w.revision;
    expect(run(w, { type: 'removeArea', from: { x: 4, y: 4 }, to: { x: 0, y: 0 } })).toEqual({ ok: true });
    expect(w.revision).toBe(revision + 1);
    expect(w.machines.map((m) => m.x)).toEqual([8]);
    expect(w.tiles.filter((t) => t !== TILE_EMPTY)).toHaveLength(1);
    expect(checkBelts(w)).toEqual([]);
    expect(run(w, { type: 'removeArea', from: { x: 0, y: 0 }, to: { x: 1, y: 1 } })).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('sim — splitter à 3 sorties', () => {
  const build = (): DenseWorld => {
    const w = world();
    run(w, { type: 'placeBelts', cells: [{ x: 3, y: 3, dir: 1 }, { x: 2, y: 2, dir: 0 }, { x: 2, y: 4, dir: 2 }] });
    expect(run(w, { type: 'placeSplitter', x: 2, y: 3, dir: 1 })).toEqual({ ok: true });
    return w;
  };

  it('sert devant, à droite et à gauche', () => {
    const w = build();
    const splitter = w.belts.find((s) => s.outs !== undefined)!;
    expect(splitter.outs).toHaveLength(3);
  });

  it('une sauvegarde à 2 sorties se recharge et gagne la 3e', () => {
    const w = build();
    w.belts.find((s) => s.outs !== undefined)!.outs!.pop();
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(loaded?.world.belts.find((s) => s.outs !== undefined)?.outs).toHaveLength(3);
  });
});
