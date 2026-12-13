/**
 * Racine de composition : branche les domaines, aucune logique de jeu ni de dessin.
 * Possédé par `sauvegarde` (voir docs/handoff/f1.2-tapis.md).
 */
import eras from '../data/eras.json';
import items from '../data/items.json';
import resources from '../data/resources.json';
import machines from '../data/machines.json';
import recipes from '../data/recipes.json';
import machineBalance from '../data/balance/machines.json';
import worldgen from '../data/balance/worldgen.json';
import beltBalance from '../data/balance/belts.json';
import research from '../data/research.json';
import researchBalance from '../data/balance/research.json';
import { DEFAULT_WORLD_SEED, TICK_MS } from './core/types';
import type { Command, CommandResult } from './core/types';
import { initInput } from './input/index';
import { initRenderer } from './render/index';
import {
  BENCH_BELT_PREWARM_TICKS,
  benchBeltCommands,
  benchExtractorCommands,
  benchPlaceCommands,
  buildGameData,
  createSimRunner,
  createWorld,
} from './sim/index';
import { initDebugOverlay } from './ui/debug';
import { initFeedback } from './ui/feedback';
import { initResearchPanel, lockedMachines } from './ui/research';
import { initToolbar } from './ui/toolbar';

/** Journal des commandes refusées (dev uniquement). */
function logRefusal(cmd: Command, result: CommandResult, tick: number): void {
  if (!result.ok) {
    console.debug(`FORGE : commande refusée au tick ${tick} (${result.reason})`, cmd);
  }
}

/** Paramètre d'URL entier ≥ `min`, sinon `fallback`. */
function readIntParam(params: URLSearchParams, name: string, min: number, fallback: number): number {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  const params = new URLSearchParams(location.search);

  const data = buildGameData({ eras, items, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance });
  const seed = readIntParam(params, 'seed', 0, DEFAULT_WORLD_SEED);
  const world = createWorld(data, { seed });

  const renderer = await initRenderer(host, world, data);
  const feedback = initFeedback(host);
  const runner = createSimRunner(world, data, (cmd, result, tick) => {
    if (result.ok) return;
    feedback.showRefusal(result.reason);
    if (import.meta.env.DEV) logRefusal(cmd, result, tick);
  });
  const input = initInput(
    renderer.canvas,
    world,
    (camera) => renderer.setCamera(camera),
    (cmd) => runner.enqueue(cmd),
    (preview) => renderer.setBeltPreview(preview),
  );
  const toolbar = initToolbar(
    host,
    data,
    (tool) => input.setTool(tool),
    () => feedback.showRefusal('locked'),
  );
  const researchPanel = initResearchPanel(host, world, data, (done) => toolbar.setLocked(lockedMachines(data, done)));

  const bench = readIntParam(params, 'bench', 1, 0);
  if (bench > 0) {
    for (const cmd of benchPlaceCommands(world.grid, bench)) runner.enqueue(cmd);
  }
  const benchx = readIntParam(params, 'benchx', 1, 0);
  if (benchx > 0) {
    for (const cmd of benchExtractorCommands(world, data, benchx)) runner.enqueue(cmd);
  }
  const benchb = readIntParam(params, 'benchb', 1, 0);
  if (benchb > 0) {
    for (const cmd of benchBeltCommands(world, data, benchb)) runner.enqueue(cmd);
    // Préchauffage par ticks : le 1er applique les commandes, les suivants remplissent les boucles.
    for (let i = 0; i < BENCH_BELT_PREWARM_TICKS + 1; i++) runner.advance(TICK_MS);
  }
  if (bench > 0 || benchx > 0 || benchb > 0 || params.get('debug') === '1') {
    initDebugOverlay(host, world);
  }

  let last = performance.now();
  const frame = (now: number): void => {
    runner.advance(Math.max(0, now - last));
    last = now;
    renderer.setAlpha(runner.alpha());
    researchPanel.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err: unknown) => {
  console.error(err);
});
