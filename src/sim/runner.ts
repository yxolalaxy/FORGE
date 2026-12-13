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
import type { PieceListener } from './pieces';

/** Plafond de rattrapage par appel à `advance` ; l'excédent de temps est jeté. */
export const MAX_TICKS_PER_FRAME = 5;
/** Plus grande vitesse acceptée par `setSpeed` (mode admin). */
export const MAX_SPEED = 20;

export interface SimRunner {
  enqueue(cmd: Command): void;
  /** Avance de `elapsedMs` (≥ 0) ; renvoie le nombre de ticks exécutés (≤ MAX_TICKS_PER_FRAME × vitesse). */
  advance(elapsedMs: number): number;
  /** Fraction du prochain tick déjà écoulée, acc / TICK_MS, dans [0, 1). */
  alpha(): number;
  /**
   * Multiplie le temps écoulé (entier de 1 à MAX_SPEED, sinon sans effet). Le
   * pas reste fixe : seul le nombre de ticks par image change.
   */
  setSpeed(speed: number): void;
}

export function createSimRunner(
  world: WorldState,
  data: Readonly<GameData>,
  onResult?: (cmd: Command, result: CommandResult, tick: number) => void,
  onPiece?: PieceListener,
): SimRunner {
  // Double tampon : aucune allocation par tick. `enqueue` pousse toujours dans
  // `queue` ; pendant l'application, `queue` est le tampon vide, donc une
  // commande mise en file pendant un tick attend le tick suivant.
  let queue: Command[] = [];
  let pending: Command[] = [];
  let acc = 0;
  let speed = 1;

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
    step(world, data, onPiece);
  }

  return {
    enqueue(cmd: Command): void {
      queue.push(cmd);
    },
    advance(elapsedMs: number): number {
      if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 0;
      acc += elapsedMs * speed;
      const max = MAX_TICKS_PER_FRAME * speed;
      let ticks = 0;
      while (acc >= TICK_MS && ticks < max) {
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
    setSpeed(next: number): void {
      if (Number.isInteger(next) && next >= 1 && next <= MAX_SPEED) speed = next;
    },
  };
}
