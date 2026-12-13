import { describe, expect, it } from 'vitest';
import { applyCommand, buildGameData, canUndo, captureBlueprint, checkBelts, createWorld, step } from '../../src/sim/index';
import { capacityOf } from '../../src/core/types';
import type { Command, WorldState } from '../../src/core/types';
import { realFiles } from '../fixtures/realData';

const data = buildGameData(realFiles());

function setup(): { world: WorldState; run: (cmd: Command) => boolean } {
  const world = createWorld(data, { size: { width: 16, height: 16 }, natural: false, admin: true, gold: 100_000 });
  const run = (cmd: Command): boolean => applyCommand(world, cmd, data).ok;
  run({ type: 'adminUnlockResearch' });
  world.pieces = { rivet: 100 };
  return { world, run };
}

const geometry = (w: WorldState): string => JSON.stringify([w.tiles, w.beltDirs, w.machines, w.gold, w.belts.map((b) => b.tiles)]);

describe('annulation', () => {
  it('rend une zone démolie, ses machines et l’or', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'entrepot', x: 2, y: 2, dir: 1 });
    run({ type: 'placeBelts', cells: [{ x: 3, y: 2, dir: 1 }, { x: 4, y: 2, dir: 1 }] });
    const before = geometry(world);
    expect(run({ type: 'removeArea', from: { x: 2, y: 2 }, to: { x: 4, y: 2 } })).toBe(true);
    expect(run({ type: 'undo' })).toBe(true);
    expect(geometry(world)).toBe(before);
    expect(checkBelts(world)).toEqual([]);
  });

  it('refuse quand il n’y a rien à annuler', () => {
    const { world, run } = setup();
    expect(canUndo(world)).toBe(false);
    expect(run({ type: 'undo' })).toBe(false);
  });
});

describe('plans d’usine', () => {
  it('recopie machines et tapis, et s’annule en une fois', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'entrepot', x: 2, y: 2, dir: 1 });
    run({ type: 'placeBelts', cells: [{ x: 3, y: 2, dir: 1 }] });
    const blueprint = captureBlueprint(world, { x: 2, y: 2 }, { x: 3, y: 2 })!;
    const before = geometry(world);
    expect(run({ type: 'pasteBlueprint', blueprint, x: 6, y: 6 })).toBe(true);
    expect(world.machines).toHaveLength(2);
    expect(world.beltDirs[6 * 16 + 7]).toBe(1);
    run({ type: 'undo' });
    expect(geometry(world)).toBe(before);
  });

  it('ne pose rien si une case est prise', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'entrepot', x: 2, y: 2, dir: 1 });
    run({ type: 'placeBelts', cells: [{ x: 3, y: 2, dir: 1 }] });
    const blueprint = captureBlueprint(world, { x: 2, y: 2 }, { x: 3, y: 2 })!;
    run({ type: 'placeTile', x: 7, y: 6 });
    const before = geometry(world);
    const revision = world.revision;
    expect(run({ type: 'pasteBlueprint', blueprint, x: 6, y: 6 })).toBe(false);
    expect(geometry(world)).toBe(before);
    expect(world.revision).toBe(revision);
  });
});

describe('stockage', () => {
  it('s’agrandit pour 100 puis 200 or', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'entrepot', x: 2, y: 2, dir: 1 });
    const gold = world.gold;
    run({ type: 'upgradeMachine', x: 2, y: 2 });
    expect(world.gold).toBe(gold - 100);
    run({ type: 'upgradeMachine', x: 2, y: 2 });
    expect(world.gold).toBe(gold - 300);
    expect(capacityOf(data.balance.machines.entrepot!, world.machines[0]!.level)).toBe(180);
    expect(world.pieces?.rivet).toBe(94); // 2 puis 4 rivets
    run({ type: 'removeTile', x: 2, y: 2 });
    expect(world.pieces?.rivet).toBe(97); // la moitié revient
    expect(run({ type: 'undo' })).toBe(true);
    expect(world.pieces?.rivet).toBe(94);
  });

  it('refuse sans assez de pièces, et l’annulation les rend', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'entrepot', x: 2, y: 2, dir: 1 });
    world.pieces = { rivet: 1 };
    const gold = world.gold;
    expect(applyCommand(world, { type: 'upgradeMachine', x: 2, y: 2 }, data)).toEqual({ ok: false, reason: 'notEnoughPieces' });
    expect([world.gold, world.pieces.rivet, world.machines[0]!.level]).toEqual([gold, 1, undefined]);
    world.pieces.rivet = 5;
    expect(run({ type: 'upgradeMachine', x: 2, y: 2 })).toBe(true);
    world.pieces.rivet! += 1; // pièce tombée depuis : conservée
    expect(run({ type: 'undo' })).toBe(true);
    expect([world.gold, world.pieces.rivet]).toEqual([gold, 6]);
  });
});

describe('commandes clients', () => {
  it('propose après le délai, puis paie la prime à la livraison', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'comptoir', x: 8, y: 8, dir: 1 });
    world.market.quotes.clou = { trend: 1000, saturation: 0, price: 10, history: [10] };
    for (let i = 0; i < 1000 && !world.orders?.offers.length; i += 1) step(world, data);
    expect(world.orders?.offers.map((o) => o.item)).toEqual(['clou', 'clou', 'clou']);
    expect(run({ type: 'acceptOrder', index: 1 })).toBe(true);
    const order = world.orders!.active!;
    order.delivered = order.count - 1;
    run({ type: 'placeBelts', cells: [{ x: 7, y: 8, dir: 1 }] });
    world.belts[0]!.items.push('clou');
    world.belts[0]!.gaps.push(0);
    world.belts[0]!.tailGap = 0;
    const gold = world.gold;
    step(world, data);
    expect(world.orders!.completed).toBe(1);
    expect(world.gold).toBeGreaterThanOrEqual(gold + order.reward);
  });

  it('perd la commande à l’échéance', () => {
    const { world, run } = setup();
    run({ type: 'placeMachine', machine: 'comptoir', x: 8, y: 8, dir: 1 });
    world.market.quotes.clou = { trend: 1000, saturation: 0, price: 10, history: [10] };
    for (let i = 0; i < 1000 && !world.orders?.offers.length; i += 1) step(world, data);
    run({ type: 'acceptOrder', index: 1 });
    for (let i = 0; i <= data.balance.orders!.durationS * 20; i += 1) step(world, data);
    expect(world.orders!.active).toBeNull();
    expect(world.orders!.completed).toBe(0);
  });
});
