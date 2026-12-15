/**
 * FORGE — avancement du joueur : les commandes et les nouvelles grossissent avec
 * le nombre de recherches terminées et de maisons visitées qui débloquent
 * quelque chose (archipel, étape 2) (paliers de data/balance, champ `research`).
 *
 * - N'importe que `../core/types`.
 */
import type { GameData, ProgressTier, WorldState } from '../core/types';

/** Dernier palier atteint (liste croissante, premier à 0). */
export function tierFor<T extends ProgressTier>(world: Readonly<WorldState>, data: Readonly<GameData>, tiers: readonly T[]): T | undefined {
  let done = world.research.done.length;
  const houses = data.reperes ?? [];
  for (let i = 0; i < houses.length; i += 1) if (houses[i]!.debloque !== undefined && world.reperes?.[houses[i]!.id]) done += 1;
  let best: T | undefined;
  for (const t of tiers) if (t.research <= done) best = t;
  return best;
}
