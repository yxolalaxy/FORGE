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
  NATURE_OBSTACLE,
  NATURE_ROCKS,
  NATURE_STUMP,
  NATURE_TREE,
  NATURE_WATER,
  TERRAIN_CHUNK,
} from '../core/types';
import type { MapData, MapTerrainDef, GameData, DecorName, MachineDef, ResourceId, NatureGenDef, RiverGenDef, TerrainQuery, WorldGenDef, WorldState } from '../core/types';
import { createRng, rngInt } from './rng';
import { generateDeposits } from './deposits';
import { eventFilonAt } from './evenements';
import { isBridge, isDepositLocked, isExhausted, isFleuve, isGeyser, isHill, isParcelRiver, isSeaTile, mapDepositAt, obstacleAt, parcelDepositAt, repereAt, wreckAt } from './island';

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

/** Écart latéral maximal d'une rivière de départ, à l'opposé du centre. */
const START_RIVER_SWAY = 2;

/**
 * Creuse les rivières d'un bloc (mutation de `nature`). `start` : bloc central,
 * dont la 1re rivière passe à `startDistance` du centre sans s'en rapprocher.
 */
function carveRivers(def: Readonly<RiverGenDef>, nature: Uint8Array, deposits: number[], seed: number, start: boolean): void {
  const size = TERRAIN_CHUNK;
  const rng = createRng(seed ^ 0x2545f491);
  const dig = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = y * size + x;
    if (deposits[i] === DEPOSIT_NONE) nature[i] = NATURE_WATER;
  };
  for (let r = 0; r < def.perChunk; r += 1) {
    const length = def.minLength + rngInt(rng, def.maxLength - def.minLength + 1);
    const near = start && r === 0;
    let alongX = rngInt(rng, 2) === 0;
    let along = rngInt(rng, size);
    let across = rngInt(rng, size);
    let outward = 1;
    if (near) {
      outward = rngInt(rng, 2) === 0 ? -1 : 1;
      along = size / 2 - Math.floor(length / 2);
      across = size / 2 + outward * def.startDistance;
    }
    let sway = 0;
    for (let n = 0; n < length; n += 1, along += 1) {
      dig(alongX ? along : across, alongX ? across : along);
      if (rngInt(rng, 3) !== 0) continue;
      let step = rngInt(rng, 2) === 0 ? -1 : 1;
      if (near && (sway + step < 0 || sway + step > START_RIVER_SWAY)) step = -step;
      sway += step;
      across += near ? step * outward : step;
      dig(alongX ? along : across, alongX ? across : along);
    }
  }
}

/**
 * Ajoute les gisements `ores` sur les cases sans gisement ni décor, avec leur
 * propre tirage : le reste du bloc est identique à celui d'avant les minerais.
 */
function addOres(gen: Readonly<WorldGenDef>, deposits: number[], nature: Uint8Array, seed: number, start: boolean): void {
  const size = TERRAIN_CHUNK;
  const rng = createRng(seed ^ 0x6c8e9cf5);
  gen.ores?.forEach((ore, k) => {
    for (let c = 0; c < ore.clusters; c += 1) {
      const near = start && c === 0;
      const span = near ? 2 * gen.startRadius + 1 : size;
      const from = near ? size / 2 - gen.startRadius : 0;
      let x = from + rngInt(rng, span);
      let y = from + rngInt(rng, span);
      const target = ore.minSize + rngInt(rng, ore.maxSize - ore.minSize + 1);
      // Marche aléatoire bornée : l'amas reste groupé sans frontière à tenir.
      for (let placed = 0, step = 0; placed < target && step < target * 8; step += 1) {
        const i = y * size + x;
        if (deposits[i] === DEPOSIT_NONE && nature[i] === NATURE_NONE) {
          deposits[i] = gen.deposits.length + k + 1;
          placed += 1;
        }
        const d = rngInt(rng, 4);
        x = Math.min(size - 1, Math.max(0, x + (d === 0 ? 1 : d === 1 ? -1 : 0)));
        y = Math.min(size - 1, Math.max(0, y + (d === 2 ? 1 : d === 3 ? -1 : 0)));
      }
    }
  });
}

/** Ressources des gisements : celles du terrain, puis celles propres aux parcelles. */
export function depositPalette(data: Readonly<GameData>): ResourceId[] {
  const gen = data.balance.worldgen;
  const all: ResourceId[] = [...gen.deposits, ...(gen.ores ?? [])].map((d) => d.resource);
  for (const s of data.island?.speciales ?? []) {
    const id = s.donnees.ressource;
    if (typeof id === 'string' && !all.includes(id)) all.push(id);
  }
  for (const g of data.map?.gisements ?? []) if (!all.includes(g.ressource)) all.push(g.ressource);
  return all;
}

/** Parties d'avant de nouveaux gisements : ajoute leurs noms (au chargement). */
export function addMissingResources(world: WorldState, data: Readonly<GameData>): void {
  if (!world.natural) return;
  const gen = data.balance.worldgen;
  const all = depositPalette(data);
  for (let k = world.depositResources.length; k < all.length; k += 1) world.depositResources.push(all[k] as string);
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
    if (def?.river) carveRivers(def.river, nature, deposits, seed, cx === 0 && cy === 0);
    addOres(gen, deposits, nature, seed, cx === 0 && cy === 0);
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

const DECOR: Readonly<Record<DecorName, number>> = {
  buisson: NATURE_BUSH,
  fleurs: NATURE_FLOWERS,
  cailloux: NATURE_ROCKS,
  souche: NATURE_STUMP,
  arbre: NATURE_TREE,
  rocher: NATURE_BOULDER,
};

/** Carte Tiled du monde, ou undefined (bancs d'essai, petits mondes). */
function mapOf(world: Readonly<WorldState>, data: Readonly<GameData>): MapData | undefined {
  return world.island === undefined ? undefined : data.map;
}

const terrainOf = (map: Readonly<MapData>, x: number, y: number): MapTerrainDef => map.terrains[map.terrain[y * map.largeur + x]!]!;

const reefCaches = new WeakMap<object, Set<number>>();

function isReef(map: Readonly<MapData>, x: number, y: number): boolean {
  let reefs = reefCaches.get(map);
  if (reefs === undefined) {
    reefs = new Set(map.objets.filter((o) => o.type === 'recif').map((o) => o.y * map.largeur + o.x));
    reefCaches.set(map, reefs);
  }
  return reefs.has(y * map.largeur + x);
}

/** Décor de la carte Tiled : même ordre que l'île en parcelles (contenu d'abord). */
function mapNature(world: Readonly<WorldState>, data: Readonly<GameData>, map: Readonly<MapData>, x: number, y: number): number {
  if (x >= map.largeur || y >= map.hauteur) return NATURE_WATER;
  if (isReef(map, x, y)) return NATURE_OBSTACLE;
  const terrain = terrainOf(map, x, y);
  if (!terrain.eau && !terrain.bloque && world.cleared?.[y * map.largeur + x]) return NATURE_NONE;
  if (wreckAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  if (repereAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  if (isHill(world, data, x, y)) return NATURE_OBSTACLE;
  // Un pont réparé : ses cases sont nues.
  if (terrain.eau) return isBridge(world, data, x, y) ? NATURE_NONE : NATURE_WATER;
  if (terrain.bloque) return NATURE_OBSTACLE;
  if (map.gisement[y * map.largeur + x]! >= 0 || parcelDepositAt(world, data, x, y) !== null || isExhausted(world, data, x, y) || isGeyser(world, data, x, y)) return NATURE_NONE;
  if (Math.max(Math.abs(x - map.depart.x), Math.abs(y - map.depart.y)) <= map.degagement) return NATURE_NONE;
  if (obstacleAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  if (!terrain.decor) return NATURE_NONE;
  // Tirage fixe par case, propre à la carte (pas à la partie).
  let roll = chunkSeed(map.graine, x, y) % 100;
  for (const d of terrain.decor) {
    if (roll < d.pct) return DECOR[d.nature];
    roll -= d.pct;
  }
  return NATURE_NONE;
}

export function depositAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): number {
  const { width, height } = world.grid;
  if (x < 0 || y < 0 || x >= width || y >= height) return DEPOSIT_NONE;
  // Filon d'un événement régional : recouvre le terrain le temps de l'événement.
  const filon = eventFilonAt(world, data, x, y);
  if (filon !== null) return world.depositResources.indexOf(filon) + 1;
  // Carte Tiled : amas des objets « gisement » et des parcelles spéciales.
  const map = mapOf(world, data);
  if (map) {
    if (isHill(world, data, x, y) || isExhausted(world, data, x, y)) return DEPOSIT_NONE;
    const special = parcelDepositAt(world, data, x, y);
    const res = special?.ressource ?? mapDepositAt(world, data, x, y)?.ressource;
    return res === undefined ? DEPOSIT_NONE : world.depositResources.indexOf(res) + 1;
  }
  if (!world.natural) return world.deposits[y * width + x] ?? DEPOSIT_NONE;
  // Contenu des parcelles spéciales : il recouvre le terrain généré.
  if (isParcelRiver(world, data, x, y) || isFleuve(world, data, x, y) || isHill(world, data, x, y) || isExhausted(world, data, x, y)) return DEPOSIT_NONE;
  const special = parcelDepositAt(world, data, x, y);
  if (special !== null) return world.depositResources.indexOf(special.ressource) + 1;
  const lx = x - originOf(width);
  const ly = y - originOf(height);
  const cx = Math.floor(lx / TERRAIN_CHUNK);
  const cy = Math.floor(ly / TERRAIN_CHUNK);
  const i = (ly - cy * TERRAIN_CHUNK) * TERRAIN_CHUNK + (lx - cx * TERRAIN_CHUNK);
  return chunkOf(world, data, cx, cy).deposits[i] ?? DEPOSIT_NONE;
}

/**
 * Ressource qu'un extracteur `def` posé en (x, y) exploite : le premier gisement
 * compatible de l'emprise (ordre de lecture) ; undefined : il reste à l'arrêt.
 */
export function extractableResource(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  def: Readonly<MachineDef>,
  x: number,
  y: number,
  size: number,
): ResourceId | undefined {
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const k = depositAt(world, data, x + dx, y + dy);
      if (k === DEPOSIT_NONE || isDepositLocked(world, data, x + dx, y + dy)) continue;
      const res = world.depositResources[k - 1];
      if (res !== undefined && def.extracts?.includes(res)) return res;
    }
  }
  return undefined;
}

export function natureAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): number {
  const { width, height } = world.grid;
  if (!world.natural || x < 0 || y < 0 || x >= width || y >= height) return NATURE_NONE;
  const map = mapOf(world, data);
  if (map) return mapNature(world, data, map, x, y);
  // Autour de l'île et dans ses parcelles de mer : de l'eau, permanente.
  if (isSeaTile(world, data, x, y)) return NATURE_WATER;
  if (world.cleared?.[y * width + x]) return NATURE_NONE;
  // Une épave passe avant tout : ses cases forment un seul bloc.
  if (wreckAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  // Le bloc d'un repère occupe ses cases comme un obstacle.
  if (repereAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  if (isHill(world, data, x, y)) return NATURE_OBSTACLE;
  if (isParcelRiver(world, data, x, y) || isFleuve(world, data, x, y)) return NATURE_WATER;
  // Un pont réparé : ses cases sont nues.
  if (isBridge(world, data, x, y)) return NATURE_NONE;
  if (parcelDepositAt(world, data, x, y) !== null || isExhausted(world, data, x, y)) return NATURE_NONE;
  const clear = data.balance.worldgen.nature?.clearRadius ?? 0;
  if (Math.max(Math.abs(x - Math.floor(width / 2)), Math.abs(y - Math.floor(height / 2))) <= clear) return NATURE_NONE;
  const lx = x - originOf(width);
  const ly = y - originOf(height);
  const cx = Math.floor(lx / TERRAIN_CHUNK);
  const cy = Math.floor(ly / TERRAIN_CHUNK);
  const i = (ly - cy * TERRAIN_CHUNK) * TERRAIN_CHUNK + (lx - cx * TERRAIN_CHUNK);
  const chunk = chunkOf(world, data, cx, cy);
  const nature = chunk.nature[i] ?? NATURE_NONE;
  // Un obstacle remplace le décor libre, sauf sur l'eau et les gisements.
  if (nature !== NATURE_WATER && chunk.deposits[i] === DEPOSIT_NONE && obstacleAt(world, data, x, y) !== null) return NATURE_OBSTACLE;
  return nature;
}

export function createTerrain(world: Readonly<WorldState>, data: Readonly<GameData>): TerrainQuery {
  return {
    depositAt: (x, y) => depositAt(world, data, x, y),
    natureAt: (x, y) => natureAt(world, data, x, y),
    groundAt: (x, y) => {
      const map = mapOf(world, data);
      return map && x >= 0 && y >= 0 && x < map.largeur && y < map.hauteur ? terrainOf(map, x, y).tuile : null;
    },
    objectAt: (x, y) => {
      const map = mapOf(world, data);
      if (!map || x < 0 || y < 0 || x >= map.largeur || y >= map.hauteur) return null;
      return isReef(map, x, y) ? map.recif : (terrainOf(map, x, y).objet ?? null);
    },
  };
}
