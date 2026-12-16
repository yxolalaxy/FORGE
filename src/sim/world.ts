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
  TICKS_PER_MINUTE,
  TILE_EMPTY,
  showcasePct,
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
import { findMachineDef, findRecipeDef, findResourceDef } from './data';
import { levelOf, speedOf } from './economy';
import { generateDeposits } from './deposits';
import { rollPiece } from './pieces';
import { crewBonus } from './equipage';
import type { PieceListener } from './pieces';
import { createMarket, stepMarket } from './market';
import { rollExtractorTrouvaille, stepVisitors } from './trouvailles';
import { stepNews } from './news';
import { eventFilonAt } from './evenements';
import { extractableResource, depositPalette } from './terrain';
import { stepOrders } from './orders';
import { stepTutorial } from './steps';
import { stepQuests } from './quests';
import { stepBridges } from './bridges';
import { createIslandState, islandLayout, parcelDepositAt, parcelOfCell, syncIsland, consumeStock } from './island';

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
  /**
   * Île en parcelles (data/ile.json) sur une carte naturelle : mer, brouillard,
   * construction limitée aux parcelles défrichées. Ignoré sans île dans les données.
   */
  island?: boolean;
}

/**
 * Crée un monde neuf, JSON pur, avec ses gisements générés depuis la graine.
 * `grid` est toujours une copie de `size`.
 */
export function createWorld(data: Readonly<GameData>, options?: CreateWorldOptions & { natural?: false }): DenseWorld;
export function createWorld(data: Readonly<GameData>, options: CreateWorldOptions): WorldState;
export function createWorld(data: Readonly<GameData>, options: CreateWorldOptions = {}): WorldState {
  // La carte Tiled impose sa taille aux parties avec île.
  const map = options.natural && options.island ? data.map : undefined;
  const size = map ? { width: map.largeur, height: map.hauteur } : (options.size ?? DEFAULT_GRID_SIZE);
  const { width, height } = size;
  const seed = (options.seed ?? DEFAULT_WORLD_SEED) >>> 0;
  const admin = options.admin ? { admin: { unlimitedPower: false } } : {};
  const gold = options.gold ?? data.balance.economy.startingGold;
  if (options.natural) {
    const layout = options.island ? islandLayout(data) : undefined;
    const island = layout ? createIslandState(layout, size) : undefined;
    const tuto = data.tutoriel;
    // Îlot du naufrage : la parcelle à défricher est repérée d'emblée ; ni maison, ni fleuve, ni île lointaine.
    if (tuto && island && layout) layout.parcels.forEach((p, i) => { if (p.ferme && !p.mer) island.parcels[i] = 'reperee'; });
    return {
      ...admin,
      ...(island ? { island, obstacles: true, contenus: true, epaves: true, reperes: {}, maison: !tuto, fleuve: !tuto, lointain: !tuto } : {}),
      ...(tuto && island ? { tutoriel: { etape: 0, depuis: 0, base: 0 } } : {}),
      tick: 0,
      grid: { width, height },
      tiles: {},
      revision: 0,
      seed,
      deposits: {},
      depositResources: depositPalette(data),
      machines: [],
      nextEntityId: 1,
      beltDirs: {},
      cables: {},
      belts: [],
      research: { done: [], active: null, progress: {} },
      gold: tuto && island && options.gold === undefined ? tuto.orDepart : gold,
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

/** Objet extrait ; undefined : aucun gisement compatible sous l'emprise. */
function extractedItem(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
): ItemId | undefined {
  const res = extractableResource(world, data, def, m.x, m.y, m.size ?? 1);
  return res === undefined ? undefined : findResourceDef(data, res)?.item;
}

/** Débit en % : majoré si l'emprise touche un gisement riche de la ressource extraite. */
function richPct(world: Readonly<WorldState>, data: Readonly<GameData>, m: Readonly<MachineState>, item: ItemId): number {
  if (world.island === undefined) return 100;
  const size = m.size ?? 1;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const filon = eventFilonAt(world, data, m.x + dx, m.y + dy);
      if (filon !== null && findResourceDef(data, filon)?.item === item) return data.island!.debitRichePct;
      const d = parcelDepositAt(world, data, m.x + dx, m.y + dy);
      if (d?.riche && findResourceDef(data, d.ressource)?.item === item) return data.island!.debitRichePct;
    }
  }
  return 100;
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

function count(world: WorldState, side: 'made' | 'used', item: ItemId, n: number): void {
  const stats = (world.stats ??= { made: {}, used: {} });
  stats[side][item] = (stats[side][item] ?? 0) + n;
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
export function step(world: WorldState, data: Readonly<GameData>, onPiece?: PieceListener): void {
  syncIsland(world, data);
  stepBridges(world, data);
  stepTutorial(world, data);
  stepQuests(world, data);
  stepNews(world, data);
  stepMarket(world, data);
  const q = stepPower(world, data, machineWantsWork);
  const machines = world.machines;
  // Vitrines complètes : débit majoré, en %.
  // Équipage : vitesse des machines en %, ajoutée aux vitrines.
  const crewSpeed = crewBonus(world, 'vitesse');
  const extractorPct = showcasePct(world, data, 'extractor') + crewSpeed;
  const crafterPct = showcasePct(world, data, 'crafter') + crewSpeed;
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
        const rate = Math.floor(((bal.ratePerMin ?? 0) * speedOf(bal, level) * richPct(world, data, m, item) * extractorPct) / 10_000);
        let total = 0;
        const buf = m.buffer;
        for (let j = 0; j < buf.length; j += 1) total += buf[j]?.count ?? 0;
        if (total < bal.bufferCapacity) {
          m.progress += rate;
          if (m.progress >= TICKS_PER_MINUTE) {
            pushItem(m, item);
            consumeStock(world, data, m.x, m.y);
            count(world, 'made', item, 1);
            rollPiece(world, data, m, def, bal, onPiece);
            const at = parcelOfCell(world, data, m.x, m.y);
            rollExtractorTrouvaille(world, data, item, at, islandLayout(data)?.parcels[at]?.multTrouvailles ?? 1);
            m.progress -= TICKS_PER_MINUTE;
          }
        } else {
          m.progress = Math.min(m.progress + rate, TICKS_PER_MINUTE);
        }
        break;
      }
      case 'crafter': {
        const before = m.progress;
        const id = m.recetteId;
        // Le bonus ajoute des ticks entiers, répartis sans état sur la durée.
        const speed = speedOf(bal, level);
        const extra = speed * (crafterPct - 100);
        stepCrafter(m, bal, data, speed + Math.floor(((world.tick + 1) * extra) / 100) - Math.floor((world.tick * extra) / 100));
        // Un cycle qui démarre consomme ses intrants, un cycle fini produit.
        if (id === null || (before === 0) === (m.progress === 0)) break;
        const r = findRecipeDef(data, id);
        const stacks = before === 0 ? r?.inputs : r?.outputs;
        for (let j = 0; j < (stacks?.length ?? 0); j += 1) {
          const s = stacks![j]!;
          count(world, before === 0 ? 'used' : 'made', s.item, s.count);
        }
        break;
      }
      case 'lab':
      case 'seller':
      case 'generator':
      case 'storage':
        break; // nourris par les tapis (stepBelts) ; générateurs : stepPower
      default: {
        const unreachable: never = def.kind;
        void unreachable;
      }
    }
  }
  stepBelts(world, data);
  stepOrders(world, data);
  stepVisitors(world, data);
  world.tick += 1;
}
