import { describe, expect, it } from 'vitest';
import { TICK_MS, TILE_BLOCK, TILE_EMPTY } from '../../src/core/types';
import type { Command, CommandResult, WorldState } from '../../src/core/types';
import { createSimRunner as createRunner, createWorld as create, MAX_TICKS_PER_FRAME } from '../../src/sim/index';
import { DATA, handWorld, MACHINE } from '../fixtures/gameData';

const createWorld = (size: { width: number; height: number }) => create(DATA, { size });
const createSimRunner = (w: WorldState, onResult?: (cmd: Command, result: CommandResult, tick: number) => void) =>
  createRunner(w, DATA, onResult);

type Log = { cmd: Command; result: CommandResult; tick: number }[];

function setup() {
  const world = createWorld({ width: 8, height: 4 });
  const log: Log = [];
  const runner = createSimRunner(world, (cmd, result, tick) => log.push({ cmd, result, tick }));
  return { world, runner, log };
}

describe('sim/runner — pas fixe 20 ticks/s', () => {
  it('TICK_MS = 50 et plafond = 5', () => {
    expect(TICK_MS).toBe(50);
    expect(MAX_TICKS_PER_FRAME).toBe(5);
  });

  it('advance(50) = 1 tick', () => {
    const { world, runner } = setup();
    expect(runner.advance(50)).toBe(1);
    expect(world.tick).toBe(1);
  });

  it('advance(49) puis advance(1) = 1 tick (accumulateur)', () => {
    const { world, runner } = setup();
    expect(runner.advance(49)).toBe(0);
    expect(world.tick).toBe(0);
    expect(runner.advance(1)).toBe(1);
    expect(world.tick).toBe(1);
  });

  it('1 seconde par images de 16,67 ms → 20 ticks', () => {
    const { world, runner } = setup();
    for (let i = 0; i < 60; i++) runner.advance(1000 / 60);
    expect(world.tick).toBeGreaterThanOrEqual(19);
    expect(world.tick).toBeLessThanOrEqual(20);
    for (let i = 0; i < 60 * 59; i++) runner.advance(1000 / 60);
    // une minute : 1 200 ticks à un tick près (arrondi flottant)
    expect(Math.abs(world.tick - 1200)).toBeLessThanOrEqual(1);
  });

  it('advance(10 000) ≤ 5 ticks et pas de rattrapage ensuite', () => {
    const { world, runner } = setup();
    expect(runner.advance(10_000)).toBe(MAX_TICKS_PER_FRAME);
    expect(world.tick).toBe(5);
    expect(runner.advance(0)).toBe(0);
    expect(runner.advance(49)).toBe(0);
    expect(world.tick).toBe(5);
  });

  it('plafond : le reste (< 1 tick) est conservé, pas l’excédent', () => {
    const { world, runner } = setup();
    // 10 020 ms : 5 ticks, excédent jeté, reste 20 ms
    runner.advance(10_020);
    expect(runner.advance(30)).toBe(1);
    expect(world.tick).toBe(6);
  });

  it('advance négatif, NaN, ±Infinity : ignoré (0 tick, accumulateur intact)', () => {
    const { world, runner } = setup();
    runner.advance(30);
    for (const v of [-100, -0.001, NaN, Infinity, -Infinity]) {
      expect(runner.advance(v)).toBe(0);
    }
    expect(world.tick).toBe(0);
    expect(runner.advance(20)).toBe(1);
    expect(world.tick).toBe(1);
  });

  it('une commande en file n’est appliquée qu’au tick suivant, avant step', () => {
    const { world, runner, log } = setup();
    runner.enqueue({ type: 'placeTile', x: 1, y: 1 });
    expect(world.tiles[9]).toBe(TILE_EMPTY);
    expect(world.revision).toBe(0);
    runner.advance(10);
    expect(world.tiles[9]).toBe(TILE_EMPTY);
    runner.advance(40);
    expect(world.tiles[9]).toBe(TILE_BLOCK);
    expect(world.revision).toBe(1);
    expect(world.tick).toBe(1);
    // appliquée avant step : onResult voit le tick 0
    expect(log).toEqual([{ cmd: { type: 'placeTile', x: 1, y: 1 }, result: { ok: true }, tick: 0 }]);
  });

  it('FIFO : ordre conservé, deux taps sur la même case dans un tick → 2ᵉ refusée', () => {
    const { world, runner, log } = setup();
    runner.enqueue({ type: 'placeTile', x: 0, y: 0 });
    runner.enqueue({ type: 'placeTile', x: 0, y: 0 });
    runner.enqueue({ type: 'removeTile', x: 0, y: 0 });
    runner.enqueue({ type: 'removeTile', x: 0, y: 0 });
    runner.enqueue({ type: 'placeTile', x: 3, y: 0 });
    runner.advance(50);
    expect(log.map((l) => l.result)).toEqual([
      { ok: true },
      { ok: false, reason: 'occupied' },
      { ok: true },
      { ok: false, reason: 'empty' },
      { ok: true },
    ]);
    expect(log.map((l) => l.cmd)).toEqual([
      { type: 'placeTile', x: 0, y: 0 },
      { type: 'placeTile', x: 0, y: 0 },
      { type: 'removeTile', x: 0, y: 0 },
      { type: 'removeTile', x: 0, y: 0 },
      { type: 'placeTile', x: 3, y: 0 },
    ]);
    expect(world.tiles[0]).toBe(TILE_EMPTY);
    expect(world.tiles[3]).toBe(TILE_BLOCK);
    expect(world.revision).toBe(3);
  });

  it('toutes les commandes en file sont appliquées au même tick', () => {
    const { runner, log } = setup();
    for (let x = 0; x < 8; x++) runner.enqueue({ type: 'placeTile', x, y: 0 });
    runner.advance(50);
    expect(log).toHaveLength(8);
    expect(new Set(log.map((l) => l.tick))).toEqual(new Set([0]));
  });

  it('commande ajoutée pendant un tick (depuis onResult) → tick suivant', () => {
    const world = createWorld({ width: 8, height: 4 });
    const ticks: number[] = [];
    let added = false;
    const runner = createSimRunner(world, (_cmd, _res, tick) => {
      ticks.push(tick);
      if (!added) {
        added = true;
        runner.enqueue({ type: 'placeTile', x: 5, y: 0 });
      }
    });
    runner.enqueue({ type: 'placeTile', x: 4, y: 0 });
    expect(runner.advance(50)).toBe(1);
    expect(ticks).toEqual([0]);
    expect(world.tiles[5]).toBe(TILE_EMPTY);
    runner.advance(50);
    expect(ticks).toEqual([0, 1]);
    expect(world.tiles[5]).toBe(TILE_BLOCK);
  });

  it('commandes réparties sur plusieurs ticks dans un seul advance', () => {
    const world = createWorld({ width: 8, height: 4 });
    const ticks: number[] = [];
    const runner = createSimRunner(world, (_c, _r, tick) => {
      ticks.push(tick);
      if (tick < 3) runner.enqueue({ type: 'noop' });
    });
    runner.enqueue({ type: 'noop' });
    expect(runner.advance(250)).toBe(5);
    expect(ticks).toEqual([0, 1, 2, 3]);
  });

  it('sans onResult : fonctionne', () => {
    const world = createWorld({ width: 8, height: 4 });
    const runner = createSimRunner(world);
    runner.enqueue({ type: 'placeTile', x: 2, y: 3 });
    runner.enqueue({ type: 'placeTile', x: 2, y: 3 });
    runner.advance(50);
    expect(world.tiles[26]).toBe(TILE_BLOCK);
    expect(world.revision).toBe(1);
  });

  it('commande refusée : aucun effet sur tiles/revision (seul step avance tick)', () => {
    const { world, runner } = setup();
    runner.enqueue({ type: 'removeTile', x: 0, y: 0 });
    runner.enqueue({ type: 'placeTile', x: 99, y: 0 });
    runner.enqueue({ type: 'placeTile', x: 0.5, y: 0 });
    runner.advance(50);
    expect(world.tiles.every((t) => t === TILE_EMPTY)).toBe(true);
    expect(world.revision).toBe(0);
    expect(world.tick).toBe(1);
  });

  it('placeMachine via le runner : appliquée au tick suivant, puis production par step', () => {
    const world = handWorld({ width: 4, height: 2 }, [{ x: 0, y: 0, k: 1 }]);
    const log: Log = [];
    const runner = createSimRunner(world, (cmd, result, tick) => log.push({ cmd, result, tick }));
    runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 0, y: 0, dir: 1 });
    runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 1, y: 0, dir: 1 });
    runner.advance(50);
    expect(log.map((l) => l.result)).toEqual([{ ok: true }, { ok: false, reason: 'noDeposit' }]);
    // appliquée avant step : la machine a déjà produit au 1er tick
    expect(world.machines[0]?.progress).toBe(60);
    for (let i = 0; i < 19; i++) runner.advance(50);
    expect(world.machines[0]?.buffer).toEqual([{ item: 'fer', count: 1 }]);
  });
});

describe('sim/runner — alpha() (F1.2)', () => {
  it('fraction du tick en cours, dérivée de l’accumulateur, dans [0, 1)', () => {
    const { runner } = setup();
    expect(runner.alpha()).toBe(0);
    runner.advance(TICK_MS / 4);
    expect(runner.alpha()).toBeCloseTo(0.25, 12);
    runner.advance(TICK_MS / 2);
    expect(runner.alpha()).toBeCloseTo(0.75, 12);
    runner.advance(TICK_MS / 4); // tick exécuté
    expect(runner.alpha()).toBeCloseTo(0, 12);
    runner.advance(TICK_MS * 100 + 10); // plafond : reste < 1 tick
    const a = runner.alpha();
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });

  it('alpha() ne fait pas avancer la simulation (pas d’horloge)', () => {
    const { world, runner } = setup();
    runner.advance(30);
    for (let i = 0; i < 10; i++) runner.alpha();
    expect(world.tick).toBe(0);
    expect(runner.alpha()).toBeCloseTo(30 / TICK_MS, 12);
  });

  it('valeurs invalides ignorées : alpha inchangé', () => {
    const { runner } = setup();
    runner.advance(10);
    const a = runner.alpha();
    runner.advance(NaN);
    runner.advance(-5);
    runner.advance(Infinity);
    expect(runner.alpha()).toBe(a);
  });
});
