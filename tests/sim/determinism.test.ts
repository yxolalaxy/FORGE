/**
 * Déterminisme : même suite de commandes (et mêmes temps écoulés) → même
 * monde JSON, octet pour octet.
 */
import { describe, expect, it } from 'vitest';
import type { Command, WorldState } from '../../src/core/types';
import { benchPlaceCommands, createSimRunner, createWorld } from '../../src/sim/index';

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
    const cmd: Command | null =
      r < 4 ? { type: 'placeTile', x, y } : r < 7 ? { type: 'removeTile', x, y } : r < 8 ? { type: 'noop' } : null;
    out.push({ cmd, ms: (next() % 70) + 0.5 });
  }
  return out;
}

function play(): WorldState {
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
    const reloaded = JSON.parse(JSON.stringify(original)) as WorldState;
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
