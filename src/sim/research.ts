/**
 * FORGE — recherche (F1.4) : livraisons aux labos et verrouillage des machines.
 * Règles : voir `ResearchDef` et `ResearchState` dans src/core/types/ (data.ts, world.ts).
 *
 * - N'importe que `../core/types` et `./x`.
 * - Arithmétique entière, aucune allocation en régime établi.
 */
import type { GameData, ItemId, MachineId, WorldState } from '../core/types';
import { addToStacks, stackCount } from './crafters';

/** Vrai si `machine` est débloquée par une recherche pas encore terminée. */
export function isMachineLocked(world: Readonly<WorldState>, data: Readonly<GameData>, machine: MachineId): boolean {
  const list = data.research;
  for (let i = world.research.done; i < list.length; i += 1) {
    if (list[i]?.unlocks.includes(machine)) return true;
  }
  return false;
}

/**
 * Livre un objet à la recherche en cours (mutation) ; renvoie vrai s'il est
 * consommé. Refusé si la recherche ne le demande pas (ou plus), ou si tout est
 * terminé. La recherche se termine sur la dernière livraison.
 */
export function offerToLab(world: WorldState, data: Readonly<GameData>, item: ItemId): boolean {
  const state = world.research;
  const def = data.research[state.done];
  if (def === undefined) return false;
  const cost = data.balance.research[def.id];
  if (cost === undefined) return false;

  let wanted = false;
  for (let i = 0; i < cost.length; i += 1) {
    const s = cost[i];
    if (s !== undefined && s.item === item) wanted = stackCount(state.delivered, item) < s.count;
  }
  if (!wanted) return false;
  addToStacks(state.delivered, item, 1);

  for (let i = 0; i < cost.length; i += 1) {
    const s = cost[i];
    if (s !== undefined && stackCount(state.delivered, s.item) < s.count) return true;
  }
  state.done += 1;
  state.delivered.length = 0;
  return true;
}
