/**
 * FORGE — terrain des cartes « naturelles » : gisements et décor calculés bloc
 * par bloc depuis la graine (fonction pure), avec un cache hors du monde.
 * Une carte non naturelle lit `world.deposits` et n'a aucun décor.
 */
import {
  DEPOSIT_NONE,
  NATURE_BOULDER,
  NATURE_BUSH,
  NATURE_FLOWERS,
  NATURE_NONE,
  NATURE_ROCKS,
  NATURE_STUMP,
  NATURE_TREE,
  NATURE_WATER,
  TERRAIN_CHUNK,
} from '../core/types';
import type { GameData, NatureGenDef, TerrainQuery, WorldState } from '../core/types';
import { createRng, rngInt } from './rng';
import { generateDeposits } from './deposits';

interface Chunk {
  deposits: number[];
  nature: Uint8Array;
}

const caches = new WeakMap<object, Map<number, Chunk>>();

/** Graine d'un bloc : mélange entier de la graine du monde et des coordonnées. */
function chunkSeed(seed: number, cx: number, cy: number): number {
  return (Math.imul(seed ^ Math.imul(cx + 1, 0x27d4eb2d), 0x165667b1) ^ Math.imul(cy + 1, 0x9e3779b1)) >>> 0;
}

function generateNature(def: Readonly<NatureGenDef>, deposits: number[], seed: number): Uint8Array {
  const size = TERRAIN_CHUNK;
  const nature = new Uint8Array(size * size);
  const rng = createRng(seed ^ 0x5f3759df);
  const free = (i: number): boolean => nature[i] === NATURE_NONE && deposits[i] === DEPOSIT_NONE;
  for (let l = 0; l < def.lakes; l += 1) {
    const target = def.lakeMinSize + rngInt(rng, def.lakeMaxSize - def.lakeMinSize + 1);
    const frontier = [rngInt(rng, size * size)];
    let placed = 0;
    while (placed < target && frontier.length > 0) {
      const j = rngInt(rng, frontier.length);
      const i = frontier[j] as number;
      frontier[j] = frontier[frontier.length - 1] as number;
      frontier.pop();
      if (!free(i)) continue;
      nature[i] = NATURE_WATER;
      placed += 1;
      const x = i % size;
      if (x > 0) frontier.push(i - 1);
      if (x < size - 1) frontier.push(i + 1);
      if (i >= size) frontier.push(i - size);
      if (i < size * (size - 1)) frontier.push(i + size);
    }
  }
  const scattered: ReadonlyArray<readonly [number, number]> = [
    [NATURE_BUSH, def.bushes],
    [NATURE_FLOWERS, def.flowers],
    [NATURE_ROCKS, def.rocks],
    [NATURE_STUMP, def.stumps],
    [NATURE_TREE, def.trees],
    [NATURE_BOULDER, def.boulders],
  ];
  for (const [kind, count] of scattered) {
    for (let n = 0; n < count; n += 1) {
      const i = rngInt(rng, size * size);
      if (free(i)) nature[i] = kind;
    }
  }
  return nature;
}

function chunkOf(world: Readonly<WorldState>, data: Readonly<GameData>, cx: number, cy: number): Chunk {
  let cache = caches.get(world);
  if (cache === undefined) {
    cache = new Map();
    caches.set(world, cache);
  }
  const key = cy * 65536 + cx;
  let chunk = cache.get(key);
  if (chunk === undefined) {
    const seed = chunkSeed(world.seed, cx, cy);
    const size = { width: TERRAIN_CHUNK, height: TERRAIN_CHUNK };
    // Hors du bloc de départ, les premiers amas tombent n'importe où (pas de motif répété).
    const gen = data.balance.worldgen;
    const worldgen = cx === 0 && cy === 0 ? gen : { ...gen, startRadius: TERRAIN_CHUNK / 2 };
    const { deposits } = generateDeposits(worldgen, size, seed);
    const def = data.balance.worldgen.nature;
    const nature = def ? generateNature(def, deposits, seed) : new Uint8Array(TERRAIN_CHUNK * TERRAIN_CHUNK);
    chunk = { deposits, nature };
    cache.set(key, chunk);
  }
  return chunk;
}

/**
 * Le bloc central est calé sur le centre de la carte : ses amas de départ
 * (`startRadius`) tombent près du joueur.
 */
function originOf(side: number): number {
  return Math.floor(side / 2) - TERRAIN_CHUNK / 2;
}

export function depositAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): number {
  const { width, height } = world.grid;
  if (x < 0 || y < 0 || x >= width || y >= height) return DEPOSIT_NONE;
  if (!world.natural) return world.deposits[y * width + x] ?? DEPOSIT_NONE;
  const lx = x - originOf(width);
  const ly = y - originOf(height);
  const cx = Math.floor(lx / TERRAIN_CHUNK);
  const cy = Math.floor(ly / TERRAIN_CHUNK);
  const i = (ly - cy * TERRAIN_CHUNK) * TERRAIN_CHUNK + (lx - cx * TERRAIN_CHUNK);
  return chunkOf(world, data, cx, cy).deposits[i] ?? DEPOSIT_NONE;
}

export function natureAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): number {
  const { width, height } = world.grid;
  if (!world.natural || x < 0 || y < 0 || x >= width || y >= height) return NATURE_NONE;
  if (world.cleared?.[y * width + x]) return NATURE_NONE;
  const clear = data.balance.worldgen.nature?.clearRadius ?? 0;
  if (Math.max(Math.abs(x - Math.floor(width / 2)), Math.abs(y - Math.floor(height / 2))) <= clear) return NATURE_NONE;
  const lx = x - originOf(width);
  const ly = y - originOf(height);
  const cx = Math.floor(lx / TERRAIN_CHUNK);
  const cy = Math.floor(ly / TERRAIN_CHUNK);
  const i = (ly - cy * TERRAIN_CHUNK) * TERRAIN_CHUNK + (lx - cx * TERRAIN_CHUNK);
  return chunkOf(world, data, cx, cy).nature[i] ?? NATURE_NONE;
}

export function createTerrain(world: Readonly<WorldState>, data: Readonly<GameData>): TerrainQuery {
  return {
    depositAt: (x, y) => depositAt(world, data, x, y),
    natureAt: (x, y) => natureAt(world, data, x, y),
  };
}
