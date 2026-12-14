/**
 * FORGE — annulation : différence entre le monde avant et après une commande.
 * L'historique vit hors du monde (session seulement, jamais sauvegardé).
 * Coût proportionnel aux constructions, payé une fois par commande.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { TILE_BLOCK } from '../core/types';
import type { CellMap, CommandRejectReason, MachineState, PieceCost, WorldState } from '../core/types';
import { rebuildBelts } from './belts';

const MAPS = ['tiles', 'beltDirs', 'beltKinds', 'tunnels', 'cables', 'cleared'] as const;
type MapName = (typeof MAPS)[number];

/** Nombre d'actions annulables. */
export const UNDO_LIMIT = 20;

export interface Snapshot {
  maps: Record<MapName, CellMap>;
  machines: MachineState[];
  gold: number;
  pieces: PieceCost;
  rabais: Record<string, number>;
}

export interface Change {
  cells: Array<[MapName, number, number | undefined]>;
  /** Machines posées par la commande. */
  added: number[];
  /** Machines démolies, telles qu'elles étaient. */
  removed: MachineState[];
  /** Machines tournées ou améliorées : valeurs d'avant. */
  modified: Array<Pick<MachineState, 'id' | 'dir' | 'level' | 'paid'>>;
  /** Or dépensé par la commande (négatif : or reçu). */
  gold: number;
  /** Pièces dépensées par la commande. */
  pieces: PieceCost;
  /** Rabais consommés par la commande. */
  rabais?: Record<string, number>;
}

const copyStacks = (list: MachineState['buffer']): MachineState['buffer'] => list.map((s) => ({ ...s }));
const copyMachine = (m: Readonly<MachineState>): MachineState => ({ ...m, input: copyStacks(m.input), buffer: copyStacks(m.buffer) });

export function takeSnapshot(world: Readonly<WorldState>): Snapshot {
  const maps = {} as Record<MapName, CellMap>;
  for (const name of MAPS) {
    const map = world[name];
    maps[name] = Array.isArray(map) ? (map as number[]).slice() : { ...(map ?? {}) };
  }
  return { maps, machines: world.machines.map(copyMachine), gold: world.gold, pieces: { ...world.pieces }, rabais: { ...world.rabais } };
}

export function changeSince(before: Readonly<Snapshot>, world: Readonly<WorldState>): Change {
  const cells: Change['cells'] = [];
  for (const name of MAPS) {
    const old = before.maps[name];
    const now: CellMap = world[name] ?? {};
    for (const key in old) if (old[key] !== now[key]) cells.push([name, Number(key), old[key]]);
    for (const key in now) if (!(key in old)) cells.push([name, Number(key), undefined]);
  }
  const current = new Map(world.machines.map((m) => [m.id, m]));
  const removed: MachineState[] = [];
  const modified: Change['modified'] = [];
  for (const m of before.machines) {
    const now = current.get(m.id);
    if (now === undefined) removed.push(m);
    else if (now.dir !== m.dir || now.level !== m.level || now.paid !== m.paid) {
      modified.push({ id: m.id, dir: m.dir, level: m.level, paid: m.paid });
    }
    current.delete(m.id);
  }
  const pieces: PieceCost = {};
  for (const [id, n] of Object.entries(before.pieces)) {
    const spent = n - (world.pieces?.[id] ?? 0);
    if (spent !== 0) pieces[id] = spent;
  }
  const rabais: Record<string, number> = {};
  for (const [id, pct] of Object.entries(before.rabais)) if (world.rabais?.[id] === undefined) rabais[id] = pct;
  return { rabais, cells, added: [...current.keys()], removed, modified, gold: before.gold - world.gold, pieces };
}

/** Défait un changement (mutation) ; renvoie la raison du refus, ou null. */
export function revert(world: WorldState, change: Readonly<Change>): CommandRejectReason | null {
  if (world.gold + change.gold < 0) return 'notEnoughGold';
  if (change.rabais && Object.keys(change.rabais).length > 0) world.rabais = { ...world.rabais, ...change.rabais };
  // Pièces rendues par une démolition puis dépensées : impossible de les reprendre.
  if (Object.entries(change.pieces).some(([id, n]) => (world.pieces?.[id] ?? 0) + n < 0)) return 'notEnoughPieces';
  world.gold += change.gold;
  for (const [id, n] of Object.entries(change.pieces)) {
    const inventory = (world.pieces ??= {});
    inventory[id] = (inventory[id] ?? 0) + n;
  }
  for (const [name, key, value] of change.cells) {
    const map = (world[name] ??= {});
    if (value === undefined) delete map[key];
    else map[key] = value;
    // Une construction rétablie chasse le socle posé entre-temps.
    if (name === 'tiles' && value !== TILE_BLOCK) delete world.socles?.[key];
  }
  world.machines = world.machines.filter((m) => !change.added.includes(m.id));
  for (const old of change.modified) {
    const m = world.machines.find((o) => o.id === old.id);
    if (m === undefined) continue;
    m.dir = old.dir;
    if (old.level === undefined) delete m.level;
    else m.level = old.level;
    if (old.paid === undefined) delete m.paid;
    else m.paid = old.paid;
  }
  if (change.removed.length > 0) {
    world.machines.push(...change.removed.map(copyMachine));
    world.machines.sort((a, b) => a.id - b.id);
  }
  world.revision += 1;
  rebuildBelts(world);
  return null;
}

const histories = new WeakMap<WorldState, Change[]>();

export function canUndo(world: WorldState): boolean {
  return (histories.get(world)?.length ?? 0) > 0;
}

export function remember(world: WorldState, change: Change): void {
  let list = histories.get(world);
  if (list === undefined) histories.set(world, (list = []));
  list.push(change);
  if (list.length > UNDO_LIMIT) list.shift();
}

/** Annule la dernière action ; elle reste dans l'historique si c'est refusé. */
export function undo(world: WorldState): CommandRejectReason | null {
  const list = histories.get(world);
  const last = list?.[list.length - 1];
  if (last === undefined) return 'nothingToUndo';
  const reason = revert(world, last);
  if (reason === null) list?.pop();
  return reason;
}
