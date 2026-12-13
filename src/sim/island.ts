/**
 * FORGE — île en parcelles (ile.md, étape 4) : grille générée depuis
 * data/ile.json (fonction pure, même graine = même île), état des parcelles
 * (cachée, repérée, défrichée) et règle « on ne construit que sur les
 * parcelles défrichées ».
 *
 * - N'importe que `../core/types` et `./x` : aucun DOM ni rendu.
 * - La grille n'est jamais sauvegardée : seuls l'origine et les états le sont
 *   (`WorldState.island`).
 */
import { storedCount } from '../core/types';
import type {
  CommandRejectReason,
  GameData,
  GridSize,
  IslandDef,
  IslandLayout,
  IslandQuery,
  IslandState,
  ItemId,
  DepositParcelData,
  Parcel,
  ParcelObstacle,
  ParcelState,
  RingDef,
  RuinParcelData,
  WorldState,
} from '../core/types';
import { removeFromStacks } from './crafters';
import { createRng, rngInt } from './rng';

/** Graine d'une parcelle : ses tirages ne dépendent pas des autres parcelles. */
function parcelSeed(seed: number, x: number, y: number): number {
  return (Math.imul(seed ^ Math.imul(x + 1, 0x85ebca6b), 0xc2b2ae35) ^ Math.imul(y + 1, 0x27d4eb2f)) >>> 0;
}

/** Tirage pondéré ; null si la table est vide. */
function pick<T>(rng: () => number, table: ReadonlyArray<T & { poids: number }>, key: (e: T) => string): string | null {
  let total = 0;
  for (const e of table) total += e.poids;
  if (total <= 0) return null;
  let r = rngInt(rng, total);
  for (const e of table) {
    if (r < e.poids) return key(e);
    r -= e.poids;
  }
  return null;
}

/** Précision du tirage de la mer (chance en millionièmes). */
const SEA_SCALE = 1_000_000;

/** 0 à n obstacles sur des cases distinctes de la parcelle. */
function drawObstacles(rng: () => number, ring: Readonly<RingDef>, side: number): ParcelObstacle[] {
  const { min, max } = ring.nombreObstacles;
  const count = min + rngInt(rng, max - min + 1);
  const out: ParcelObstacle[] = [];
  while (out.length < count) {
    const x = rngInt(rng, side);
    const y = rngInt(rng, side);
    if (out.some((o) => o.x === x && o.y === y)) continue;
    const type = pick(rng, ring.obstacles, (o) => o.type);
    if (type === null) break;
    out.push({ x, y, type });
  }
  return out;
}

/**
 * Grille complète de l'île, pure et déterministe : parcelles spéciales écrites
 * à la main ; mer tirée sur l'anneau extérieur (jamais une spéciale ni une
 * voisine du départ) ; gisement et obstacles tirés dans la table de l'anneau.
 */
export function buildIsland(def: Readonly<IslandDef>): IslandLayout {
  const { taille, tailleParcelle } = def;
  const center = (taille - 1) / 2;
  const special = new Map(def.speciales.map((s) => [s.y * taille + s.x, s]));
  const start = def.speciales.find((s) => s.type === 'depart');
  const launch = def.speciales.find((s) => s.type === 'pasDeTir');
  const rings = new Map(def.anneaux.map((r) => [r.anneau, r]));
  const icon = (key: string | null): string => (key !== null ? def.icones[key] : undefined) ?? def.icones.defaut ?? '';
  const parcels: Parcel[] = [];
  for (let y = 0; y < taille; y += 1) {
    for (let x = 0; x < taille; x += 1) {
      const anneau = Math.max(Math.abs(x - center), Math.abs(y - center));
      const rng = createRng(parcelSeed(def.graine, x, y));
      const s = special.get(y * taille + x);
      const nearStart = start !== undefined && Math.max(Math.abs(x - start.x), Math.abs(y - start.y)) <= 1;
      const seaRoll = rngInt(rng, SEA_SCALE);
      const mer = s === undefined && !nearStart && anneau === center && seaRoll < Math.round(def.mer.chance * SEA_SCALE);
      const ring = rings.get(anneau);
      const gisement = mer || s !== undefined || ring === undefined ? null : pick(rng, ring.gisements, (g) => g.ressource);
      const obstacles = mer || s !== undefined || ring === undefined ? [] : drawObstacles(rng, ring, tailleParcelle);
      parcels.push({
        x,
        y,
        anneau,
        mer,
        speciale: s?.type ?? null,
        ere: ring?.ere ?? null,
        gisement,
        obstacles,
        indice: s?.indice ?? '',
        icone: icon(s?.type ?? gisement),
      });
    }
  }
  return {
    taille,
    tailleParcelle,
    parcels,
    depart: start ? start.y * taille + start.x : -1,
    pasDeTir: launch ? launch.y * taille + launch.x : -1,
  };
}

const layouts = new WeakMap<object, IslandLayout>();

/** Grille de l'île des données (calculée une fois par définition), ou undefined. */
export function islandLayout(data: Readonly<GameData>): IslandLayout | undefined {
  const def = data.island;
  if (def === undefined) return undefined;
  let layout = layouts.get(def);
  if (layout === undefined) {
    layout = buildIsland(def);
    layouts.set(def, layout);
  }
  return layout;
}

/**
 * État initial : la parcelle de départ et ses 8 voisines sont défrichées,
 * l'anneau suivant autour du départ est repéré, le reste est caché. L'île est
 * placée pour que le centre de la parcelle de départ soit au centre de la
 * grille (là où le terrain met les ressources de départ et la vue initiale).
 * Undefined si l'île ne tient pas dans la grille.
 */
export function createIslandState(layout: Readonly<IslandLayout>, grid: Readonly<GridSize>): IslandState | undefined {
  const { taille, tailleParcelle: t } = layout;
  const side = taille * t;
  if (side > grid.width || side > grid.height) return undefined;
  const start = layout.parcels[layout.depart];
  const place = (gridSide: number, at: number): number =>
    Math.min(gridSide - side, Math.max(0, Math.floor(gridSide / 2) - (at * t + Math.floor(t / 2))));
  const parcels = layout.parcels.map((p): ParcelState => {
    if (start === undefined || p.mer) return 'cachee';
    const d = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
    return d <= 1 ? 'defrichee' : d === 2 ? 'reperee' : 'cachee';
  });
  return { x: place(grid.width, start?.x ?? 0), y: place(grid.height, start?.y ?? 0), parcels };
}

/** Index de la parcelle sous la case (x, y), ou −1 hors de l'île. */
export function parcelIndexAt(layout: Readonly<IslandLayout>, island: Readonly<IslandState>, x: number, y: number): number {
  const t = layout.tailleParcelle;
  const px = Math.floor((x - island.x) / t);
  const py = Math.floor((y - island.y) / t);
  if (px < 0 || py < 0 || px >= layout.taille || py >= layout.taille) return -1;
  return py * layout.taille + px;
}

/** Obstacle tiré sur la case (x, y), retiré ou non ; null sans île ou hors obstacle. */
export function obstacleAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): ParcelObstacle | null {
  const island = world.island;
  if (island === undefined) return null;
  const layout = islandLayout(data);
  if (layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return null;
  const lx = (x - island.x) % layout.tailleParcelle;
  const ly = (y - island.y) % layout.tailleParcelle;
  const list = layout.parcels[p]!.obstacles;
  for (let i = 0; i < list.length; i += 1) {
    const o = list[i]!;
    if (o.x === lx && o.y === ly) return o;
  }
  return null;
}

/** Données d'une parcelle spéciale de type `type`, ou undefined. */
function specialData(data: Readonly<GameData>, parcel: Readonly<Parcel>, type: string): Record<string, unknown> | undefined {
  if (parcel.speciale !== type) return undefined;
  const list = data.island!.speciales;
  for (let i = 0; i < list.length; i += 1) {
    const s = list[i]!;
    if (s.x === parcel.x && s.y === parcel.y) return s.donnees;
  }
  return undefined;
}

/** Amas de la parcelle « gisement » qui couvre la case, ou null. */
export function parcelDepositAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): DepositParcelData | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return null;
  const d = specialData(data, layout.parcels[p]!, 'gisement') as DepositParcelData | undefined;
  if (d === undefined) return null;
  const t = layout.tailleParcelle;
  const from = Math.floor((t - d.cote) / 2);
  const lx = ((x - island.x) % t) - from;
  const ly = ((y - island.y) % t) - from;
  return lx >= 0 && ly >= 0 && lx < d.cote && ly < d.cote ? d : null;
}

/** Vrai si le gisement de la case attend encore sa recherche. */
export function isDepositLocked(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const need = parcelDepositAt(world, data, x, y)?.recherche;
  return need !== undefined && !world.research.done.includes(need);
}

/**
 * Vrai si la case est dans la rivière d'une parcelle « riviere » : elle la
 * traverse d'ouest en est, en serpentant d'une case (forme fixe).
 */
export function isParcelRiver(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return false;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0 || layout.parcels[p]!.speciale !== 'riviere') return false;
  const t = layout.tailleParcelle;
  const lx = (x - island.x) % t;
  const ly = (y - island.y) % t;
  const mid = Math.floor(t / 2);
  // Paliers de 3 cases ; la case de raccord garde la rivière continue.
  const row = (col: number): number => mid + (Math.floor(col / 3) % 2);
  return ly === row(lx) || (lx > 0 && ly === row(lx - 1));
}

/** Ruine défrichée et pas vidée sous la case, avec l'index de sa parcelle. */
function openRuin(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): { parcel: number; ruin: RuinParcelData } | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0 || island.parcels[p] !== 'defrichee' || world.ruines?.[p]) return null;
  const d = specialData(data, layout.parcels[p]!, 'ruine') as RuinParcelData | undefined;
  return d === undefined ? null : { parcel: p, ruin: d };
}

/** Vide la ruine sous la case (mutation) : pièces et fragment de plan. */
export function searchRuin(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const found = openRuin(world, data, x, y);
  if (found === null) return 'empty';
  const inventory = (world.pieces ??= {});
  for (const [id, n] of Object.entries(found.ruin.pieces)) inventory[id] = (inventory[id] ?? 0) + n;
  const { recherche, reduction } = found.ruin.fragmentPlan;
  const fragments = (world.fragments ??= {});
  fragments[recherche] = Math.max(fragments[recherche] ?? 0, reduction);
  (world.ruines ??= {})[found.parcel] = 1;
  return null;
}

/** Repère d'une parcelle spéciale : cadenas du gisement, ruine à fouiller. */
function markerOf(world: Readonly<WorldState>, data: Readonly<GameData>, layout: Readonly<IslandLayout>, p: number): string {
  const parcel = layout.parcels[p]!;
  const state = world.island?.parcels[p] ?? 'cachee';
  if (state === 'cachee') return '';
  const need = (specialData(data, parcel, 'gisement') as DepositParcelData | undefined)?.recherche;
  if (need !== undefined && !world.research.done.includes(need)) return '🔒';
  // Repérée, l'icône d'indice suffit : la ruine ne se montre qu'une fois défrichée.
  return state === 'defrichee' && parcel.speciale === 'ruine' && !world.ruines?.[p] ? parcel.icone : '';
}

/** Vrai si la case est de la mer (hors de l'île ou parcelle de mer) ; toujours faux sans île. */
export function isSeaTile(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const island = world.island;
  if (island === undefined) return false;
  const layout = islandLayout(data);
  if (layout === undefined) return false;
  const p = parcelIndexAt(layout, island, x, y);
  return p < 0 || layout.parcels[p]!.mer;
}

/**
 * Raison du refus d'une construction ou démolition sur la case (x, y) :
 * 'sea', 'notCleared', ou null si elle est permise (toujours sans île).
 */
export function islandRefusal(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): 'sea' | 'notCleared' | null {
  const island = world.island;
  if (island === undefined) return null;
  const layout = islandLayout(data);
  if (layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0 || layout.parcels[p]!.mer) return 'sea';
  return island.parcels[p] === 'defrichee' ? null : 'notCleared';
}

/** Retire `count` objets des entrepôts (stock déjà vérifié). */
function takeStored(world: WorldState, data: Readonly<GameData>, item: ItemId, count: number): void {
  let left = count;
  for (const m of world.machines) {
    if (left === 0) return;
    if (data.machines.find((d) => d.id === m.machine)?.kind !== 'storage') continue;
    let here = 0;
    for (const s of m.buffer) if (s.item === item) here += s.count;
    const n = Math.min(here, left);
    if (n === 0) continue;
    removeFromStacks(m.buffer, item, n);
    left -= n;
  }
}

/** Sépare le tirage des pièces d'un obstacle des autres tirages du monde. */
const DROP_SALT = 0x0b57ac1e;

/**
 * Retire l'obstacle de la case (mutation, tout ou rien ; l'appelant a vérifié
 * qu'il est là) et donne ses pièces ; raison du refus, ou null.
 */
export function removeObstacle(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const found = obstacleAt(world, data, x, y);
  const def = found ? data.island?.obstacles[found.type] : undefined;
  const layout = islandLayout(data);
  if (def === undefined || layout === undefined || world.island === undefined) return 'empty';
  const items = Object.entries(def.cout?.objets ?? {});
  const spent = Object.entries(def.cout?.pieces ?? {});
  if (storedCount(world, data, def.outil) < 1) return 'missingTool';
  if (items.some(([id, n]) => storedCount(world, data, id) < n)) return 'notEnoughItems';
  if (spent.some(([id, n]) => (world.pieces?.[id] ?? 0) < n)) return 'notEnoughPieces';

  for (const [id, n] of items) takeStored(world, data, id, n);
  for (const [id, n] of spent) world.pieces![id]! -= n;
  const i = y * world.grid.width + x;
  (world.cleared ??= {})[i] = 1;
  const parcel = layout.parcels[parcelIndexAt(layout, world.island, x, y)]!;
  const era = data.island?.anneaux.find((r) => r.anneau === parcel.anneau)?.ere;
  const piece = data.pieces?.find((p) => p.ere === era);
  if (piece !== undefined) {
    const rng = createRng((world.seed ^ DROP_SALT ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0);
    const inventory = (world.pieces ??= {});
    inventory[piece.id] = (inventory[piece.id] ?? 0) + def.pieces.min + rngInt(rng, def.pieces.max - def.pieces.min + 1);
  }
  return null;
}

/** Défriche la parcelle repérée sous (x, y) (mutation, tout ou rien) ; raison du refus, ou null. */
export function clearParcel(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const island = world.island;
  const layout = islandLayout(data);
  if (island === undefined || layout === undefined) return 'notSpotted';
  const index = parcelIndexAt(layout, island, x, y);
  if (island.parcels[index] !== 'reperee') return 'notSpotted';
  const parcel = layout.parcels[index]!;
  const cost = data.island?.anneaux.find((r) => r.anneau === parcel.anneau)?.coutDefrichage;
  if (cost === undefined) return 'noClearing';
  const items = { ...cost.objets };
  if (storedCount(world, data, cost.outil) < 1) return 'missingTool';
  if (cost.consomme) items[cost.outil] = (items[cost.outil] ?? 0) + 1;
  for (const [id, n] of Object.entries(items)) if (storedCount(world, data, id) < n) return 'notEnoughItems';
  for (const [id, n] of Object.entries(cost.pieces)) if ((world.pieces?.[id] ?? 0) < n) return 'notEnoughPieces';

  for (const [id, n] of Object.entries(items)) takeStored(world, data, id, n);
  for (const [id, n] of Object.entries(cost.pieces)) (world.pieces ??= {})[id]! -= n;
  island.parcels[index] = 'defrichee';
  const { taille } = layout;
  for (let py = Math.max(0, parcel.y - 1); py <= Math.min(taille - 1, parcel.y + 1); py += 1) {
    for (let px = Math.max(0, parcel.x - 1); px <= Math.min(taille - 1, parcel.x + 1); px += 1) {
      const n = py * taille + px;
      if (!layout.parcels[n]!.mer && island.parcels[n] === 'cachee') island.parcels[n] = 'reperee';
    }
  }
  return null;
}

/** Admin : défriche toutes les parcelles de terre. Faux si rien n'a changé. */
export function clearWholeIsland(world: WorldState, data: Readonly<GameData>): boolean {
  const island = world.island;
  const layout = islandLayout(data);
  if (island === undefined || layout === undefined) return false;
  let changed = false;
  layout.parcels.forEach((p, i) => {
    if (p.mer || island.parcels[i] === 'defrichee') return;
    island.parcels[i] = 'defrichee';
    changed = true;
  });
  return changed;
}

/** Lecture de l'île pour le rendu et l'entrée ; null sans île. */
export function createIslandQuery(world: Readonly<WorldState>, data: Readonly<GameData>): IslandQuery | null {
  const layout = islandLayout(data);
  const start = world.island;
  if (layout === undefined || start === undefined) return null;
  return {
    layout,
    originX: start.x,
    originY: start.y,
    parcelAt: (x, y) => (world.island ? parcelIndexAt(layout, world.island, x, y) : -1),
    stateOf: (p) => world.island?.parcels[p] ?? 'cachee',
    buildable: (x, y) => islandRefusal(world, data, x, y) === null,
    obstacleAt: (x, y) => obstacleAt(world, data, x, y)?.type ?? null,
    marker: (p) => markerOf(world, data, layout, p),
    ruinAt: (x, y) => openRuin(world, data, x, y)?.ruin ?? null,
  };
}
