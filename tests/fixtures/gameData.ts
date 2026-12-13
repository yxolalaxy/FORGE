/**
 * Fixture : petit GameData valide écrit à la main (indépendant de data/).
 * 2 ressources (minerai → fer, sable → verre), 1 extracteur « foreuse » qui
 * n'exploite QUE le minerai (permet de tester wrongDeposit), ratePerMin 60,
 * bufferCapacity 3.
 */
import { DEPOSIT_NONE, TILE_EMPTY } from '../../src/core/types';
import type {
  BeltBalance,
  BeltCell,
  GameData,
  GameDataFiles,
  GridSize,
  MachineBalance,
  MarketBalance,
  DenseWorld,
} from '../../src/core/types';

export const MACHINE = 'foreuse';
export const RES_MINERAI = 'minerai';
export const RES_SABLE = 'sable';

/** Fichiers bruts (avant buildGameData), recréés à chaque appel. */
export function fixtureFiles(): GameDataFiles {
  return {
    eras: [{ id: 'test', index: 1, name: 'Test' }],
    items: [
      { id: 'fer', name: 'Fer', era: 'test', color: '#888888' },
      { id: 'verre', name: 'Verre', era: 'test' },
    ],
    resources: [
      { id: RES_MINERAI, name: 'Minerai', era: 'test', item: 'fer', color: '#aa3300' },
      { id: RES_SABLE, name: 'Sable', era: 'test', item: 'verre', color: '#eedd88' },
    ],
    machines: [
      { id: MACHINE, name: 'Foreuse', era: 'test', kind: 'extractor', extracts: [RES_MINERAI], color: '#cccccc' },
    ],
    recipes: [],
    machineBalance: { [MACHINE]: { ratePerMin: 60, bufferCapacity: 3 } },
    worldgen: {
      startRadius: 2,
      deposits: [
        { resource: RES_MINERAI, clusters: 2, minSize: 3, maxSize: 5 },
        { resource: RES_SABLE, clusters: 2, minSize: 2, maxSize: 4 },
      ],
    },
    beltBalance: { ...BELTS },
    research: [],
    researchBalance: {},
    marketBalance: clone(MARKET),
    energyBalance: { fuels: {} },
    economy: { startingGold: 0, cableCost: 0 },
  };
}

/**
 * Marché de la fixture (F2.1) : fer 100 or, verre 50 or ; cotation toutes les
 * secondes ; saturation +100 ‰ par vente, −50 % par cotation.
 */
export const MARKET: Readonly<MarketBalance> = {
  rawValues: { fer: 100, verre: 50 },
  transformBonusPct: 150,
  quoteIntervalS: 1,
  volatilityPermille: 50,
  reversionPct: 20,
  minPermille: 300,
  maxPermille: 3000,
  saturationPerSalePermille: 100,
  maxSaturationPermille: 700,
  saturationRecoveryPct: 50,
  historyLength: 5,
};

/** Réglages de tapis de la fixture (F1.2) : 10 u/tick, 30 u d'écart → saturé 1 objet / 3 ticks. */
export const BELTS: Readonly<BeltBalance> = { speed: 10, spacing: 30, tunnelMaxHidden: 4 };

/** GameData de la fixture, construit à la main (sans passer par buildGameData). */
export function fixtureData(
  balance: Partial<MachineBalance> = {},
  belts: Partial<BeltBalance> = {},
): GameData {
  return {
    eras: [{ id: 'test', index: 1, name: 'Test' }],
    items: [
      { id: 'fer', name: 'Fer', era: 'test', color: '#888888' },
      { id: 'verre', name: 'Verre', era: 'test' },
    ],
    resources: [
      { id: RES_MINERAI, name: 'Minerai', era: 'test', item: 'fer', color: '#aa3300' },
      { id: RES_SABLE, name: 'Sable', era: 'test', item: 'verre', color: '#eedd88' },
    ],
    machines: [
      { id: MACHINE, name: 'Foreuse', era: 'test', kind: 'extractor', extracts: [RES_MINERAI], color: '#cccccc' },
    ],
    recipes: [],
    research: [],
    balance: {
      machines: { [MACHINE]: { ratePerMin: 60, bufferCapacity: 3, tauxPiece: 0.02, ...balance } },
      worldgen: {
        startRadius: 2,
        deposits: [
          { resource: RES_MINERAI, clusters: 2, minSize: 3, maxSize: 5 },
          { resource: RES_SABLE, clusters: 2, minSize: 2, maxSize: 4 },
        ],
      },
      belts: { ...BELTS, ...belts },
      research: {},
      market: clone(MARKET),
      energy: { fuels: {} },
      economy: { startingGold: 0, cableCost: 0 },
    },
    itemValues: { fer: 100, verre: 50 },
  };
}

/** Données partagées (lecture seule) pour les tests qui ne les modifient pas. */
export const DATA: GameData = fixtureData();

/**
 * Faux monde construit à la main (sans src/sim) : aucun gisement sauf ceux
 * listés. `deposits[i] = k` (1 = minerai, 2 = sable).
 */
export function handWorld(
  size: GridSize = { width: 8, height: 4 },
  deposits: ReadonlyArray<{ x: number; y: number; k: number }> = [],
): DenseWorld {
  const n = size.width * size.height;
  const d = new Array<number>(n).fill(DEPOSIT_NONE);
  for (const p of deposits) d[p.y * size.width + p.x] = p.k;
  return {
    tick: 0,
    grid: { width: size.width, height: size.height },
    tiles: new Array<number>(n).fill(TILE_EMPTY),
    revision: 0,
    seed: 1,
    deposits: d,
    depositResources: [RES_MINERAI, RES_SABLE],
    machines: [],
    nextEntityId: 1,
    beltDirs: new Array<number>(n).fill(0),
    cables: {},
    belts: [],
    research: { done: [], active: null, progress: {} },
    gold: 0,
    market: { rng: 1, quotes: {} },
    power: { capacityKw: 0, demandKw: 0, suppliedKw: 0 },
  };
}

/** Tracé en ligne : `n` cases depuis (x, y) dans le sens `dir` (aide de test). */
export function lineCells(x: number, y: number, dir: 0 | 1 | 2 | 3, n: number): BeltCell[] {
  const dx = [0, 1, 0, -1][dir]!;
  const dy = [-1, 0, 1, 0][dir]!;
  const out: BeltCell[] = [];
  for (let i = 0; i < n; i += 1) out.push({ x: x + dx * i, y: y + dy * i, dir });
  return out;
}

/** Câble toutes les cases (un seul réseau), sans passer par une commande. */
export function wireAll<T extends { grid: GridSize; cables: Record<number, number>; revision: number }>(w: T): T {
  for (let i = 0; i < w.grid.width * w.grid.height; i += 1) w.cables[i] = 1;
  w.revision += 1;
  return w;
}

/** Copie JSON profonde (sert aussi d'aller-retour de sauvegarde). */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
