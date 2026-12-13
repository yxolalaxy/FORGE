/**
 * FORGE — avancement du joueur : les commandes et les nouvelles grossissent avec
 * le nombre de recherches terminées (paliers de data/balance).
 *
 * - N'importe que `../core/types`.
 */
import type { ProgressTier, WorldState } from '../core/types';

/** Dernier palier atteint (liste croissante, premier à 0). */
export function tierFor<T extends ProgressTier>(world: Readonly<WorldState>, tiers: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const t of tiers) if (t.research <= world.research.done.length) best = t;
  return best;
}
