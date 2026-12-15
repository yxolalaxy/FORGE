/**
 * FORGE — recherche (F1.4, arbre F2) : choix, livraisons aux labos et
 * verrouillage des machines. Règles : voir `ResearchDef` et `ResearchState`
 * dans src/core/types/ (data.ts, world.ts).
 *
 * - N'importe que `../core/types` et `./x`.
 * - Arithmétique entière, aucune allocation en régime établi.
 */
import type {
  CommandRejectReason,
  GameData,
  ItemId,
  MachineId,
  ResearchDef,
  ResearchId,
  WorldState,
} from '../core/types';
import { discountedCount, houseLocked, isResearchHidden } from '../core/types';
import { addToStacks, stackCount } from './crafters';

export function findResearch(data: Readonly<GameData>, id: ResearchId): ResearchDef | undefined {
  const list = data.research;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i]?.id === id) return list[i];
  }
  return undefined;
}

/** Vrai si `machine` attend une recherche pas encore acquise ou la visite de sa maison. */
export function isMachineLocked(world: Readonly<WorldState>, data: Readonly<GameData>, machine: MachineId): boolean {
  if (houseLocked(world, data, 'machines', machine)) return true;
  const list = data.research;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i] as ResearchDef;
    if (r.unlocks.includes(machine) && !world.research.done.includes(r.id)) return true;
  }
  return false;
}

/** F2.3 — vrai si le niveau de machine `level` attend une recherche. */
export function isLevelLocked(world: Readonly<WorldState>, data: Readonly<GameData>, level: number): boolean {
  const list = data.research;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i] as ResearchDef;
    if (r.unlocksLevel === level && !world.research.done.includes(r.id)) return true;
  }
  return false;
}

/** Vrai si tout le coût de `id` a été livré. */
function isPaid(world: Readonly<WorldState>, data: Readonly<GameData>, id: ResearchId): boolean {
  const cost = data.balance.research[id];
  const got = world.research.progress[id];
  if (cost === undefined || got === undefined) return false;
  for (let i = 0; i < cost.length; i += 1) {
    const s = cost[i];
    if (s !== undefined && stackCount(got, s.item) < discountedCount(world, id, s.count)) return false;
  }
  return true;
}

function complete(world: WorldState, id: ResearchId): void {
  const state = world.research;
  state.done.push(id);
  delete state.progress[id];
  if (state.active === id) state.active = null;
}

/** Acquiert la recherche en cours si son coût (baissé) est déjà livré. */
export function settleResearch(world: WorldState, data: Readonly<GameData>): void {
  const id = world.research.active;
  if (id !== null && isPaid(world, data, id)) complete(world, id);
}

/**
 * Choisit la recherche en cours (mutation) ; renvoie la raison du refus, ou
 * null. Une recherche déjà payée (coût baissé depuis) est acquise aussitôt.
 */
export function selectResearch(
  world: WorldState,
  data: Readonly<GameData>,
  id: ResearchId,
): CommandRejectReason | null {
  const def = findResearch(data, id);
  if (def === undefined) return 'unknownResearch';
  const state = world.research;
  if (state.done.includes(id)) return 'researchDone';
  if (isResearchHidden(world, data, id) || !def.requires.every((need) => state.done.includes(need))) return 'researchLocked';
  if (isPaid(world, data, id)) {
    complete(world, id);
    world.revision += 1;
  } else if (state.active !== id) {
    state.active = id;
    world.revision += 1;
  }
  return null;
}

/** Acquiert toutes les recherches (mode admin). */
export function completeAllResearch(world: WorldState, data: Readonly<GameData>): void {
  const state = world.research;
  for (const r of data.research) {
    if (!state.done.includes(r.id)) state.done.push(r.id);
  }
  state.active = null;
  state.progress = {};
}

/**
 * Livre un objet à la recherche choisie (mutation) ; renvoie vrai s'il est
 * consommé. Refusé si aucune n'est choisie ou si elle ne le demande pas (ou
 * plus). La recherche est acquise à la dernière livraison.
 */
export function offerToLab(world: WorldState, data: Readonly<GameData>, item: ItemId): boolean {
  const state = world.research;
  const id = state.active;
  if (id === null) return false;
  const cost = data.balance.research[id];
  if (cost === undefined) return false;
  // Coût baissé depuis les livraisons (données modifiées) : rien à attendre.
  if (isPaid(world, data, id)) {
    complete(world, id);
    return false;
  }

  let got = state.progress[id];
  for (let i = 0; i < cost.length; i += 1) {
    const s = cost[i];
    if (s === undefined || s.item !== item) continue;
    if (got !== undefined && stackCount(got, item) >= discountedCount(world, id, s.count)) return false;
    if (got === undefined) got = state.progress[id] = [];
    addToStacks(got, item, 1);
    if (isPaid(world, data, id)) complete(world, id);
    return true;
  }
  return false;
}
