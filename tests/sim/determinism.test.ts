/**
 * Déterminisme : même suite de commandes (et mêmes temps écoulés) → même
 * monde JSON, octet pour octet.
 */
import { describe, expect, it } from 'vitest';
import type { Command, DenseWorld } from '../../src/core/types';
import {
  applyCommand,
  benchPlaceCommands,
  checkBelts,
  createSimRunner as createRunner,
  createWorld as create,
  step,
} from '../../src/sim/index';
import { DATA, fixtureData, handWorld, lineCells, MACHINE } from '../fixtures/gameData';

const createWorld = (size: { width: number; height: number }) => create(DATA, { size, seed: 3 });
const createSimRunner = (w: DenseWorld) => createRunner(w, DATA);

/** Suite de commandes fixe (générateur congruentiel local, graine constante). */
function script(): { cmd: Command | null; ms: number }[] {
  let s = 12345;
  const next = (): number => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s;
  };
  const out: { cmd: Command | null; ms: number }[] = [];
  for (let i = 0; i < 2000; i++) {
    const r = next() % 10;
    const x = (next() % 20) - 2; // inclut des hors-grille
    const y = (next() % 20) - 2;
    const dir = (next() % 4) as 0 | 1 | 2 | 3;
    const cmd: Command | null =
      r < 3
        ? { type: 'placeTile', x, y }
        : r < 5
          ? { type: 'placeMachine', machine: MACHINE, x, y, dir }
          : r < 7
            ? { type: 'removeTile', x, y }
            : r < 8
              ? { type: 'noop' }
              : null;
    out.push({ cmd, ms: (next() % 70) + 0.5 });
  }
  return out;
}

function play(): DenseWorld {
  const world = createWorld({ width: 16, height: 16 });
  const runner = createSimRunner(world);
  for (const c of benchPlaceCommands(world.grid, 50)) runner.enqueue(c);
  for (const { cmd, ms } of script()) {
    if (cmd) runner.enqueue(cmd);
    runner.advance(ms);
  }
  return world;
}

describe('sim — déterminisme des commandes', () => {
  it('même suite de commandes → même monde JSON', () => {
    const a = play();
    const b = play();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.revision).toBeGreaterThan(50);
    expect(a.tick).toBeGreaterThan(1000);
    // le script pose bien des extracteurs qui produisent
    expect(a.nextEntityId).toBeGreaterThan(1);
  });

  it('extracteurs en production : deux parties identiques, rechargement JSON compris', () => {
    function playX(reloadAt: number | null): DenseWorld {
      let world = handWorld({ width: 6, height: 2 }, [
        { x: 0, y: 0, k: 1 },
        { x: 1, y: 0, k: 1 },
        { x: 2, y: 1, k: 1 },
        { x: 3, y: 1, k: 2 },
      ]);
      let runner = createSimRunner(world);
      for (let t = 0; t < 3000; t++) {
        if (t === reloadAt) {
          world = JSON.parse(JSON.stringify(world)) as DenseWorld;
          runner = createSimRunner(world);
        }
        if (t === 0) runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 0, y: 0, dir: 1 });
        if (t === 37) runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 2, y: 1, dir: 0 });
        if (t === 50) runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 3, y: 1, dir: 0 }); // gisement incompatible : à l'arrêt
        if (t === 900) runner.enqueue({ type: 'removeTile', x: 0, y: 0 });
        if (t === 1300) runner.enqueue({ type: 'placeMachine', machine: MACHINE, x: 1, y: 0, dir: 2 });
        runner.advance(50);
      }
      return world;
    }
    const a = playX(null);
    expect(JSON.stringify(playX(null))).toBe(JSON.stringify(a));
    expect(JSON.stringify(playX(1111))).toBe(JSON.stringify(a));
    expect(a.machines.map((m) => m.id)).toEqual([2, 3, 4]);
    expect(a.machines.map((m) => m.buffer.length)).toEqual([1, 0, 1]);
    expect(a.tick).toBe(3000);
  });

  it('rechargé en cours de partie, le monde continue à l’identique', () => {
    const steps = script();
    const half = steps.length / 2;
    const original = createWorld({ width: 16, height: 16 });
    const r1 = createSimRunner(original);
    for (const { cmd, ms } of steps.slice(0, half)) {
      if (cmd) r1.enqueue(cmd);
      r1.advance(ms);
    }
    // vider la file : avancer d'un tick entier pour garantir un point de sauvegarde net
    r1.advance(50);
    const reloaded = JSON.parse(JSON.stringify(original)) as DenseWorld;
    expect(reloaded).toEqual(original);
    // les accumulateurs diffèrent (r1 garde un reste) : on rejoue avec des pas entiers de 50 ms
    const r2 = createSimRunner(reloaded);
    const r1b = createSimRunner(original);
    for (const { cmd } of steps.slice(half)) {
      if (cmd) {
        r1b.enqueue(cmd);
        r2.enqueue(cmd);
      }
      r1b.advance(50);
      r2.advance(50);
    }
    expect(JSON.stringify(reloaded)).toBe(JSON.stringify(original));
  });
});

describe('sim — déterminisme des tapis (F1.2)', () => {
  const data = fixtureData({ ratePerMin: 240, bufferCapacity: 4 });

  /** Scénario avec lignes, jonction, boucle, ligne bloquée, démolitions et réorientations. */
  function commandsAt(t: number): Command[] {
    switch (t) {
      case 0:
        return [
          { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 },
          { type: 'placeBelts', cells: lineCells(1, 1, 1, 10) },
          { type: 'placeMachine', machine: MACHINE, x: 4, y: 0, dir: 2 },
        ];
      case 40:
        // boucle 4 × 3 alimentée par la ligne
        return [
          {
            type: 'placeBelts',
            cells: [
              { x: 11, y: 1, dir: 2 },
              { x: 11, y: 2, dir: 2 },
              { x: 11, y: 3, dir: 3 },
              ...lineCells(10, 3, 3, 3),
              { x: 7, y: 3, dir: 0 },
              { x: 7, y: 2, dir: 1 },
              ...lineCells(8, 2, 1, 3),
            ],
          },
        ];
      case 250:
        return [{ type: 'removeTile', x: 9, y: 2 }];
      case 320:
        return [{ type: 'placeBelts', cells: [{ x: 9, y: 2, dir: 1 }] }, { type: 'placeBelts', cells: [{ x: 3, y: 1, dir: 1 }] }];
      case 450:
        return [{ type: 'placeBelts', cells: [{ x: 8, y: 2, dir: 2 }] }];
      case 600:
        return [{ type: 'placeMachine', machine: MACHINE, x: 12, y: 6, dir: 3 }, { type: 'placeBelts', cells: lineCells(11, 6, 3, 4) }];
      case 700:
        return [{ type: 'removeTile', x: 4, y: 0 }];
      default:
        return [];
    }
  }

  function freshWorld(): DenseWorld {
    return handWorld({ width: 14, height: 8 }, [
      { x: 0, y: 1, k: 1 },
      { x: 4, y: 0, k: 1 },
      { x: 12, y: 6, k: 1 },
    ]);
  }

  function run(world: DenseWorld, from: number, to: number): DenseWorld {
    let w = world;
    for (let t = from; t < to; t++) {
      for (const c of commandsAt(t)) applyCommand(w, c, data);
      step(w, data);
    }
    return w;
  }

  it('clone JSON au tick 300, puis 600 ticks de plus des deux côtés → strictement égaux', () => {
    const a = run(freshWorld(), 0, 300);
    expect(a.belts.some((s) => s.items.length > 0)).toBe(true);
    const b = JSON.parse(JSON.stringify(a)) as DenseWorld;
    run(a, 300, 900);
    run(b, 300, 900);
    expect(b).toStrictEqual(a);
    expect(checkBelts(a)).toEqual([]);
    expect(a.belts.reduce((n, s) => n + s.items.length, 0)).toBeGreaterThan(20);
  });

  it('deux parties identiques → mondes égaux ; clone tous les 37 ticks → égal aussi', () => {
    const a = run(freshWorld(), 0, 900);
    const b = run(freshWorld(), 0, 900);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    let c = freshWorld();
    for (let t = 0; t < 900; t++) {
      if (t % 37 === 0) c = JSON.parse(JSON.stringify(c)) as DenseWorld;
      c = run(c, t, t + 1);
    }
    expect(c).toStrictEqual(a);
  });

  it('cache hors monde sans effet : un monde avancé en parallèle d’un autre (entrelacé) reste identique', () => {
    const a = run(freshWorld(), 0, 500);
    const b = JSON.parse(JSON.stringify(a)) as DenseWorld;
    // b est avancé avec un autre espacement entre-temps sur un troisième monde
    const other = run(freshWorld(), 0, 200);
    for (let t = 500; t < 800; t++) {
      run(a, t, t + 1);
      step(other, fixtureData({}, { speed: 7, spacing: 21 }));
      run(b, t, t + 1);
    }
    expect(b).toStrictEqual(a);
  });

  it('via le runner (temps irréguliers) : déterministe', () => {
    function playR(): DenseWorld {
      const w = freshWorld();
      const r = createRunner(w, data);
      let s = 99;
      for (let t = 0; t < 900; t++) {
        for (const c of commandsAt(t)) r.enqueue(c);
        s = (s * 1103515245 + 12345) % 2147483648;
        r.advance((s % 100) + 1);
      }
      return w;
    }
    expect(JSON.stringify(playR())).toBe(JSON.stringify(playR()));
  });
});
