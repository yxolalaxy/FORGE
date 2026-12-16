/**
 * FORGE — projets de livraison (data/projets.json) : lots pris dans les
 * entrepôts, en plusieurs fois, puis récompense.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { storedCount } from '../core/types';
import type { CommandRejectReason, GameData, ProjectDef, ProjectState, WorldState } from '../core/types';
import { bridgeOfProject, isBridgeBlocked } from './bridges';
import { openBank, takeStored } from './island';

function stateOf(world: WorldState, id: string): ProjectState {
  return ((world.projets ??= {})[id] ??= { livre: {} });
}

function finish(world: WorldState, data: Readonly<GameData>, def: Readonly<ProjectDef>): void {
  stateOf(world, def.id).termine = 1;
  const { or = 0, pieces = {}, rive } = def.recompense;
  world.gold += or;
  for (const [id, n] of Object.entries(pieces)) {
    const inventory = (world.pieces ??= {});
    inventory[id] = (inventory[id] ?? 0) + n;
  }
  // Le pont ouvre sa rive, un passage sa région de destination.
  if (rive !== undefined || data.passages?.some((p) => p.projet === def.id)) openBank(world, data, def.id);
}

/** Livre ce que les entrepôts contiennent (mutation) ; raison du refus, ou null. */
export function deliverProject(world: WorldState, data: Readonly<GameData>, id: string): CommandRejectReason | null {
  const def = data.projets?.find((p) => p.id === id);
  if (def === undefined || world.projets?.[id]?.termine) return 'empty';
  // Le pont mène à une île pas encore construite : le passeur ne prend rien.
  const bridge = bridgeOfProject(data, id);
  if (bridge !== undefined && isBridgeBlocked(data, bridge)) return 'locked';
  if (def.quete !== undefined && (world.quetes?.etape[def.quete.id] ?? 0) < def.quete.etape) return 'locked';
  const given = def.lots.map((l) => Math.max(0, Math.min(l.qte - (world.projets?.[id]?.livre[l.objet] ?? 0), storedCount(world, data, l.objet))));
  if (given.every((n) => n === 0)) return 'notEnoughItems';
  const state = stateOf(world, id);
  def.lots.forEach((l, i) => {
    const n = given[i]!;
    if (n === 0) return;
    takeStored(world, data, l.objet, n);
    state.livre[l.objet] = (state.livre[l.objet] ?? 0) + n;
  });
  if (def.lots.every((l) => (state.livre[l.objet] ?? 0) >= l.qte)) finish(world, data, def);
  return null;
}

/** Admin : termine tous les projets sans rien prendre. Faux s'il n'en restait aucun. */
export function completeAllProjects(world: WorldState, data: Readonly<GameData>): boolean {
  const open = (data.projets ?? []).filter((p) => !world.projets?.[p.id]?.termine);
  for (const def of open) finish(world, data, def);
  return open.length > 0;
}
