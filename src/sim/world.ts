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
import type { DenseWorld, GameData, GridSize, ItemId, MachineState, WorldState } from '../core/types';
import { stepBelts } from './belts';
import { stepCrafter } from './crafters';
import { findMachineDef, findResourceDef } from './data';
import { generateDeposits } from './deposits';
import { createMarket, stepMarket } from './market';
import { depositAt } from './terrain';

export { generateDeposits };

export interface CreateWorldOptions {
  size?: Readonly<GridSize>;
  seed?: number;
  /** Terrain généré à la demande, stockage creux (cartes jouées). */
  natural?: boolean;
}

/**
 * Crée un monde neuf, JSON pur, avec ses gisements générés depuis la graine.
 * `grid` est toujours une copie de `size`.
 */
export function createWorld(data: Readonly<GameData>, options?: CreateWorldOptions & { natural?: false }): DenseWorld;
export function createWorld(data: Readonly<GameData>, options: CreateWorldOptions): WorldState;
export function createWorld(data: Readonly<GameData>, options: CreateWorldOptions = {}): WorldState {
  const size = options.size ?? DEFAULT_GRID_SIZE;
  const { width, height } = size;
  const seed = (options.seed ?? DEFAULT_WORLD_SEED) >>> 0;
  if (options.natural) {
    return {
      tick: 0,
      grid: { width, height },
      tiles: {},
      revision: 0,
      seed,
      deposits: {},
      depositResources: data.balance.worldgen.deposits.map((d) => d.resource),
      machines: [],
      nextEntityId: 1,
      beltDirs: {},
      belts: [],
      research: { done: 0, delivered: [] },
      gold: 0,
      market: createMarket(seed),
      natural: true,
      cleared: {},
    };
  }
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
    gold: 0,
    market: createMarket(seed),
  };
}

/** Objet extrait par la machine selon le gisement sous elle ; undefined si aucun/inconnu. */
function extractedItem(world: Readonly<WorldState>, data: Readonly<GameData>, m: MachineState): ItemId | undefined {
  const k = depositAt(world, data, m.x, m.y);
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
 * 0) cotation du marché si `tick` est un multiple de la période (F2.1) ;
 * 1) production des machines dans l'ordre de `machines` (extraction, cycles
 * des machines à recette) ; 2) tapis (`stepBelts` : mouvement, transferts de
 * tête et entrées des machines à recette, sorties des machines) ;
 * 3) `tick += 1`.
 * Ne touche ni `revision`, ni `tiles`, ni `deposits`. Une machine dont la
 * définition ou l'équilibrage a disparu des données est ignorée.
 */
export function step(world: WorldState, data: Readonly<GameData>): void {
  stepMarket(world, data);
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
      case 'seller':
        break; // nourris par les tapis (stepBelts)
      default: {
        const unreachable: never = def.kind;
        void unreachable;
      }
    }
  }
  stepBelts(world, data);
  world.tick += 1;
}
