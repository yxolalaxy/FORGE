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
  Parcel,
  ParcelState,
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

/**
 * Grille complète de l'île, pure et déterministe : parcelles spéciales écrites
 * à la main ; mer tirée sur l'anneau extérieur (jamais une spéciale ni une
 * voisine du départ) ; gisement et obstacle tirés dans la table de l'anneau.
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
      const obstacle = mer || s !== undefined || ring === undefined ? null : pick(rng, ring.obstacles, (o) => o.type);
      parcels.push({
        x,
        y,
        anneau,
        mer,
        speciale: s?.type ?? null,
        ere: ring?.ere ?? null,
        gisement,
        obstacle,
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
  };
}
