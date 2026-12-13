/**
 * FORGE — boucle à pas fixe, sans horloge.
 *
 * Le runner reçoit le temps écoulé (ms) de l'extérieur ; il ne lit aucune
 * horloge. Ordre d'un tick : 1) commandes en file (FIFO) via
 * `applyCommand` ; 2) `step(world, data)`. Une commande mise en file pendant un tick
 * n'est appliquée qu'au tick suivant.
 */
import { TICK_MS } from '../core/types';
import type { Command, CommandResult, GameData, WorldState } from '../core/types';
import { applyCommand } from './commands';
import { step } from './world';

/** Plafond de rattrapage par appel à `advance` ; l'excédent de temps est jeté. */
export const MAX_TICKS_PER_FRAME = 5;

export interface SimRunner {
  enqueue(cmd: Command): void;
  /** Avance de `elapsedMs` (≥ 0) ; renvoie le nombre de ticks exécutés (≤ MAX_TICKS_PER_FRAME). */
  advance(elapsedMs: number): number;
  /** Fraction du prochain tick déjà écoulée, acc / TICK_MS, dans [0, 1). */
  alpha(): number;
}

export function createSimRunner(
  world: WorldState,
  data: Readonly<GameData>,
  onResult?: (cmd: Command, result: CommandResult, tick: number) => void,
): SimRunner {
  // Double tampon : aucune allocation par tick. `enqueue` pousse toujours dans
  // `queue` ; pendant l'application, `queue` est le tampon vide, donc une
  // commande mise en file pendant un tick attend le tick suivant.
  let queue: Command[] = [];
  let pending: Command[] = [];
  let acc = 0;

  function runTick(): void {
    if (queue.length > 0) {
      const swap = pending;
      pending = queue;
      queue = swap;
      for (let i = 0; i < pending.length; i += 1) {
        const cmd = pending[i] as Command;
        const res = applyCommand(world, cmd, data);
        onResult?.(cmd, res, world.tick);
      }
      pending.length = 0;
    }
    step(world, data);
  }

  return {
    enqueue(cmd: Command): void {
      queue.push(cmd);
    },
    advance(elapsedMs: number): number {
      if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 0;
      acc += elapsedMs;
      let ticks = 0;
      while (acc >= TICK_MS && ticks < MAX_TICKS_PER_FRAME) {
        runTick();
        acc -= TICK_MS;
        ticks += 1;
      }
      if (acc >= TICK_MS) acc %= TICK_MS;
      return ticks;
    },
    alpha(): number {
      const a = acc / TICK_MS;
      return a >= 1 ? 0 : a < 0 ? 0 : a;
    },
  };
}
