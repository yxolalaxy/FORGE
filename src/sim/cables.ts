/**
 * FORGE — câbles souterrains : pose, retrait et règle « une seule sorte de
 * source par réseau ».
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type { CommandRejectReason, GameData, MachineId, TileCoord, WorldState } from '../core/types';
import { findMachineDef } from './data';
import { islandRefusal } from './island';

/** Appelle `visit` sur les voisines (côtés) de la case `i`. */
export function forEachNeighbor(i: number, width: number, height: number, visit: (n: number) => void): void {
  const x = i % width;
  if (i >= width) visit(i - width);
  if (x < width - 1) visit(i + 1);
  if (i < width * (height - 1)) visit(i + width);
  if (x > 0) visit(i - 1);
}

/**
 * Vrai si, avec les câbles `added` (et le générateur `extra` en plus), un réseau
 * passant par une case de `starts` réunirait deux sortes de sources.
 */
export function mixesSources(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  starts: readonly number[],
  added: ReadonlySet<number>,
  extra?: { cells: readonly number[]; machine: MachineId },
): boolean {
  const { width, height } = world.grid;
  const sources = new Map<number, MachineId>();
  for (const m of world.machines) {
    if (findMachineDef(data, m.machine)?.kind !== 'generator') continue;
    const size = m.size ?? 1;
    for (let dy = 0; dy < size; dy += 1) {
      for (let dx = 0; dx < size; dx += 1) sources.set((m.y + dy) * width + m.x + dx, m.machine);
    }
  }
  if (extra !== undefined) for (const c of extra.cells) sources.set(c, extra.machine);
  const seen = new Set<number>();
  for (const start of starts) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack = [start];
    let source: MachineId | undefined;
    for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
      const s = sources.get(i);
      if (s !== undefined) {
        if (source !== undefined && source !== s) return true;
        source = s;
      }
      forEachNeighbor(i, width, height, (n) => {
        if (seen.has(n) || (!added.has(n) && !world.cables[n])) return;
        seen.add(n);
        stack.push(n);
      });
    }
  }
  return false;
}

/**
 * Index des cases d'un tracé, sans doublon, ou la raison du refus. `outside`
 * reçoit la 1re raison « hors des parcelles défrichées » : sans lui, une telle
 * case refuse le tracé ; avec lui, elle est ignorée (retrait).
 */
function cableCells(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  cells: readonly TileCoord[],
  outside?: { reason: 'sea' | 'notCleared' | null },
): Set<number> | CommandRejectReason {
  if (!Array.isArray(cells) || cells.length === 0) return 'emptyPath';
  const { width, height } = world.grid;
  const out = new Set<number>();
  for (const c of cells) {
    const x = c?.x;
    const y = c?.y;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return 'invalidCoord';
    if (x < 0 || y < 0 || x >= width || y >= height) return 'outOfBounds';
    const reason = islandRefusal(world, data, x, y);
    if (reason !== null) {
      if (outside === undefined) return reason;
      outside.reason ??= reason;
      continue;
    }
    out.add(y * width + x);
  }
  return out;
}

/** Pose les câbles (mutation) ; renvoie la raison du refus, ou null. */
export function placeCables(world: WorldState, data: Readonly<GameData>, cells: readonly TileCoord[]): CommandRejectReason | null {
  const set = cableCells(world, data, cells);
  if (typeof set === 'string') return set;
  const added = new Set<number>();
  for (const i of set) if (!world.cables[i]) added.add(i);
  if (added.size === 0) return null;
  if (mixesSources(world, data, [...added], added)) return 'mixedSources';
  const price = added.size * data.balance.economy.cableCost;
  if (price > world.gold) return 'notEnoughGold';
  world.gold -= price;
  for (const i of added) world.cables[i] = 1;
  world.revision += 1;
  return null;
}

/** Retire les câbles (mutation) ; renvoie la raison du refus, ou null. */
export function removeCables(world: WorldState, data: Readonly<GameData>, cells: readonly TileCoord[]): CommandRejectReason | null {
  const outside: { reason: 'sea' | 'notCleared' | null } = { reason: null };
  const set = cableCells(world, data, cells, outside);
  if (typeof set === 'string') return set;
  let removed = 0;
  for (const i of set) {
    if (!world.cables[i]) continue;
    delete world.cables[i];
    removed += 1;
  }
  if (removed === 0) return outside.reason ?? 'empty';
  world.gold += Math.floor((removed * data.balance.economy.cableCost) / 2);
  world.revision += 1;
  return null;
}
