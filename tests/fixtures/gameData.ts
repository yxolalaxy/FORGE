/**
 * Fixture : petit GameData valide écrit à la main (indépendant de data/).
 * 2 ressources (minerai → fer, sable → verre), 1 extracteur « foreuse » qui
 * n'exploite QUE le minerai (permet de tester wrongDeposit), ratePerMin 60,
 * bufferCapacity 3.
 */
import { DEPOSIT_NONE, TILE_EMPTY } from '../../src/core/types';
import type { GameData, GameDataFiles, GridSize, MachineBalance, WorldState } from '../../src/core/types';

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
    machineBalance: { [MACHINE]: { ratePerMin: 60, bufferCapacity: 3 } },
    worldgen: {
      startRadius: 2,
      deposits: [
        { resource: RES_MINERAI, clusters: 2, minSize: 3, maxSize: 5 },
        { resource: RES_SABLE, clusters: 2, minSize: 2, maxSize: 4 },
      ],
    },
  };
}

/** GameData de la fixture, construit à la main (sans passer par buildGameData). */
export function fixtureData(balance: Partial<MachineBalance> = {}): GameData {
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
    balance: {
      machines: { [MACHINE]: { ratePerMin: 60, bufferCapacity: 3, ...balance } },
      worldgen: {
        startRadius: 2,
        deposits: [
          { resource: RES_MINERAI, clusters: 2, minSize: 3, maxSize: 5 },
          { resource: RES_SABLE, clusters: 2, minSize: 2, maxSize: 4 },
        ],
      },
    },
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
): WorldState {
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
  };
}

/** Copie JSON profonde (sert aussi d'aller-retour de sauvegarde). */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
