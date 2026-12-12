/**
 * Racine de composition : branche les domaines, aucune logique de jeu ni de dessin.
 * Possédé par `sauvegarde` (voir docs/handoff/f0.3-tuiles.md).
 */
import type { Command, CommandResult } from './core/types';
import { initInput } from './input/index';
import { initRenderer } from './render/index';
import { benchPlaceCommands, createSimRunner, createWorld } from './sim/index';
import { initDebugOverlay } from './ui/debug';

/** Journal des commandes refusées (dev uniquement). */
function logRefusals(cmd: Command, result: CommandResult, tick: number): void {
  if (!result.ok) {
    console.debug(`FORGE : commande refusée au tick ${tick} (${result.reason})`, cmd);
  }
}

/** `?bench=N` : entier strictement positif, sinon 0 (ignoré). */
function readBenchCount(params: URLSearchParams): number {
  const n = Number(params.get('bench') ?? 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  const world = createWorld();
  const renderer = await initRenderer(host, world);
  const runner = createSimRunner(world, import.meta.env.DEV ? logRefusals : undefined);
  initInput(
    renderer.canvas,
    world,
    (camera) => renderer.setCamera(camera),
    (cmd) => runner.enqueue(cmd),
  );

  const params = new URLSearchParams(location.search);
  const bench = readBenchCount(params);
  if (bench > 0) {
    for (const cmd of benchPlaceCommands(world.grid, bench)) runner.enqueue(cmd);
  }
  if (bench > 0 || params.get('debug') === '1') {
    initDebugOverlay(host, world);
  }

  let last = performance.now();
  const frame = (now: number): void => {
    runner.advance(Math.max(0, now - last));
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err: unknown) => {
  console.error(err);
});
