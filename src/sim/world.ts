/**
 * FORGE — état du monde, génération des gisements et pas de simulation.
 *
 * Règles (voir docs/handoff/f1.1-gisements-extracteurs.md) :
 * - N'importe que `../core/types` et `./x` : aucun DOM, horloge, rendu, UI ni JSON.
 * - Pas fixe de TICK_RATE ticks/s ; `step` mute le monde en place.
 * - Déterministe : PRNG entier semé (rng.ts), parcours des tableaux dans l'ordre,
 *   production en arithmétique entière.
 */
import {
  DEFAULT_GRID_SIZE,
  DEFAULT_WORLD_SEED,
  DEPOSIT_NONE,
  TICKS_PER_MINUTE,
  TILE_EMPTY,
} from '../core/types';
import type { DepositGenDef, GameData, GridSize, ItemId, MachineState, WorldGenDef, WorldState } from '../core/types';
import { stepBelts } from './belts';
import { stepCrafter } from './crafters';
import { findMachineDef, findResourceDef } from './data';
import { createRng, rngInt } from './rng';

export interface CreateWorldOptions {
  size?: Readonly<GridSize>;
  seed?: number;
}

/** Nombre de tirages de centre avant repli sur la case libre la plus proche. */
const CENTER_ATTEMPTS = 16;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Case libre (sans gisement) la plus proche de (cx, cy) par anneaux de
 * Chebyshev croissants, parcourus ligne par ligne ; -1 si la grille est pleine.
 */
function nearestFree(deposits: number[], width: number, height: number, cx: number, cy: number): number {
  const maxR = Math.max(width, height);
  for (let r = 0; r <= maxR; r += 1) {
    for (let y = cy - r; y <= cy + r; y += 1) {
      if (y < 0 || y >= height) continue;
      for (let x = cx - r; x <= cx + r; x += 1) {
        if (x < 0 || x >= width) continue;
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        const i = y * width + x;
        if (deposits[i] === DEPOSIT_NONE) return i;
      }
    }
  }
  return -1;
}

/**
 * Génère les gisements (fonction pure). `deposits[i] = k + 1` pour la k-ième
 * entrée de `worldgen.deposits`. Amas 0 de chaque ressource centré à une
 * distance de Chebyshev ≤ startRadius du centre de la grille. Croissance par
 * tirage dans la frontière 4-connexe ; aucune case déjà prise n'est écrasée
 * et un amas ne part jamais d'une case occupée (repli sur la plus proche libre).
 * Les amas de départ de toutes les ressources sont générés en premier.
 */
export function generateDeposits(
  worldgen: Readonly<WorldGenDef>,
  size: Readonly<GridSize>,
  seed: number,
): { deposits: number[]; depositResources: string[] } {
  const { width, height } = size;
  const n = width * height;
  const deposits = new Array<number>(n).fill(DEPOSIT_NONE);
  const depositResources = worldgen.deposits.map((d) => d.resource);
  const rng = createRng(seed);
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  const R = Math.max(0, worldgen.startRadius);

  // Marqueur de frontière par amas : vaut le numéro d'amas courant (évite les doublons).
  const mark = new Array<number>(n).fill(0);
  let clusterSerial = 0;
  const frontier: number[] = [];

  // Passe 1 : amas de départ (c = 0) de chaque ressource, avant tout autre
  // amas, pour qu'aucun amas lointain ne puisse occuper le centre en premier.
  // Passe 2 : amas restants, ressource par ressource.
  worldgen.deposits.forEach((gen, k) => {
    if (gen.clusters >= 1) growCluster(gen, k + 1, 0);
  });
  worldgen.deposits.forEach((gen, k) => {
    for (let c = 1; c < gen.clusters; c += 1) growCluster(gen, k + 1, c);
  });

  function growCluster(gen: Readonly<DepositGenDef>, value: number, c: number): void {
      clusterSerial += 1;
      const span = gen.maxSize - gen.minSize + 1;
      const target = gen.minSize + rngInt(rng, span);

      let cx = 0;
      let cy = 0;
      let start = -1;
      for (let a = 0; a < CENTER_ATTEMPTS && start < 0; a += 1) {
        if (c === 0) {
          cx = clamp(midX - R + rngInt(rng, 2 * R + 1), 0, width - 1);
          cy = clamp(midY - R + rngInt(rng, 2 * R + 1), 0, height - 1);
        } else {
          cx = rngInt(rng, width);
          cy = rngInt(rng, height);
        }
        const i = cy * width + cx;
        if (deposits[i] === DEPOSIT_NONE) start = i;
      }
      if (start < 0) start = nearestFree(deposits, width, height, cx, cy);
      if (start < 0) return; // grille pleine

      frontier.length = 0;
      let placed = 0;
      let cur = start;
      for (;;) {
        deposits[cur] = value;
        placed += 1;
        if (placed >= target) break;
        const x = cur % width;
        const y = (cur - x) / width;
        // Voisins dans l'ordre N, E, S, O.
        if (y > 0) pushFree(cur - width);
        if (x < width - 1) pushFree(cur + 1);
        if (y < height - 1) pushFree(cur + width);
        if (x > 0) pushFree(cur - 1);
        if (frontier.length === 0) break;
        const j = rngInt(rng, frontier.length);
        cur = frontier[j] as number;
        frontier[j] = frontier[frontier.length - 1] as number;
        frontier.pop();
      }
  }

  function pushFree(i: number): void {
    if (deposits[i] === DEPOSIT_NONE && mark[i] !== clusterSerial) {
      mark[i] = clusterSerial;
      frontier.push(i);
    }
  }

  return { deposits, depositResources };
}

/**
 * Crée un monde neuf, JSON pur, avec ses gisements générés depuis la graine.
 * `grid` est toujours une copie de `size`.
 */
export function createWorld(data: Readonly<GameData>, options: CreateWorldOptions = {}): WorldState {
  const size = options.size ?? DEFAULT_GRID_SIZE;
  const { width, height } = size;
  const seed = (options.seed ?? DEFAULT_WORLD_SEED) >>> 0;
  const { deposits, depositResources } = generateDeposits(data.balance.worldgen, { width, height }, seed);
  return {
    tick: 0,
    grid: { width, height },
    tiles: new Array<number>(width * height).fill(TILE_EMPTY),
    revision: 0,
    seed,
    deposits,
    depositResources,
    machines: [],
    nextEntityId: 1,
    beltDirs: new Array<number>(width * height).fill(0),
    belts: [],
    research: { done: 0, delivered: [] },
  };
}

/** Objet extrait par la machine selon le gisement sous elle ; undefined si aucun/inconnu. */
function extractedItem(world: Readonly<WorldState>, data: Readonly<GameData>, m: MachineState): ItemId | undefined {
  const k = world.deposits[m.y * world.grid.width + m.x] ?? DEPOSIT_NONE;
  if (k === DEPOSIT_NONE) return undefined;
  const resId = world.depositResources[k - 1];
  if (resId === undefined) return undefined;
  return findResourceDef(data, resId)?.item;
}

/** Ajoute un objet au tampon (forme canonique : une pile par objet, ordre d'arrivée). */
function pushItem(m: MachineState, item: ItemId): void {
  const buf = m.buffer;
  for (let i = 0; i < buf.length; i += 1) {
    const s = buf[i];
    if (s !== undefined && s.item === item) {
      s.count += 1;
      return;
    }
  }
  buf.push({ item, count: 1 });
}

/**
 * Avance la simulation d'un tick (mutation en place), ordre figé :
 * 1) production des machines dans l'ordre de `machines` (extraction, cycles
 * des machines à recette) ; 2) tapis (`stepBelts` : mouvement, transferts de
 * tête et entrées des machines à recette, sorties des machines) ;
 * 3) `tick += 1`.
 * Ne touche ni `revision`, ni `tiles`, ni `deposits`. Une machine dont la
 * définition ou l'équilibrage a disparu des données est ignorée.
 */
export function step(world: WorldState, data: Readonly<GameData>): void {
  const machines = world.machines;
  for (let i = 0; i < machines.length; i += 1) {
    const m = machines[i];
    if (m === undefined) continue;
    const def = findMachineDef(data, m.machine);
    if (def === undefined) continue;
    const bal = data.balance.machines[m.machine];
    if (bal === undefined) continue;
    switch (def.kind) {
      case 'extractor': {
        const item = extractedItem(world, data, m);
        if (item === undefined) break;
        const rate = bal.ratePerMin ?? 0;
        let total = 0;
        const buf = m.buffer;
        for (let j = 0; j < buf.length; j += 1) total += buf[j]?.count ?? 0;
        if (total < bal.bufferCapacity) {
          m.progress += rate;
          if (m.progress >= TICKS_PER_MINUTE) {
            pushItem(m, item);
            m.progress -= TICKS_PER_MINUTE;
          }
        } else {
          m.progress = Math.min(m.progress + rate, TICKS_PER_MINUTE);
        }
        break;
      }
      case 'crafter':
        stepCrafter(m, bal, data);
        break;
      case 'lab':
        break; // nourri par les tapis (stepBelts)
      default: {
        const unreachable: never = def.kind;
        void unreachable;
      }
    }
  }
  stepBelts(world, data);
  world.tick += 1;
}
