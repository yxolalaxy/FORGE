/**
 * FORGE — rumeurs de l'auberge, cartes au trésor, caches (data/tresors.json).
 *
 * - Maëlle (auberge) annonce un repère pas encore découvert : sa silhouette
 *   clignote (`tresors.flash`, lu par le rendu).
 * - Chaque région a ses fragments de carte, trouvés en démontant une épave,
 *   en fouillant une ruine ou en visitant un repère listé. Réunis, Ysa révèle
 *   la cache (un marqueur) ; la toucher donne son butin.
 * - Corvin vend un indice : une source de fragment pas encore trouvée clignote.
 * - Déterministe : tirages à partir de la graine du monde, aucune horloge.
 * - N'importe que `../core/types` et `./x`.
 */
import { NATURE_NONE } from '../core/types';
import type { CommandRejectReason, GameData, TresorRegionDef, TresorsState, WorldState } from '../core/types';
import { createRng, rngInt } from './rng';
import { drawTrouvaille, grantTrouvaille } from './trouvailles';
import { islandLayout, obstacleAt, parcelIndexAt, repereAt, wreckAt } from './island';
import { natureAt } from './terrain';

const SALT = 0x2f6b3a91;

function state(world: WorldState): TresorsState {
  return (world.tresors ??= { fragments: {}, caches: {}, rumeurs: 0, indices: [] });
}

function regionDef(data: Readonly<GameData>, region: string): TresorRegionDef | undefined {
  return data.tresors?.regions.find((r) => r.region === region);
}

/** Fragments trouvés dans la région. */
export function fragmentCount(world: Readonly<WorldState>, region: string): number {
  return world.tresors?.fragments[region]?.length ?? 0;
}

/** « 🗺️ Côte 1/3 · Collines 0/3 » (régions déjà ouvertes aux fragments), ou null. */
export function fragmentsText(world: Readonly<WorldState>, data: Readonly<GameData>): string | null {
  const regions = data.tresors?.regions ?? [];
  if (regions.length === 0 || world.tresors === undefined) return null;
  const names = new Map((data.map?.regions ?? []).map((r) => [r.id, r.nom ?? r.id] as const));
  const parts = regions.map((r) => `${names.get(r.region) ?? r.region} ${fragmentCount(world, r.region)}/${r.fragments}${world.tresors?.caches[r.region] ? (world.tresors.caches[r.region]!.prise ? ' ✔' : ' 📍') : ''}`);
  return `🗺️ Fragments de carte : ${parts.join(' · ')}`;
}

/** Vrai quand tous les fragments de la région sont réunis. */
export function isMapComplete(world: Readonly<WorldState>, data: Readonly<GameData>, region: string): boolean {
  const def = regionDef(data, region);
  return def !== undefined && fragmentCount(world, region) >= def.fragments;
}

/** Note un fragment trouvé à la source `key` (« epave:12 », « repere:grotte »…) ; vrai s'il est nouveau. */
export function findFragment(world: WorldState, data: Readonly<GameData>, region: string | null, key: string): boolean {
  const kind = key.startsWith('repere:') ? key : key.slice(0, key.indexOf(':'));
  const def = data.tresors?.regions.find((r) => r.sources.includes(kind) && (region === null || r.region === region));
  if (def === undefined) return false;
  const found = state(world).fragments[def.region] ?? [];
  if (found.length >= def.fragments || found.includes(key)) return false;
  state(world).fragments[def.region] = [...found, key];
  world.revision += 1;
  return true;
}

/** Après le démontage d'une épave ou la fouille d'une ruine sur la case. */
export function onSourceUsed(world: WorldState, data: Readonly<GameData>, kind: 'epave' | 'ruine', x: number, y: number): void {
  const layout = islandLayout(data);
  const p = layout && world.island ? parcelIndexAt(layout, world.island, x, y) : -1;
  if (layout === undefined || p < 0) return;
  findFragment(world, data, layout.parcels[p]!.region ?? null, `${kind}:${p}`);
}

/** Case du repère (même non défriché) ; null s'il n'existe pas sur la carte. */
export function repereCell(world: Readonly<WorldState>, data: Readonly<GameData>, id: string): { x: number; y: number } | null {
  const layout = islandLayout(data);
  const island = world.island;
  if (layout === undefined || island === undefined) return null;
  const parcel = layout.parcels.find((q) => q.repere?.id === id);
  if (parcel?.repere === undefined) return null;
  const t = layout.tailleParcelle;
  return { x: island.x + parcel.x * t + parcel.repere.x, y: island.y + parcel.y * t + parcel.repere.y };
}

/** Rumeur suivante : repère pas encore découvert, présent sur la carte. */
function nextRumor(world: Readonly<WorldState>, data: Readonly<GameData>): { repere: string; texte: string } | null {
  const def = data.tresors;
  if (def === undefined) return null;
  const open = def.rumeurs.filter((r) => !world.reperes?.[r.repere] && repereCell(world, data, r.repere) !== null);
  return open.length === 0 ? null : open[(world.tresors?.rumeurs ?? 0) % open.length]!;
}

/** Vrai si toucher ce repère donne une rumeur ou révèle une cache. */
export function canTell(world: Readonly<WorldState>, data: Readonly<GameData>, repereId: string): boolean {
  const def = data.tresors;
  if (def === undefined) return false;
  if (repereId === def.cartographe) return pendingReveal(world, data) !== undefined;
  return repereId === def.aubergiste && nextRumor(world, data) !== null;
}

function say(world: WorldState, pnj: string, lignes: string[]): void {
  (world.quetes ??= { etape: {}, file: [], plans: [] }).file.push({ pnj, lignes });
}

/** Région dont la carte est complète et la cache pas encore révélée. */
function pendingReveal(world: Readonly<WorldState>, data: Readonly<GameData>): TresorRegionDef | undefined {
  return data.tresors?.regions.find((r) => fragmentCount(world, r.region) >= r.fragments && world.tresors?.caches[r.region] === undefined);
}

/** Cases où cacher un butin : sol nu d'une parcelle ordinaire de la région. */
export function cacheCells(world: Readonly<WorldState>, data: Readonly<GameData>, region: string): number[] {
  const layout = islandLayout(data);
  const island = world.island;
  if (layout === undefined || island === undefined) return [];
  const { width } = world.grid;
  const out: number[] = [];
  const side = layout.zones !== undefined ? Math.max(layout.zones.largeur, layout.zones.hauteur) : layout.taille * layout.tailleParcelle;
  for (let y = island.y; y < island.y + side; y += 1) {
    for (let x = island.x; x < island.x + side; x += 1) {
      const p = parcelIndexAt(layout, island, x, y);
      const parcel = p < 0 ? undefined : layout.parcels[p]!;
      if (parcel === undefined || parcel.mer || parcel.region !== region || parcel.speciale !== null || parcel.epave !== undefined) continue;
      if (natureAt(world, data, x, y) !== NATURE_NONE || obstacleAt(world, data, x, y) !== null || repereAt(world, data, x, y) !== null || wreckAt(world, data, x, y) !== null) continue;
      out.push(y * width + x);
    }
  }
  return out;
}

/** Ysa révèle la cache de la région dont la carte est complète (mutation). */
function reveal(world: WorldState, data: Readonly<GameData>): boolean {
  const def = data.tresors;
  const region = pendingReveal(world, data);
  if (def === undefined || region === undefined) return false;
  const cells = cacheCells(world, data, region.region);
  if (cells.length === 0) return false;
  const rng = createRng((world.seed ^ SALT ^ Math.imul(def.regions.indexOf(region) + 1, 0x85ebca6b)) >>> 0);
  const cell = cells[rngInt(rng, cells.length)]!;
  state(world).caches[region.region] = { x: cell % world.grid.width, y: Math.floor(cell / world.grid.width) };
  say(world, def.pnjCartographe, region.revelation);
  return true;
}

/** Le joueur touche le repère de l'aubergiste ou de la cartographe (mutation) ; vrai si quelque chose a eu lieu. */
export function tellAt(world: WorldState, data: Readonly<GameData>, repereId: string): boolean {
  const def = data.tresors;
  if (def === undefined) return false;
  if (repereId === def.cartographe) return reveal(world, data);
  if (repereId !== def.aubergiste) return false;
  const rumor = nextRumor(world, data);
  if (rumor === null) return false;
  say(world, def.pnjAubergiste, [rumor.texte]);
  const s = state(world);
  s.rumeurs += 1;
  const cell = repereCell(world, data, rumor.repere);
  if (cell !== null) s.flash = { ...cell, jusqua: world.tick + def.clignotementTicks };
  return true;
}

/** Marqueur de cache à la case, pas encore ouvert. */
export function cacheAt(world: Readonly<WorldState>, x: number, y: number): string | null {
  const caches = world.tresors?.caches;
  if (caches === undefined) return null;
  for (const region of Object.keys(caches)) {
    const c = caches[region]!;
    if (c.prise !== 1 && c.x === x && c.y === y) return region;
  }
  return null;
}

/** Vrai si la cache est sous la case et sa parcelle défrichée. */
export function canOpenCache(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const layout = islandLayout(data);
  const p = layout && world.island ? parcelIndexAt(layout, world.island, x, y) : -1;
  return cacheAt(world, x, y) !== null && world.island?.parcels[p] === 'defrichee';
}

/** Ouvre la cache sous la case (mutation) : pièces rares et trouvaille. */
export function openCache(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const region = cacheAt(world, x, y);
  const def = region === null ? undefined : regionDef(data, region);
  if (region === null || def === undefined) return 'empty';
  if (!canOpenCache(world, data, x, y)) return 'notCleared';
  const layout = islandLayout(data);
  const p = layout && world.island ? parcelIndexAt(layout, world.island, x, y) : -1;
  const inventory = (world.pieces ??= {});
  for (const [id, n] of Object.entries(def.cache.pieces)) inventory[id] = (inventory[id] ?? 0) + n;
  if (def.cache.trouvaille) {
    const roll = createRng((world.seed ^ SALT ^ (y * world.grid.width + x)) >>> 0)();
    const id = drawTrouvaille(world, data, 'epave', roll, null, null, region);
    if (id !== null) grantTrouvaille(world, id, p);
  }
  state(world).caches[region]!.prise = 1;
  return null;
}

/** Source de fragment que Corvin peut encore indiquer : clé et case à faire clignoter. */
export function hintable(world: Readonly<WorldState>, data: Readonly<GameData>): Array<{ key: string; x: number; y: number }> {
  const layout = islandLayout(data);
  const island = world.island;
  const out: Array<{ key: string; x: number; y: number }> = [];
  if (layout === undefined || island === undefined || data.tresors === undefined) return out;
  const t = layout.tailleParcelle;
  for (const def of data.tresors.regions) {
    const found = world.tresors?.fragments[def.region] ?? [];
    if (found.length >= def.fragments) continue;
    for (const source of def.sources) {
      if (source.startsWith('repere:')) {
        const cell = repereCell(world, data, source.slice(7));
        if (cell !== null && !found.includes(source)) out.push({ key: source, ...cell });
        continue;
      }
      layout.parcels.forEach((parcel, p) => {
        const key = `${source}:${p}`;
        if (parcel.region !== def.region || found.includes(key)) return;
        const x = island.x + parcel.x * t + (parcel.epave?.x ?? 0);
        const y = island.y + parcel.y * t + (parcel.epave?.y ?? 0);
        const here = source === 'epave' ? parcel.epave !== undefined && wreckAt(world, data, x, y) !== null : source === 'ruine' && parcel.speciale === 'ruine' && !world.ruines?.[p];
        if (here) out.push({ key, x, y });
      });
    }
  }
  return out.filter((h) => !world.tresors?.indices.includes(h.key));
}

/** Corvin indique une source (mutation) : elle clignote. */
export function giveHint(world: WorldState, data: Readonly<GameData>, roll: number): boolean {
  const list = hintable(world, data);
  const hint = list[roll % Math.max(1, list.length)];
  if (hint === undefined || data.tresors === undefined) return false;
  const s = state(world);
  s.indices.push(hint.key);
  s.flash = { x: hint.x, y: hint.y, jusqua: world.tick + data.tresors.clignotementTicks * 3 };
  return true;
}
