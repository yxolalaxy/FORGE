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
import type {
  DenseWorld,
  GameData,
  GridSize,
  ItemId,
  MachineBalance,
  MachineDef,
  MachineState,
  WorldState,
} from '../core/types';
import { stepBelts } from './belts';
import { crafterWantsWork, stepCrafter, totalCount } from './crafters';
import { chargeAndRun, isElectric, stepPower } from './energy';
import { findMachineDef, findResourceDef } from './data';
import { levelOf, speedOf } from './economy';
import { generateDeposits } from './deposits';
import { createMarket, stepMarket } from './market';
import { depositAt } from './terrain';

export { generateDeposits };

export interface CreateWorldOptions {
  size?: Readonly<GridSize>;
  seed?: number;
  /** Terrain généré à la demande, stockage creux (cartes jouées). */
  natural?: boolean;
  /** Monde du mode admin : accepte les commandes `admin…`. */
  admin?: boolean;
  /** Solde initial à la place du capital des données (bancs d'essai). */
  gold?: number;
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
  const admin = options.admin ? { admin: { unlimitedPower: false } } : {};
  const gold = options.gold ?? data.balance.economy.startingGold;
  if (options.natural) {
    return {
      ...admin,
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
      cables: {},
      belts: [],
      research: { done: [], active: null, progress: {} },
      gold,
      grantedStartingGold: true,
      market: createMarket(seed),
      power: { capacityKw: 0, demandKw: 0, suppliedKw: 0 },
      natural: true,
      rivers: true,
      cleared: {},
    };
  }
  const { deposits, depositResources } = generateDeposits(data.balance.worldgen, { width, height }, seed);
  return {
    ...admin,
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
    cables: {},
    belts: [],
    research: { done: [], active: null, progress: {} },
    gold,
    grantedStartingGold: true,
    market: createMarket(seed),
    power: { capacityKw: 0, demandKw: 0, suppliedKw: 0 },
  };
}

/**
 * Objet extrait : celui du premier gisement exploitable sous l'emprise (ordre de
 * lecture) ; undefined si aucun.
 */
function extractedItem(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
): ItemId | undefined {
  const size = m.size ?? 1;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const k = depositAt(world, data, m.x + dx, m.y + dy);
      if (k === DEPOSIT_NONE) continue;
      const resId = world.depositResources[k - 1];
      if (resId === undefined || (size > 1 && !def.extracts?.includes(resId))) continue;
      return findResourceDef(data, resId)?.item;
    }
  }
  return undefined;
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

/** F2.2 — vrai si la machine travaillerait ce tick, énergie mise à part (voir POWER_SCALE). */
function machineWantsWork(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
  bal: Readonly<MachineBalance>,
): boolean {
  switch (def.kind) {
    case 'extractor':
      return extractedItem(world, data, m, def) !== undefined && totalCount(m.buffer) < bal.bufferCapacity;
    case 'crafter':
      return crafterWantsWork(m, bal, data);
    default:
      return false;
  }
}

/**
 * Avance la simulation d'un tick (mutation en place), ordre figé :
 * 0) cotation du marché si `tick` est un multiple de la période (F2.1), puis
 * bilan électrique (F2.2 : par réseau de câbles, demande, prélèvement, satisfaction) ;
 * 1) production des machines dans l'ordre de `machines` (extraction, cycles
 * des machines à recette ; une machine électrique ne travaille que si son
 * crédit d'énergie le permet) ; 2) tapis (`stepBelts` : mouvement, transferts de
 * tête et entrées des machines à recette, sorties des machines) ;
 * 3) `tick += 1`.
 * Ne touche ni `revision`, ni `tiles`, ni `deposits`. Une machine dont la
 * définition ou l'équilibrage a disparu des données est ignorée.
 */
export function step(world: WorldState, data: Readonly<GameData>): void {
  stepMarket(world, data);
  const q = stepPower(world, data, machineWantsWork);
  const machines = world.machines;
  for (let i = 0; i < machines.length; i += 1) {
    const m = machines[i];
    if (m === undefined) continue;
    const def = findMachineDef(data, m.machine);
    if (def === undefined) continue;
    const bal = data.balance.machines[m.machine];
    if (bal === undefined) continue;
    const level = levelOf(m);
    if (isElectric(bal, level) && (!machineWantsWork(world, data, m, def, bal) || !chargeAndRun(m, q[i] ?? 0))) continue;
    switch (def.kind) {
      case 'extractor': {
        const item = extractedItem(world, data, m, def);
        if (item === undefined) break;
        const rate = (bal.ratePerMin ?? 0) * speedOf(bal, level);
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
        stepCrafter(m, bal, data, speedOf(bal, level));
        break;
      case 'lab':
      case 'seller':
      case 'generator':
        break; // nourris par les tapis (stepBelts) ; générateurs : stepPower
      default: {
        const unreachable: never = def.kind;
        void unreachable;
      }
    }
  }
  stepBelts(world, data);
  world.tick += 1;
}
