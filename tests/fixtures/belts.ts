/**
 * Aides de test pour les tapis (F1.2). Lecture seule du monde, sauf
 * `placeLine` qui passe par `applyCommand` (jamais d'écriture directe).
 */
import { expect } from 'vitest';
import { BELT_UNITS_PER_TILE, segmentLength } from '../../src/core/types';
import type { BeltCell, CommandResult, GameData, ItemId, WorldState } from '../../src/core/types';
import { applyCommand, checkBelts } from '../../src/sim/index';

const U = BELT_UNITS_PER_TILE;

/** Pose un tracé par une commande placeBelts ; échoue si refusée ou si checkBelts n'est pas vide. */
export function placeLine(world: WorldState, cells: BeltCell[], data: Readonly<GameData>): void {
  const res: CommandResult = applyCommand(world, { type: 'placeBelts', cells }, data);
  expect(res).toEqual({ ok: true });
  expect(checkBelts(world)).toEqual([]);
}

/** Position absolue d'un objet : case (index de grille) + décalage dans la case. */
export interface AbsItem {
  tile: number;
  o: number;
  item: ItemId;
}

/**
 * Positions absolues de tous les objets (règle « Géométrie d'un objet » de la
 * note), triées par (case, décalage, objet) pour comparer des multiensembles.
 */
export function absItems(world: Readonly<WorldState>): AbsItem[] {
  const out: AbsItem[] = [];
  for (const seg of world.belts) {
    const L = seg.tiles.length;
    let p = L * U;
    for (let k = 0; k < seg.items.length; k += 1) {
      p -= seg.gaps[k] ?? 0;
      const c = Math.min(Math.floor(p / U), L - 1);
      out.push({ tile: seg.tiles[c] as number, o: p - c * U, item: seg.items[k] as ItemId });
    }
  }
  out.sort((a, b) => a.tile - b.tile || a.o - b.o || a.item.localeCompare(b.item));
  return out;
}

/** Nombre total d'objets sur les tapis. */
export function beltItemCount(world: Readonly<WorldState>): number {
  let n = 0;
  for (const s of world.belts) n += s.items.length;
  return n;
}

/** Somme des objets dans les tampons des machines. */
export function bufferCount(world: Readonly<WorldState>): number {
  let n = 0;
  for (const m of world.machines) for (const s of m.buffer) n += s.count;
  return n;
}

/** Index du segment qui contient la case (x, y), ou −1. */
export function segmentOf(world: Readonly<WorldState>, x: number, y: number): number {
  const t = y * world.grid.width + x;
  return world.belts.findIndex((s) => s.tiles.includes(t));
}

/**
 * Injecte des objets dans un segment (mise en place de test, géométrie
 * cohérente vérifiée par checkBelts) : `positions` = positions depuis le
 * début du segment, de la tête vers la queue (décroissantes).
 */
export function injectItems(world: WorldState, seg: number, items: ItemId[], positions: number[]): void {
  const s = world.belts[seg];
  if (!s) throw new Error(`segment ${seg} absent`);
  const len = segmentLength(s);
  const gaps: number[] = [];
  let prev = len;
  for (const p of positions) {
    gaps.push(prev - p);
    prev = p;
  }
  s.items = [...items];
  s.gaps = gaps;
  s.tailGap = prev;
  expect(checkBelts(world)).toEqual([]);
}
