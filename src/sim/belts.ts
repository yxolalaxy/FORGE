/**
 * FORGE — tapis par segments (F1.2).
 *
 * Voir docs/handoff/f1.2-tapis.md (« Segmentation canonique », « Mouvement »,
 * « Ordre d'un tick ») et la section « Tapis » de src/core/types/belts.ts.
 *
 * - N'importe que `../core/types` et `./x` : aucun DOM, horloge, rendu ni JSON.
 * - Arithmétique entière uniquement.
 * - `stepBelts` ne parcourt jamais tous les objets d'un segment : une file
 *   libre ne modifie qu'un écart par tick (O(1) amorti par segment).
 */
import {
  BELT_PLAIN,
  BELT_SPLITTER,
  BELT_TUNNEL_IN,
  BELT_TUNNEL_OUT,
  BELT_UNITS_PER_TILE,
  capacityOf,
  DIRECTION_DX,
  DIRECTION_DY,
  portOffset,
  segmentLength,
  TILE_BELT,
  TILE_MACHINE,
} from '../core/types';
import type { BeltSegment, GameData, ItemId, ItemStack, MachineState, WorldState } from '../core/types';
import { addToStacks, offerToCrafter, totalCount } from './crafters';
import { offerToLab } from './research';
import { discoverItem, sellItem } from './market';
import { crewBonus } from './equipage';
import { offerToGenerator } from './energy';
import { findMachineDef } from './data';
import { deliverToOrder } from './orders';

const U = BELT_UNITS_PER_TILE;

// ---------------------------------------------------------------------------
// Géométrie
// ---------------------------------------------------------------------------

/** Case de sortie (index) d'une case (x, y) orientée `dir`, ou −1 hors grille / sens invalide. */
function outTile(width: number, height: number, x: number, y: number, dir: number): number {
  const dx = DIRECTION_DX[dir as 0];
  const dy = DIRECTION_DY[dir as 0];
  if (dx === undefined || dy === undefined) return -1;
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= width || ny >= height) return -1;
  return ny * width + nx;
}

/** Index de la case de sortie d'une machine, ou −1. */
export function machineOutputTile(world: Readonly<WorldState>, m: Readonly<MachineState>): number {
  const { width, height } = world.grid;
  if (!Number.isInteger(m.x) || !Number.isInteger(m.y)) return -1;
  if (m.x < 0 || m.y < 0 || m.x >= width || m.y >= height) return -1;
  const [dx, dy] = portOffset(m.size ?? 1, m.dir);
  return outTile(width, height, m.x + dx, m.y + dy, m.dir);
}

const kindOf = (world: Readonly<WorldState>, t: number): number => world.beltKinds?.[t] ?? BELT_PLAIN;

/** Sorties d'un splitter : au plus trois cases, devant, droite puis gauche (voir le contrat). */
function splitterOutputs(world: Readonly<WorldState>, t: number, slots?: number[]): number[] {
  const { width, height } = world.grid;
  const d = world.beltDirs[t] ?? 0;
  const x = t % width;
  const y = (t - x) / width;
  const out: number[] = [];
  for (const turn of [0, 1, 3]) {
    const slot = turn === 3 ? 2 : turn;
    const side = (d + turn) % 4;
    const o = outTile(width, height, x, y, side);
    if (o < 0 || world.tiles[o] !== TILE_BELT) continue;
    const od = world.beltDirs[o] ?? 0;
    const k = kindOf(world, o);
    if (k === BELT_TUNNEL_OUT) continue;
    // Splitter ou entrée de souterrain : seulement par leur arrière.
    const leaves = turn === 0 && k === BELT_PLAIN ? od !== (d + 2) % 4 : od === side;
    if (leaves) {
      out.push(o);
      slots?.push(slot);
    }
  }
  return out;
}

/** succ(t) de la segmentation canonique, ou −1. Suppose tiles[t] = TILE_BELT. */
function succOf(world: Readonly<WorldState>, t: number): number {
  const { width, height } = world.grid;
  const kind = kindOf(world, t);
  if (kind === BELT_SPLITTER) return -1; // ses sorties : `splitterOutputs`
  if (kind === BELT_TUNNEL_IN) return world.tunnels?.[t] ?? -1;
  const d = world.beltDirs[t] ?? 0;
  const x = t % width;
  const y = (t - x) / width;
  const o = outTile(width, height, x, y, d);
  if (o < 0 || world.tiles[o] !== TILE_BELT) return -1;
  const od = world.beltDirs[o] ?? 0;
  const ok = kindOf(world, o);
  if (ok === BELT_TUNNEL_OUT) return -1;
  if (ok !== BELT_PLAIN) return od === d ? o : -1;
  return od === (d + 2) % 4 ? -1 : o;
}

/** Topologie d'un segment (sans objets). */
interface SegmentShape {
  tiles: number[];
  next: number;
  hidden?: number;
  outs?: number[];
  /** Filtre de chaque sortie de `outs` (null : le reste). */
  filters?: Array<string | null>;
}

/**
 * Segmentation canonique de la géométrie (fonction pure) : segments triés par
 * tiles[0] croissant, avec `next`.
 */
/** Index des cases tapis, croissants (tableau dense ou stockage creux). */
export function beltTiles(world: Readonly<WorldState>): number[] {
  const out: number[] = [];
  for (const key in world.tiles) {
    if (world.tiles[key] === TILE_BELT) out.push(Number(key));
  }
  return out.sort((a, b) => a - b);
}

function computeSegmentation(world: Readonly<WorldState>): SegmentShape[] {
  const cells = beltTiles(world);
  const succ = new Map<number, number>();
  // Nombre de fournisseurs tapis / machines de chaque case.
  const beltFeeders = new Map<number, number>();
  const machineFeeders = new Set<number>();
  for (const t of cells) {
    const s = succOf(world, t);
    if (s < 0) continue;
    succ.set(t, s);
    beltFeeders.set(s, (beltFeeders.get(s) ?? 0) + 1);
  }
  const machines = world.machines;
  for (let j = 0; j < machines.length; j += 1) {
    const m = machines[j];
    if (m === undefined) continue;
    const o = machineOutputTile(world, m);
    if (o >= 0) machineFeeders.add(o);
  }
  // Débuts imposés : sorties de splitters et case qui suit un souterrain.
  const forced = new Set<number>();
  for (const t of cells) {
    const k = kindOf(world, t);
    if (k === BELT_SPLITTER) for (const o of splitterOutputs(world, t)) forced.add(o);
    else if (k === BELT_TUNNEL_OUT) forced.add(succ.get(t) ?? -1);
  }
  const isStart = (t: number): boolean => {
    const k = kindOf(world, t);
    if (k === BELT_SPLITTER || k === BELT_TUNNEL_IN) return true;
    if (k === BELT_TUNNEL_OUT) return false;
    return forced.has(t) || !(beltFeeders.get(t) === 1 && !machineFeeders.has(t));
  };

  const visited = new Set<number>();
  const shapes: SegmentShape[] = [];
  // Chaînes ouvertes depuis chaque début, par index croissant.
  for (const t of cells) {
    if (visited.has(t) || !isStart(t)) continue;
    const seg: number[] = [t];
    visited.add(t);
    let cur = t;
    for (;;) {
      const s = succ.get(cur) ?? -1;
      if (s < 0 || visited.has(s) || isStart(s)) break;
      seg.push(s);
      visited.add(s);
      cur = s;
    }
    shapes.push({ tiles: seg, next: -1 });
  }
  // Cycles purs restants, ouverts à leur plus petite case.
  for (const t of cells) {
    if (visited.has(t)) continue;
    const seg: number[] = [t];
    visited.add(t);
    let cur = t;
    for (;;) {
      const s = succ.get(cur) ?? -1;
      if (s < 0 || visited.has(s)) break;
      seg.push(s);
      visited.add(s);
      cur = s;
    }
    shapes.push({ tiles: seg, next: -1 });
  }
  shapes.sort((a, b) => (a.tiles[0] as number) - (b.tiles[0] as number));
  const segAtStart = new Map<number, number>();
  for (let k = 0; k < shapes.length; k += 1) segAtStart.set((shapes[k] as SegmentShape).tiles[0] as number, k);
  for (const sh of shapes) {
    const head = sh.tiles[sh.tiles.length - 1] as number;
    const s = succ.get(head) ?? -1;
    sh.next = s >= 0 ? (segAtStart.get(s) ?? -1) : -1;
    const first = sh.tiles[0] as number;
    const kind = kindOf(world, first);
    if (kind === BELT_SPLITTER) {
      const slots: number[] = [];
      const os = splitterOutputs(world, first, slots);
      const outs: number[] = [];
      const filters: Array<string | null> = [];
      const set = world.splitFilters?.[first];
      for (let k = 0; k < os.length; k += 1) {
        const seg = segAtStart.get(os[k] as number) ?? -1;
        if (seg < 0) continue;
        outs.push(seg);
        filters.push(set?.[slots[k] as number] ?? null);
      }
      sh.outs = outs;
      if (filters.some((f) => f !== null)) sh.filters = filters;
    } else if (kind === BELT_TUNNEL_IN && sh.tiles.length === 2) {
      const gap = (sh.tiles[1] as number) - first;
      const { width } = world.grid;
      sh.hidden = (Math.abs(gap) < width ? Math.abs(gap) : Math.abs(gap) / width) - 1;
    }
  }
  return shapes;
}

// ---------------------------------------------------------------------------
// Recalcul + migration
// ---------------------------------------------------------------------------

/**
 * Recalcule `world.belts` = segmentation canonique de la géométrie, et migre
 * les objets par position absolue (case + décalage dans la case). Les objets
 * dont la case n'est plus un tapis sont perdus. Déterministe.
 */
export function rebuildBelts(world: WorldState): void {
  const shapes = computeSegmentation(world);
  const segOf = new Map<number, number>();
  const idxOf = new Map<number, number>();
  for (let k = 0; k < shapes.length; k += 1) {
    const ts = (shapes[k] as SegmentShape).tiles;
    for (let c = 0; c < ts.length; c += 1) {
      segOf.set(ts[c] as number, k);
      idxOf.set(ts[c] as number, c);
    }
  }
  // Objets migrés par nouveau segment : positions et objets, dans l'ordre
  // (ancien segment, ancien index).
  const pos: number[][] = shapes.map(() => []);
  const its: ItemId[][] = shapes.map(() => []);
  const turns = new Map<number, number>();
  for (const old of world.belts) {
    const L = old.tiles.length + (old.hidden ?? 0);
    if (old.turn !== undefined) turns.set(old.tiles[0] as number, old.turn);
    let p = L * U;
    for (let k = 0; k < old.items.length; k += 1) {
      p -= old.gaps[k] ?? 0;
      let c = Math.floor(p / U);
      if (c > L - 1) c = L - 1;
      if (c < 0) c = 0;
      // Sous terre : l'objet est rattaché à l'entrée, sa position gardée.
      let tile = old.tiles[0] as number;
      let o = p;
      if (old.hidden === undefined) {
        tile = old.tiles[c] as number;
        o = p - c * U;
      } else if (c === L - 1) {
        tile = old.tiles[1] as number;
        o = p - c * U;
      }
      if (world.tiles[tile] !== TILE_BELT) continue;
      const s = segOf.get(tile) ?? -1;
      if (s < 0) continue;
      const sh = shapes[s] as SegmentShape;
      const idx = idxOf.get(tile) ?? 0;
      const np = (sh.hidden !== undefined && idx === 1 ? sh.hidden + 1 : idx) * U + o;
      (pos[s] as number[]).push(Math.min(np, (sh.tiles.length + (sh.hidden ?? 0)) * U));
      (its[s] as ItemId[]).push(old.items[k] as ItemId);
    }
  }
  const belts: BeltSegment[] = [];
  for (let s = 0; s < shapes.length; s += 1) {
    const sh = shapes[s] as SegmentShape;
    const len = (sh.tiles.length + (sh.hidden ?? 0)) * U;
    const ps = pos[s] as number[];
    const is = its[s] as ItemId[];
    const order = ps.map((_, i) => i);
    order.sort((a, b) => (ps[b] as number) - (ps[a] as number) || a - b); // p décroissant, stable
    const items: ItemId[] = [];
    const gaps: number[] = [];
    let prev = len;
    for (const i of order) {
      const p = ps[i] as number;
      gaps.push(prev - p);
      items.push(is[i] as ItemId);
      prev = p;
    }
    const seg: BeltSegment = { tiles: sh.tiles, next: sh.next, items, gaps, tailGap: prev };
    if (sh.hidden !== undefined) seg.hidden = sh.hidden;
    if (sh.outs !== undefined) {
      seg.outs = sh.outs;
      seg.turn = turns.get(sh.tiles[0] as number) ?? 0;
      if (sh.filters !== undefined) seg.filters = sh.filters;
    }
    belts.push(seg);
  }
  world.belts = belts;
}

// ---------------------------------------------------------------------------
// Recherche
// ---------------------------------------------------------------------------

/** Index du segment dont tiles[0] = tile (dichotomie sur `belts` trié), ou −1. */
export function findSegmentStartingAt(world: Readonly<WorldState>, tile: number): number {
  const belts = world.belts;
  let lo = 0;
  let hi = belts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const t0 = (belts[mid] as BeltSegment).tiles[0] as number;
    if (t0 === tile) return mid;
    if (t0 < tile) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Pas de simulation
// ---------------------------------------------------------------------------

/**
 * Cache accélérateur HORS monde : pour chaque segment, borne c ≥ 1 telle que
 * tous les objets d'index 1 ≤ j < c sont compressés (gaps[j] ≤ spacing).
 * Ces objets sont des no-op pour l'algorithme de mouvement, donc les sauter
 * ne change pas le résultat. Un segment absent (monde cloné, recalculé)
 * repart de 1. Invalidé si `spacing` change.
 */
let mobileCache = new WeakMap<BeltSegment, number>();
let cacheSpacing = -1;

/**
 * Index dérivé HORS monde : case → index dans `machines`.
 * Recalculé quand `revision` ou le nombre de machines change.
 */
interface MachineIndex {
  revision: number;
  count: number;
  at: Map<number, number>;
}
const machineIndexes = new WeakMap<WorldState, MachineIndex>();

function machineIndexOf(world: Readonly<WorldState>): Map<number, number> {
  const ms = world.machines;
  let idx = machineIndexes.get(world);
  if (idx === undefined || idx.revision !== world.revision || idx.count !== ms.length) {
    const at = new Map<number, number>();
    const { width } = world.grid;
    for (let j = 0; j < ms.length; j += 1) {
      const m = ms[j];
      if (m === undefined) continue;
      const size = m.size ?? 1;
      for (let dy = 0; dy < size; dy += 1) {
        for (let dx = 0; dx < size; dx += 1) at.set((m.y + dy) * width + m.x + dx, j);
      }
    }
    idx = { revision: world.revision, count: ms.length, at };
    machineIndexes.set(world, idx);
  }
  return idx.at;
}

/**
 * Entrée d'une machine à recette (F1.3) : tente de donner l'objet de tête du
 * segment `seg` (tête arrivée, sans suite) à la machine de sa case de sortie.
 */
function feedMachine(world: WorldState, data: Readonly<GameData>, seg: BeltSegment, item: ItemId): boolean {
  const { width, height } = world.grid;
  const head = seg.tiles[seg.tiles.length - 1] as number;
  const x = head % width;
  const dir = world.beltDirs[head] ?? 0;
  return offerToMachineAt(world, data, outTile(width, height, x, (head - x) / width, dir), item, dir);
}

/**
 * Donne un objet à la machine qui occupe la case `o` (−1 : aucune), venant
 * d'un tapis ou d'une machine orientée `dir` : même règle d'entrée pour les deux
 * (face arrière, `dir` égal au sens de la machine reçue).
 */
function offerToMachineAt(world: WorldState, data: Readonly<GameData>, o: number, item: ItemId, dir: number): boolean {
  if (o < 0 || world.tiles[o] !== TILE_MACHINE) return false;
  const j = machineIndexOf(world).get(o) ?? -1;
  const m = world.machines[j];
  if (m === undefined) return false;
  const def = findMachineDef(data, m.machine);
  if (def === undefined) return false;
  if (def.kind === 'lab') return offerToLab(world, data, item); // aucun côté de sortie
  if (def.kind === 'seller') {
    if (!sellItem(world, data, item, crewBonus(world, 'prixVente'))) return false; // F2.1 : vendu aussitôt
    deliverToOrder(world, data, item);
    return true;
  }
  if (def.kind !== 'crafter' && def.kind !== 'generator' && def.kind !== 'storage') return false;
  const bal = data.balance.machines[m.machine];
  if (bal === undefined) return false;
  if (def.kind === 'generator') return offerToGenerator(m, item, bal, data); // F2.2 : aucun côté de sortie
  // Une seule face d'entrée, à l'arrière : le tapis avance dans le sens de la sortie.
  if (dir !== m.dir) return false;
  if (def.kind === 'storage') {
    if (totalCount(m.buffer) >= capacityOf(bal, m.level)) return false;
    addToStacks(m.buffer, item, 1);
    return true;
  }
  return offerToCrafter(m, item, bal, data);
}

/** Retire et renvoie l'objet arrivé en tête (segment non vide). */
function takeHead(seg: BeltSegment): ItemId {
  const item = seg.items.shift() as ItemId;
  seg.gaps.shift();
  const c = mobileCache.get(seg);
  if (c !== undefined) mobileCache.set(seg, c > 2 ? c - 1 : 1);
  return item;
}

/** Pousse un objet en queue du segment (si tailGap ≥ spacing, vérifié par l'appelant). */
function pushTail(seg: BeltSegment, item: ItemId): void {
  seg.items.push(item);
  seg.gaps.push(seg.tailGap);
  seg.tailGap = 0;
}

/**
 * Phases 2 à 4 d'un tick : mouvement de chaque segment, transferts de tête
 * (et entrées des machines à recette), sorties des machines. Ne touche ni `tiles`, ni `next`, ni `revision`.
 */
export function stepBelts(world: WorldState, data: Readonly<GameData>): void {
  const belts = world.belts;
  const nb = belts.length;
  const { speed, spacing } = data.balance.belts;
  if (spacing !== cacheSpacing) {
    mobileCache = new WeakMap();
    cacheSpacing = spacing;
  }

  // Phase 2 : mouvement.
  for (let s = 0; s < nb; s += 1) {
    const seg = belts[s] as BeltSegment;
    const gaps = seg.gaps;
    const n = gaps.length;
    if (n === 0) continue;
    let budget = speed;
    let k = 0;
    // Tête (min 0).
    const g0 = gaps[0] as number;
    if (g0 > 0) {
      const m = g0 < budget ? g0 : budget;
      gaps[0] = g0 - m;
      seg.tailGap += m;
      budget -= m;
      if (g0 - m === 0) k = 1;
    } else {
      k = 1;
    }
    if (k === 1) {
      const c = mobileCache.get(seg);
      if (c !== undefined && c > 1) k = c;
      while (budget > 0 && k < n) {
        const g = gaps[k] as number;
        const slack = g - spacing;
        if (slack <= 0) {
          k += 1;
          continue;
        }
        const m = slack < budget ? slack : budget;
        gaps[k] = g - m;
        seg.tailGap += m;
        budget -= m;
        if (m === slack) k += 1;
      }
      mobileCache.set(seg, k);
    }
  }

  // Phase 3 : transferts de tête (vers le segment suivant, ou F1.3 vers la
  // machine à recette située après la tête).
  for (let s = 0; s < nb; s += 1) {
    const seg = belts[s] as BeltSegment;
    if (seg.items.length === 0 || seg.gaps[0] !== 0) continue;
    const outs = seg.outs;
    if (outs !== undefined && outs.length > 0) {
      // Splitter : la sortie dont c'est le tour, sinon l'autre si elle a la place.
      // Filtres : un objet filtré ne part que par ses sorties ; les autres par
      // les sorties « le reste » (si le groupe est vide, toutes conviennent).
      const filters = seg.filters;
      const item = seg.items[0] as ItemId;
      let mode = 0; // 0 : toutes, 1 : sorties de cet objet, 2 : sorties sans filtre
      if (filters !== undefined) {
        let match = false;
        let rest = false;
        for (let k = 0; k < outs.length; k += 1) {
          const f = filters[k];
          if (f === item) match = true;
          else if (f === null || f === undefined) rest = true;
        }
        mode = match ? 1 : rest ? 2 : 0;
      }
      for (let k = 0; k < outs.length; k += 1) {
        const at = ((seg.turn ?? 0) + k) % outs.length;
        if (mode !== 0 && filters !== undefined) {
          const f = filters[at] ?? null;
          if (mode === 1 ? f !== item : f !== null) continue;
        }
        const dst = belts[outs[at] as number];
        if (dst === undefined || dst.tailGap < spacing) continue;
        pushTail(dst, takeHead(seg));
        seg.turn = (at + 1) % outs.length;
        break;
      }
      continue;
    }
    if (seg.next < 0) {
      if (feedMachine(world, data, seg, seg.items[0] as ItemId)) takeHead(seg);
      continue;
    }
    const dst = belts[seg.next];
    if (dst === undefined || dst.tailGap < spacing) continue;
    pushTail(dst, takeHead(seg));
  }

  // Phase 4 : sorties des machines.
  const machines = world.machines;
  for (let j = 0; j < machines.length; j += 1) {
    const m = machines[j];
    if (m === undefined) continue;
    const buf = m.buffer;
    const top = buf[0];
    if (top === undefined) continue;
    const o = machineOutputTile(world, m);
    if (o < 0) continue;
    const def = findMachineDef(data, m.machine);
    if (def === undefined) continue;
    if (world.tiles[o] === TILE_MACHINE) {
      // Sortie collée à l'entrée d'une autre machine : transfert direct, sans tapis.
      if (!offerToMachineAt(world, data, o, top.item, m.dir)) continue;
    } else {
      if (world.tiles[o] !== TILE_BELT) continue;
      const s = findSegmentStartingAt(world, o);
      if (s < 0) continue;
      const seg = belts[s] as BeltSegment;
      if (seg.tailGap < spacing) continue;
      pushTail(seg, top.item);
      if (world.market.quotes[top.item] === undefined) discoverItem(world, data, top.item); // F2.1
    }
    top.count -= 1;
    if (top.count <= 0) buf.shift();
    else if (buf.length > 1 && def.kind === 'crafter') {
      // Plusieurs extrants : chacun son tour (rotation sur place, sans allocation).
      for (let k = 1; k < buf.length; k += 1) buf[k - 1] = buf[k] as ItemStack;
      buf[buf.length - 1] = top;
    }
  }
}

// ---------------------------------------------------------------------------
// Invariants
// ---------------------------------------------------------------------------

/**
 * Vérifie les invariants des tapis ; renvoie la liste des violations ([] si OK).
 * Fonction pure, utilisée par les tests.
 */
export function checkBelts(world: Readonly<WorldState>): string[] {
  const errs: string[] = [];
  const n = world.grid.width * world.grid.height;
  const dense = Array.isArray(world.beltDirs);
  if (dense && (world.beltDirs as number[]).length !== n) {
    errs.push(`beltDirs : longueur ${(world.beltDirs as number[]).length} au lieu de ${n}`);
    return errs;
  }
  if (!Array.isArray(world.belts)) {
    errs.push('belts : doit être un tableau');
    return errs;
  }
  const cells = beltTiles(world);
  for (const i of cells) {
    const d = world.beltDirs[i] ?? 0;
    if (d !== 0 && d !== 1 && d !== 2 && d !== 3) errs.push(`beltDirs[${i}] = ${String(d)} sur un tapis`);
  }
  for (const key in world.beltDirs) {
    const d = world.beltDirs[key];
    if (d !== 0 && world.tiles[key] !== TILE_BELT) errs.push(`beltDirs[${key}] = ${String(d)} hors tapis (attendu 0)`);
  }
  if (errs.length > 0) return errs;

  const seen = new Set<number>();
  let prevStart = -1;
  world.belts.forEach((seg, s) => {
    const L = seg.tiles.length;
    if (L === 0) {
      errs.push(`belts[${s}] : aucune case`);
      return;
    }
    const t0 = seg.tiles[0] as number;
    if (!(t0 > prevStart)) errs.push(`belts[${s}] : non trié strictement par tiles[0]`);
    prevStart = t0;
    for (const t of seg.tiles) {
      if (!Number.isInteger(t) || t < 0 || t >= n || world.tiles[t] !== TILE_BELT) {
        errs.push(`belts[${s}] : case ${t} n'est pas un tapis`);
        continue;
      }
      if (seen.has(t)) errs.push(`belts[${s}] : case ${t} dans plusieurs segments`);
      seen.add(t);
    }
    if (seg.items.length !== seg.gaps.length) {
      errs.push(`belts[${s}] : items.length ${seg.items.length} ≠ gaps.length ${seg.gaps.length}`);
    }
    let sum = 0;
    seg.gaps.forEach((g, k) => {
      if (!Number.isInteger(g) || g < 0) errs.push(`belts[${s}].gaps[${k}] = ${g} (entier ≥ 0 attendu)`);
      sum += g;
    });
    if (!Number.isInteger(seg.tailGap) || seg.tailGap < 0) {
      errs.push(`belts[${s}].tailGap = ${seg.tailGap} (entier ≥ 0 attendu)`);
    }
    if (sum + seg.tailGap !== segmentLength(seg)) {
      errs.push(`belts[${s}] : Σ gaps + tailGap = ${sum + seg.tailGap} ≠ ${segmentLength(seg)}`);
    }
  });
  for (const i of cells) {
    if (!seen.has(i)) errs.push(`case ${i} : tapis hors de tout segment`);
  }

  const canon = computeSegmentation(world);
  if (canon.length !== world.belts.length) {
    errs.push(`belts : ${world.belts.length} segments au lieu de ${canon.length} (canonique)`);
  } else {
    canon.forEach((c, s) => {
      const seg = world.belts[s] as BeltSegment;
      const same = c.tiles.length === seg.tiles.length && c.tiles.every((t, k) => seg.tiles[k] === t);
      if (!same) errs.push(`belts[${s}].tiles ≠ segmentation canonique [${c.tiles.join(',')}]`);
      if (seg.hidden !== c.hidden || String(seg.outs) !== String(c.outs)) errs.push(`belts[${s}] : souterrain ou sorties non canoniques`);
      if (seg.next !== c.next) errs.push(`belts[${s}].next = ${seg.next} au lieu de ${c.next}`);
    });
  }
  return errs;
}
