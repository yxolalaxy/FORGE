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
import { finiteStockAt, BELT_TUNNEL_IN, BELT_TUNNEL_OUT, DIRECTION_DX, DIRECTION_DY, TILE_BELT, TILE_EMPTY, hasTool, storedCount } from '../core/types';
import type {
  CommandRejectReason,
  GameData,
  GridSize,
  IsletParcelData,
  MineParcelData,
  IslandDef,
  IslandLayout,
  IslandQuery,
  IslandState,
  MapDepositDef,
  ItemId,
  DepositParcelData,
  Parcel,
  ParcelObstacle,
  ParcelState,
  PassageDef,
  PlacedRepere,
  PlacedWreck,
  RepereDef,
  RingDef,
  RuinParcelData,
  WreckDef,
  WorldState,
} from '../core/types';
import { rebuildBelts } from './belts';
import { removeFromStacks } from './crafters';
import { buildMapLayout } from './map';
import { createRng, rngInt } from './rng';
import { canFind, drawTrouvaille, grantTrouvaille, nextPage } from './trouvailles';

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

/** Sépare le tirage des épaves des autres tirages d'une parcelle. */
const WRECK_SALT = 0x7a3c91d5;

/**
 * Pose les épaves : celles écrites à la main, puis celles de la graine sur les
 * parcelles ordinaires (plages et bords de rivière surtout). Les obstacles
 * qu'une épave recouvre disparaissent.
 */
function placeWrecks(def: Readonly<IslandDef>, wrecks: readonly WreckDef[], parcels: Parcel[]): void {
  if (wrecks.length === 0) return;
  const { taille, tailleParcelle: t } = def;
  const at = (x: number, y: number): Parcel | undefined => (x >= 0 && y >= 0 && x < taille && y < taille ? parcels[y * taille + x] : undefined);
  for (const p of parcels) {
    if (p.mer) continue;
    const rng = createRng(parcelSeed(def.graine ^ WRECK_SALT, p.x, p.y));
    let wreck: WreckDef | undefined;
    if (p.speciale === 'epave') {
      const id = def.speciales.find((s) => s.x === p.x && s.y === p.y)?.donnees.epave;
      wreck = wrecks.find((w) => w.id === id);
    } else if (p.speciale === null && def.tiragesEpaves !== undefined) {
      const around = [at(p.x, p.y - 1), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x - 1, p.y)];
      const { plage, riviere, ailleurs } = def.tiragesEpaves;
      const chance = around.some((n) => n === undefined || n.mer) ? plage : around.some((n) => n?.speciale === 'riviere') ? riviere : ailleurs;
      const roll = rngInt(rng, SEA_SCALE);
      const list = wrecks.filter((w) => w.ere === p.ere);
      if (list.length > 0 && roll < Math.round(chance * SEA_SCALE)) wreck = list[rngInt(rng, list.length)];
    }
    if (wreck === undefined) continue;
    const [w, h] = wreck.taille;
    const x = rngInt(rng, t - w + 1);
    // Jamais dans le fleuve.
    const bank = def.fleuve?.ligne === p.y ? def.fleuve.largeur : 0;
    const y = Math.max(bank, rngInt(rng, t - h + 1));
    p.epave = { id: wreck.id, x, y };
    p.obstacles = p.obstacles.filter((o) => o.x < x || o.x >= x + w || o.y < y || o.y >= y + h);
  }
}

/** Vrai si la case (relative à la parcelle) est dans la rivière : paliers de 3 cases. */
function riverCell(t: number, lx: number, ly: number): boolean {
  const mid = Math.floor(t / 2);
  // La case de raccord garde la rivière continue.
  const row = (col: number): number => mid + (Math.floor(col / 3) % 2);
  return ly === row(lx) || (lx > 0 && ly === row(lx - 1));
}

/** Vrai si la case de la parcelle est prise par son épave ou sa rivière. */
function reserved(parcel: Readonly<Parcel>, wrecks: readonly WreckDef[], t: number, lx: number, ly: number, mine?: Readonly<MineParcelData>): boolean {
  if (mine !== undefined && parcel.speciale === 'mine') {
    const { colline: h, entree, sortie, x = 0, y = 0, cote } = mine;
    if (lx >= h.x && ly >= h.y && lx < h.x + h.largeur && ly < h.y + h.hauteur) return true;
    if ((lx === entree.x && ly === entree.y) || (lx === sortie.x && ly === sortie.y)) return true;
    if (lx >= x && ly >= y && lx < x + cote && ly < y + cote) return true;
  }
  if (parcel.speciale === 'riviere' && riverCell(t, lx, ly)) return true;
  const e = parcel.epave;
  if (e === undefined) return false;
  const size = wrecks.find((w) => w.id === e.id)?.taille;
  return size !== undefined && lx >= e.x && ly >= e.y && lx < e.x + size[0] && ly < e.y + size[1];
}

/** Premier emplacement libre pour le bloc, en partant de (x, y) ; null si aucun. */
function freeSpot(t: number, [w, h]: readonly [number, number], x: number, y: number, blocked: (lx: number, ly: number) => boolean): { x: number; y: number } | null {
  for (let k = 0; k < t * t; k += 1) {
    const i = (y * t + x + k) % (t * t);
    const px = i % t;
    const py = Math.floor(i / t);
    if (px + w > t || py + h > t) continue;
    let free = true;
    for (let dy = 0; free && dy < h; dy += 1) {
      for (let dx = 0; free && dx < w; dx += 1) free = !blocked(px + dx, py + dy);
    }
    if (free) return { x: px, y: py };
  }
  return null;
}

/** Données de la mine de la parcelle, ou undefined. */
function mineOf(def: Readonly<IslandDef>, parcel: Readonly<Parcel>): MineParcelData | undefined {
  if (parcel.speciale !== 'mine') return undefined;
  if (parcel.donnees !== undefined) return parcel.donnees as unknown as MineParcelData;
  return def.speciales.find((s) => s.x === parcel.x && s.y === parcel.y)?.donnees as unknown as MineParcelData | undefined;
}

/** Pose les blocs des repères ; les obstacles qu'ils recouvrent disparaissent. */
function placeReperes(def: Readonly<IslandDef>, wrecks: readonly WreckDef[], reperes: readonly RepereDef[], parcels: Parcel[]): void {
  const t = def.tailleParcelle;
  for (const r of reperes) {
    const p = parcels[r.parcelle[1] * def.taille + r.parcelle[0]]!;
    const bank = def.fleuve?.ligne === p.y ? def.fleuve.largeur : 0;
    // Un pont enjambe le fleuve : il reste exactement à sa place.
    const at = r.repare ? { x: r.case[0], y: r.case[1] } : freeSpot(t, r.bloc.taille, r.case[0], r.case[1], (lx, ly) => ly < bank || reserved(p, wrecks, t, lx, ly, mineOf(def, p)));
    if (at === null) continue;
    const [w, h] = r.bloc.taille;
    p.repere = { id: r.id, ...at };
    p.obstacles = p.obstacles.filter((o) => o.x < at.x || o.x >= at.x + w || o.y < at.y || o.y >= at.y + h);
  }
}

/**
 * Grille complète de l'île, pure et déterministe : parcelles spéciales écrites
 * à la main ; mer tirée sur l'anneau extérieur (jamais une spéciale ni une
 * voisine du départ) ; gisement et obstacles tirés dans la table de l'anneau.
 */
export function buildIsland(def: Readonly<IslandDef>, wrecks: readonly WreckDef[] = [], reperes: readonly RepereDef[] = []): IslandLayout {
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
      const ring = rings.get(anneau);
      const repere = reperes.some((r) => r.parcelle[0] === x && r.parcelle[1] === y);
      const mer = s?.type === 'ilot' || (s === undefined && !repere && !nearStart && anneau === center && seaRoll < Math.round(def.mer.chance * SEA_SCALE));
      // La grotte garde le décor de son anneau : il y a de quoi creuser.
      const plain = !mer && (s === undefined || s.type === 'grotte') && ring !== undefined;
      const gisement = mer || s !== undefined || ring === undefined ? null : pick(rng, ring.gisements, (g) => g.ressource);
      const drawn = plain ? drawObstacles(rng, ring!, tailleParcelle) : [];
      const obstacles = def.fleuve?.ligne === y ? drawn.filter((o) => o.y >= def.fleuve!.largeur) : drawn;
      const mult = s?.donnees.multTrouvailles;
      parcels.push({
        ...(typeof mult === 'number' ? { multTrouvailles: mult } : {}),
        ...(def.fleuve !== undefined && y < def.fleuve.ligne ? { rive: 2 as const } : {}),
        x,
        y,
        anneau,
        mer,
        speciale: s?.type ?? null,
        ere: ring?.ere ?? null,
        gisement,
        obstacles,
        indice: s?.indice ?? '',
        icone: icon(s?.type ?? (repere ? 'pnj' : gisement)),
      });
    }
  }
  placeWrecks(def, wrecks, parcels);
  placeReperes(def, wrecks, reperes, parcels);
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
  const key = data.map ?? def;
  let layout = layouts.get(key);
  if (layout === undefined) {
    layout = data.map ? buildMapLayout(data.map, def, data.eras, data.epaves) : buildIsland(def, data.epaves, data.reperes);
    layouts.set(key, layout);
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
  // Zones : la zone de départ et ses voisines défrichées, l'anneau suivant repéré.
  if (layout.zones !== undefined) {
    if (layout.zones.largeur > grid.width || layout.zones.hauteur > grid.height) return undefined;
    const open = (p: Readonly<Parcel>): boolean => !p.mer && !p.ferme && p.rive === undefined;
    const d = zoneDistances(layout, layout.depart, 2, open);
    return { x: 0, y: 0, parcels: layout.parcels.map((p, i) => (!open(p) || d[i]! < 0 ? 'cachee' : d[i]! <= 1 ? 'defrichee' : 'reperee')) };
  }
  const side = taille * t;
  if (side > grid.width || side > grid.height) return undefined;
  const start = layout.parcels[layout.depart];
  const place = (gridSide: number, at: number): number =>
    Math.min(gridSide - side, Math.max(0, Math.floor(gridSide / 2) - (at * t + Math.floor(t / 2))));
  const parcels = layout.parcels.map((p): ParcelState => {
    if (start === undefined || p.mer || p.ferme) return 'cachee';
    const d = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
    return d <= 1 ? 'defrichee' : d === 2 ? 'reperee' : 'cachee';
  });
  return { x: place(grid.width, start?.x ?? 0), y: place(grid.height, start?.y ?? 0), parcels };
}

/**
 * Distance (en zones voisines) de chaque zone à `from`, jusqu'à `depth` ; −1
 * au-delà. `through` : zones qu'on peut traverser (toutes par défaut).
 */
function zoneDistances(layout: Readonly<IslandLayout>, from: number, depth: number, through: (p: Readonly<Parcel>) => boolean = () => true): number[] {
  const d = new Array<number>(layout.parcels.length).fill(-1);
  if (from < 0 || layout.zones === undefined) return d;
  d[from] = 0;
  const queue = [from];
  for (let k = 0; k < queue.length; k += 1) {
    const z = queue[k]!;
    if (d[z]! >= depth) continue;
    for (const o of layout.zones.voisines[z]!) {
      if (d[o] !== -1 || !through(layout.parcels[o]!)) continue;
      d[o] = d[z]! + 1;
      queue.push(o);
    }
  }
  return d;
}

/** Index de la parcelle sous la case (x, y), ou −1 hors de l'île. */
export function parcelIndexAt(layout: Readonly<IslandLayout>, island: Readonly<IslandState>, x: number, y: number): number {
  const zones = layout.zones;
  if (zones !== undefined) {
    const lx = x - island.x;
    const ly = y - island.y;
    if (lx < 0 || ly < 0 || lx >= zones.largeur || ly >= zones.hauteur) return -1;
    return zones.of[ly * zones.largeur + lx] ?? -1;
  }
  const t = layout.tailleParcelle;
  const px = Math.floor((x - island.x) / t);
  const py = Math.floor((y - island.y) / t);
  if (px < 0 || py < 0 || px >= layout.taille || py >= layout.taille) return -1;
  return py * layout.taille + px;
}

/** Coordonnées de la case relatives à l'origine de la parcelle `p` (grille ou zone). */
function localX(layout: Readonly<IslandLayout>, island: Readonly<IslandState>, p: Readonly<Parcel>, x: number): number {
  return x - island.x - p.x * layout.tailleParcelle;
}
function localY(layout: Readonly<IslandLayout>, island: Readonly<IslandState>, p: Readonly<Parcel>, y: number): number {
  return y - island.y - p.y * layout.tailleParcelle;
}

/** Obstacle tiré sur la case (x, y), retiré ou non ; null sans île ou hors obstacle. */
export function obstacleAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): ParcelObstacle | null {
  const island = world.island;
  if (island === undefined) return null;
  const layout = islandLayout(data);
  if (layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return null;
  const parcel = layout.parcels[p]!;
  const lx = localX(layout, island, parcel, x);
  const ly = localY(layout, island, parcel, y);
  const list = parcel.obstacles;
  for (let i = 0; i < list.length; i += 1) {
    const o = list[i]!;
    if (o.x === lx && o.y === ly) return o;
  }
  return null;
}

/**
 * Épave de la parcelle `p` encore en place, ou null : la démonter met ses cases
 * dans `cleared`, et une seule suffit à la faire disparaître (vieilles
 * sauvegardes : rien n'apparaît sous une construction).
 */
function wreckOf(world: Readonly<WorldState>, data: Readonly<GameData>, layout: Readonly<IslandLayout>, p: number): PlacedWreck | null {
  const parcel = layout.parcels[p];
  const island = world.island;
  if (parcel?.epave === undefined || island === undefined) return null;
  const def = data.epaves?.find((w) => w.id === parcel.epave!.id);
  if (def === undefined) return null;
  const t = layout.tailleParcelle;
  const x = island.x + parcel.x * t + parcel.epave.x;
  const y = island.y + parcel.y * t + parcel.epave.y;
  if (world.cleared !== undefined) {
    for (let dy = 0; dy < def.taille[1]; dy += 1) {
      for (let dx = 0; dx < def.taille[0]; dx += 1) if (world.cleared[(y + dy) * world.grid.width + x + dx]) return null;
    }
  }
  return { def, x, y };
}

/** Épave encore en place sur la case (x, y), ou null. */
export function wreckAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): PlacedWreck | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  const e = p < 0 ? undefined : layout.parcels[p]!.epave;
  if (e === undefined) return null;
  const lx = localX(layout, island, layout.parcels[p]!, x) - e.x;
  const ly = localY(layout, island, layout.parcels[p]!, y) - e.y;
  if (lx < 0 || ly < 0) return null;
  const found = wreckOf(world, data, layout, p);
  return found !== null && lx < found.def.taille[0] && ly < found.def.taille[1] ? found : null;
}

/**
 * Repère de la parcelle `p` une fois défrichée, ou null. Une construction
 * d'ancienne sauvegarde (marquée dans `cleared`) le déplace sur la première
 * place libre.
 */
function repereOf(world: Readonly<WorldState>, data: Readonly<GameData>, layout: Readonly<IslandLayout>, p: number): PlacedRepere | null {
  const parcel = layout.parcels[p];
  const island = world.island;
  if (parcel?.repere === undefined || island === undefined || island.parcels[p] !== 'defrichee') return null;
  const def = data.reperes?.find((r) => r.id === parcel.repere!.id);
  if (def === undefined) return null;
  const t = layout.tailleParcelle;
  const ox = island.x + parcel.x * t;
  const oy = island.y + parcel.y * t;
  const built = (lx: number, ly: number): boolean => Boolean(world.cleared?.[(oy + ly) * world.grid.width + ox + lx]);
  // Pont réparé : ce n'est plus un bloc, ses cases sont libres.
  if (def.repare !== undefined && world.projets?.[def.action?.projet ?? '']?.termine) return null;
  let at: { x: number; y: number } | null = parcel.repere;
  const [w, h] = def.bloc.taille;
  let covered = false;
  for (let dy = 0; !covered && dy < h; dy += 1) {
    for (let dx = 0; !covered && dx < w; dx += 1) covered = built(at.x + dx, at.y + dy);
  }
  if (covered && def.repare === undefined && layout.zones === undefined) {
    at = freeSpot(t, def.bloc.taille, at.x, at.y, (lx, ly) =>
      built(lx, ly) || reserved(parcel, data.epaves ?? [], t, lx, ly, mineOf(data.island!, parcel)) || parcel.obstacles.some((o) => o.x === lx && o.y === ly));
  }
  return at === null ? null : { def, x: ox + at.x, y: oy + at.y };
}

/** Repère dont le bloc couvre la case, ou null. */
export function repereAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): PlacedRepere | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  const found = p >= 0 && layout.parcels[p]!.repere !== undefined ? repereOf(world, data, layout, p) : null;
  if (found !== null) {
    const [w, h] = found.def.bloc.taille;
    if (x >= found.x && y >= found.y && x < found.x + w && y < found.y + h) return found;
  }
  return passageAt(world, data, x, y);
}

/** Passage de la carte posé : son bloc (coin haut-gauche), sa zone, sa zone d'arrivée. */
interface PlacedPassage {
  def: PassageDef;
  bulle: RepereDef;
  x: number;
  y: number;
  zone: number;
  /** Zone d'arrivée (passage vers une région qui ne touche pas la sienne), −1 : aucune. */
  arrivee: number;
}

const passageLists = new WeakMap<object, PlacedPassage[]>();

/** Passages à bloc propre (pas le pont, porté par son repère), calculés une fois par carte. */
function placedPassages(data: Readonly<GameData>): readonly PlacedPassage[] {
  const map = data.map;
  if (map === undefined || data.passages === undefined) return [];
  let out = passageLists.get(map);
  if (out === undefined) {
    out = [];
    for (const def of data.passages) {
      const o = map.objets.find((obj) => obj.type === 'passage' && obj.props.id === def.id);
      if (o === undefined || def.bulle === undefined) continue;
      const { arrivee_x: ax, arrivee_y: ay } = o.props;
      const arrivee = typeof ax === 'number' && typeof ay === 'number' ? (map.zone[ay * map.largeur + ax] ?? -1) : -1;
      out.push({ def, bulle: def.bulle, x: o.x, y: o.y, zone: map.zone[o.y * map.largeur + o.x] ?? -1, arrivee });
    }
    passageLists.set(map, out);
  }
  return out;
}

/** Vrai quand le projet du passage est terminé (un passage verrouillé ne s'ouvre jamais). */
export function isPassageOpen(world: Readonly<WorldState>, def: Readonly<PassageDef>): boolean {
  return def.projet !== undefined && Boolean(world.projets?.[def.projet]?.termine);
}

/** Bloc d'un passage fermé, sur une zone défrichée, qui couvre la case ; sinon null. */
function passageAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): PlacedRepere | null {
  const list = placedPassages(data);
  for (let i = 0; i < list.length; i += 1) {
    const placed = list[i]!;
    const [w, h] = placed.bulle.bloc.taille;
    if (x < placed.x || y < placed.y || x >= placed.x + w || y >= placed.y + h) continue;
    if (world.island?.parcels[placed.zone] !== 'defrichee' || isPassageOpen(world, placed.def)) return null;
    return { def: placed.bulle, x: placed.x, y: placed.y };
  }
  return null;
}

/** Vrai si un passage terminé mène à la région. */
function regionOpened(world: Readonly<WorldState>, data: Readonly<GameData>, region: string | undefined): boolean {
  const list = data.passages;
  if (region === undefined || list === undefined) return false;
  for (let i = 0; i < list.length; i += 1) if (list[i]!.vers === region && isPassageOpen(world, list[i]!)) return true;
  return false;
}

/** Outils qui manquent pour la commande (pour le message de refus) ; [] sinon. */
export function missingTools(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number, clearing: boolean): ItemId[] {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return [];
  let wanted: ItemId[] = [];
  if (clearing) {
    const p = parcelIndexAt(layout, island, x, y);
    const cost = data.island?.anneaux.find((r) => r.anneau === layout.parcels[p]?.anneau)?.coutDefrichage;
    if (cost !== undefined && cost.outil !== '') wanted = [cost.outil];
  } else {
    const obstacle = data.island?.obstacles[obstacleAt(world, data, x, y)?.type ?? ''];
    wanted = wreckAt(world, data, x, y)?.def.outil ?? (obstacle ? [obstacle.outil] : []);
  }
  return wanted.filter((id) => !hasTool(world, data, id));
}

/** Index de la parcelle sous la case, ou −1 sans île. */
export function parcelOfCell(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): number {
  const layout = islandLayout(data);
  return world.island && layout ? parcelIndexAt(layout, world.island, x, y) : -1;
}

/** Vrai si la parcelle cache une trouvaille garantie (ruine pas vidée ou épave). */
function hasGuaranteedFind(world: Readonly<WorldState>, data: Readonly<GameData>, layout: Readonly<IslandLayout>, p: number): boolean {
  const parcel = layout.parcels[p];
  if (parcel === undefined) return false;
  if (parcel.speciale === 'ruine' && !world.ruines?.[p] && canFind(world, data, 'ruine', parcel.anneau)) return true;
  const def = wreckOf(world, data, layout, p)?.def;
  if (def === undefined) return false;
  return def.butin.trouvaille === true
    ? canFind(world, data, 'epave', parcel.anneau, def.ere)
    : nextPage(world, data, 'epave', parcel.anneau) !== null;
}

/** Fouille d'une ruine ou d'une épave : un objet (ou rien) et la page suivante du journal. */
function grantSearch(world: WorldState, data: Readonly<GameData>, source: 'ruine' | 'epave', parcelle: number, object: string | null): void {
  if (object !== null) grantTrouvaille(world, object, parcelle);
  const page = nextPage(world, data, source, islandLayout(data)!.parcels[parcelle]!.anneau);
  if (page !== null) grantTrouvaille(world, page, parcelle);
}

/** Démonte l'épave (mutation, tout ou rien) et donne son butin ; raison du refus, ou null. */
function dismantle(world: WorldState, data: Readonly<GameData>, wreck: Readonly<PlacedWreck>): CommandRejectReason | null {
  const { outil, butin, taille } = wreck.def;
  if (!outil.some((id) => hasTool(world, data, id))) return 'missingTool';
  const inventory = (world.pieces ??= {});
  for (const [id, n] of Object.entries(butin.pieces)) inventory[id] = (inventory[id] ?? 0) + n;
  const roll = createRng((world.seed ^ FIND_SALT ^ Math.imul(wreck.y * world.grid.width + wreck.x + 1, 0x85ebca6b)) >>> 0)();
  const at = parcelOfCell(world, data, wreck.x, wreck.y);
  const region = islandLayout(data)?.parcels[at]?.region ?? null;
  const object = butin.trouvaille === true ? drawTrouvaille(world, data, 'epave', roll, null, wreck.def.ere, region) : null;
  grantSearch(world, data, 'epave', at, object);
  if (butin.fragmentPlan !== undefined) {
    const { recherche, reduction } = butin.fragmentPlan;
    const fragments = (world.fragments ??= {});
    fragments[recherche] = Math.max(fragments[recherche] ?? 0, reduction);
  }
  const cleared = (world.cleared ??= {});
  for (let dy = 0; dy < taille[1]; dy += 1) {
    for (let dx = 0; dx < taille[0]; dx += 1) cleared[(wreck.y + dy) * world.grid.width + wreck.x + dx] = 1;
  }
  return null;
}

/** Données d'une parcelle spéciale de type `type`, ou undefined. */
function specialData(data: Readonly<GameData>, parcel: Readonly<Parcel>, type: string): Record<string, unknown> | undefined {
  if (parcel.speciale !== type) return undefined;
  if (parcel.donnees !== undefined) return parcel.donnees;
  const list = data.island!.speciales;
  for (let i = 0; i < list.length; i += 1) {
    const s = list[i]!;
    if (s.x === parcel.x && s.y === parcel.y) return s.donnees;
  }
  return undefined;
}

/** Amas d'une parcelle « gisement », « mine » ou « grotte » qui couvre la case, ou null. */
export function parcelDepositAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): DepositParcelData | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return null;
  const parcel = layout.parcels[p]!;
  const d = (specialData(data, parcel, 'gisement') ?? specialData(data, parcel, 'mine') ?? specialData(data, parcel, 'grotte') ?? specialData(data, parcel, 'tourbiere')) as DepositParcelData | undefined;
  if (d === undefined) return null;
  // Amas centré dans la parcelle (virtuelle sur la carte Tiled).
  const centered = Math.floor((data.island!.tailleParcelle - d.cote) / 2);
  const fixed = parcel.speciale === 'mine';
  const lx = localX(layout, island, parcel, x) - (fixed ? (d.x ?? centered) : centered);
  const ly = localY(layout, island, parcel, y) - (fixed ? (d.y ?? centered) : centered);
  if (lx < 0 || ly < 0 || lx >= d.cote || ly >= d.cote) return null;
  // Case épuisée : de la terre ordinaire.
  return d.stock !== undefined && finiteStockAt(world, data, x, y)?.left === 0 ? null : d;
}

/** Vrai si la case à stock fini est vide. */
export function isExhausted(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  return world.extrait !== undefined && finiteStockAt(world, data, x, y)?.left === 0;
}

/** Retire une unité d'une case à stock fini ; sans effet ailleurs. */
export function consumeStock(world: WorldState, data: Readonly<GameData>, x: number, y: number): void {
  const stock = finiteStockAt(world, data, x, y);
  if (stock === null || stock.left === 0) return;
  const i = y * world.grid.width + x;
  const extrait = (world.extrait ??= {});
  extrait[i] = (extrait[i] ?? 0) + 1;
  if (stock.left === 1) {
    world.epuisees = (world.epuisees ?? 0) + 1;
    world.revision += 1;
  }
}

/** Vrai si la case porte une source chaude. */
export function isGeyser(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return false;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0 || layout.parcels[p]!.speciale !== 'geyser') return false;
  const parcel = layout.parcels[p]!;
  const lx = localX(layout, island, parcel, x);
  const ly = localY(layout, island, parcel, y);
  const list = specialData(data, parcel, 'geyser')?.geysers as Array<{ x: number; y: number }>;
  for (let k = 0; k < list.length; k += 1) if (list[k]!.x === lx && list[k]!.y === ly) return true;
  return false;
}

/** Gisement de la carte Tiled sous la case, ou null. */
export function mapDepositAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): MapDepositDef | null {
  const map = data.map;
  const island = world.island;
  if (map === undefined || island === undefined) return null;
  const lx = x - island.x;
  const ly = y - island.y;
  if (lx < 0 || ly < 0 || lx >= map.largeur || ly >= map.hauteur) return null;
  const g = map.gisement[ly * map.largeur + lx]!;
  return g < 0 ? null : map.gisements[g]!;
}

/** Vrai si le gisement de la case attend encore sa recherche. */
export function isDepositLocked(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const need = parcelDepositAt(world, data, x, y)?.recherche ?? mapDepositAt(world, data, x, y)?.recherche;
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
  const parcel = layout.parcels[p]!;
  return riverCell(layout.tailleParcelle, localX(layout, island, parcel, x), localY(layout, island, parcel, y));
}

/** Vrai si la case est dans le fleuve et pas sur un pont réparé. */
export function isFleuve(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const island = world.island;
  const fleuve = data.map ? undefined : data.island?.fleuve;
  const layout = island && islandLayout(data);
  if (island === undefined || fleuve === undefined || layout === undefined) return false;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return false;
  const parcel = layout.parcels[p]!;
  const t = layout.tailleParcelle;
  const ly = (y - island.y) % t;
  if (parcel.y !== fleuve.ligne || ly >= fleuve.largeur) return false;
  return !onBridge(world, data, parcel, (x - island.x) % t, ly);
}

/** Vrai si la case (relative à la parcelle) porte un pont dont le projet est terminé. */
function onBridge(world: Readonly<WorldState>, data: Readonly<GameData>, parcel: Readonly<Parcel>, lx: number, ly: number): boolean {
  const at = parcel.repere;
  if (at === undefined) return false;
  const list = data.reperes!;
  for (let i = 0; i < list.length; i += 1) {
    const def = list[i]!;
    if (def.id !== at.id) continue;
    const [w, h] = def.bloc.taille;
    return def.repare !== undefined && Boolean(world.projets?.[def.action?.projet ?? '']?.termine)
      && lx >= at.x && ly >= at.y && lx < at.x + w && ly < at.y + h;
  }
  return false;
}

/** Vrai si la case est sur le tablier d'un pont réparé. */
export function isBridge(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const island = world.island;
  const layout = island && islandLayout(data);
  // Carte Tiled : le pont enjambe une rivière de la carte.
  if (island === undefined || (!data.map && data.island?.fleuve === undefined) || layout === undefined) return false;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0) return false;
  const parcel = layout.parcels[p]!;
  return onBridge(world, data, parcel, localX(layout, island, parcel, x), localY(layout, island, parcel, y));
}

/** Vrai si la parcelle est au-delà du fleuve et que le pont n'est pas encore réparé. */
function beyondRiver(world: Readonly<WorldState>, data: Readonly<GameData>, parcel: Readonly<Parcel>): boolean {
  // Région fermée de la carte : ouverte par un passage terminé.
  if (parcel.ferme) return !regionOpened(world, data, parcel.region);
  if (parcel.rive === undefined) return false;
  const list = data.projets;
  for (let i = 0; i < (list?.length ?? 0); i += 1) {
    const def = list![i]!;
    if (def.recompense.rive === parcel.rive && world.projets?.[def.id]?.termine) return false;
  }
  return true;
}

/** Distance de repérage autour du territoire. */
function rangeOf(world: Readonly<WorldState>, data: Readonly<GameData>): number {
  const r = data.island?.porteeReperage;
  if (r === undefined) return 1;
  return world.research.done.includes(r.recherche) ? r.portee : r.base;
}

/** Les parcelles cachées à portée deviennent repérées (jamais au-delà d'un fleuve sans pont). */
function spotAround(world: WorldState, data: Readonly<GameData>, layout: Readonly<IslandLayout>, parcel: Readonly<Parcel>): void {
  const island = world.island!;
  const { taille } = layout;
  const r = rangeOf(world, data);
  if (layout.zones !== undefined) {
    const d = zoneDistances(layout, layout.parcels.indexOf(parcel), r, (p) => !p.mer);
    d.forEach((v, n) => {
      const next = layout.parcels[n]!;
      if (v > 0 && !next.mer && island.parcels[n] === 'cachee' && !beyondRiver(world, data, next)) island.parcels[n] = 'reperee';
    });
    return;
  }
  for (let py = Math.max(0, parcel.y - r); py <= Math.min(taille - 1, parcel.y + r); py += 1) {
    for (let px = Math.max(0, parcel.x - r); px <= Math.min(taille - 1, parcel.x + r); px += 1) {
      const n = py * taille + px;
      const next = layout.parcels[n]!;
      if (!next.mer && island.parcels[n] === 'cachee' && !beyondRiver(world, data, next)) island.parcels[n] = 'reperee';
    }
  }
}

/** Vrai une fois visité un repère qui révèle la côte. */
function coastRevealed(world: Readonly<WorldState>, data: Readonly<GameData>): boolean {
  return data.reperes?.some((r) => r.effet === 'revelerCote' && world.reperes?.[r.id]) ?? false;
}

/** Effets des repères visités : côte (phare) et silhouette de l'îlot. */
export function applyReveals(world: WorldState, data: Readonly<GameData>): void {
  const layout = islandLayout(data);
  const island = world.island;
  if (island === undefined || layout === undefined) return;
  const coast = coastRevealed(world, data);
  const n = layout.taille;
  const sea = (x: number, y: number): boolean => x < 0 || y < 0 || x >= n || y >= n || layout.parcels[y * n + x]!.mer;
  layout.parcels.forEach((p, i) => {
    if (island.parcels[i] !== 'cachee') return;
    const islet = specialData(data, p, 'ilot') as IsletParcelData | undefined;
    if (islet !== undefined) {
      if (islet.reveleePar.some((id) => world.reperes?.[id])) island.parcels[i] = 'reperee';
    } else if (coast && !p.mer && !beyondRiver(world, data, p) && (layout.zones ? p.cotiere === true : sea(p.x - 1, p.y) || sea(p.x + 1, p.y) || sea(p.x, p.y - 1) || sea(p.x, p.y + 1))) {
      island.parcels[i] = 'reperee';
    }
  });
}

/** Repère à nouveau autour de tout le territoire. */
function spotTerritory(world: WorldState, data: Readonly<GameData>, layout: Readonly<IslandLayout>): void {
  layout.parcels.forEach((p, i) => {
    if (!p.mer && world.island!.parcels[i] === 'defrichee') spotAround(world, data, layout, p);
  });
}

/**
 * Le pont ou un passage vient d'ouvrir une rive ou une région : repère ses
 * parcelles voisines du terrain défriché ou de l'obstacle, et la zone d'arrivée
 * d'un passage qui mène au loin (barque, galerie).
 */
export function openBank(world: WorldState, data: Readonly<GameData>, projet: string): void {
  const layout = islandLayout(data);
  const island = world.island;
  if (island === undefined || layout === undefined) return;
  spotTerritory(world, data, layout);
  for (const p of layout.parcels) {
    if (data.reperes?.some((r) => r.id === p.repere?.id && r.action?.projet === projet)) spotAround(world, data, layout, p);
  }
  for (const placed of placedPassages(data)) {
    if (placed.def.projet !== projet) continue;
    const from = layout.parcels[placed.zone];
    if (from !== undefined) spotAround(world, data, layout, from);
    if (island.parcels[placed.arrivee] === 'cachee') island.parcels[placed.arrivee] = 'reperee';
  }
  applyReveals(world, data);
}

/** Case (grille) d'une position relative à la parcelle. */
function cellOf(world: Readonly<WorldState>, layout: Readonly<IslandLayout>, parcel: Readonly<Parcel>, at: { x: number; y: number }): number {
  const t = layout.tailleParcelle;
  return (world.island!.y + parcel.y * t + at.y) * world.grid.width + world.island!.x + parcel.x * t + at.x;
}

const mineLists = new WeakMap<object, number[]>();

/** Index des parcelles « mine » (calculés une fois par grille). */
function minesOf(layout: Readonly<IslandLayout>): number[] {
  let list = mineLists.get(layout);
  if (list === undefined) {
    list = [];
    for (let i = 0; i < layout.parcels.length; i += 1) if (layout.parcels[i]!.speciale === 'mine') list.push(i);
    mineLists.set(layout, list);
  }
  return list;
}

/**
 * Appelé à chaque tick (sans allocation en régime établi) : applique la portée
 * de repérage acquise et construit le souterrain d'une mine défrichée.
 */
export function syncIsland(world: WorldState, data: Readonly<GameData>): void {
  const island = world.island;
  const def = data.island;
  if (island === undefined || def === undefined) return;
  const layout = islandLayout(data)!;
  if (def.porteeReperage !== undefined) {
    const range = rangeOf(world, data);
    if (range > (world.portee ?? def.porteeReperage.base)) {
      world.portee = range;
      spotTerritory(world, data, layout);
      world.revision += 1;
    }
  }
  const mines = minesOf(layout);
  for (let k = 0; k < mines.length; k += 1) {
    const p = mines[k]!;
    if (island.parcels[p] !== 'defrichee') continue;
    const parcel = layout.parcels[p]!;
    const mine = mineOf(def, parcel);
    if (mine === undefined) continue;
    const from = cellOf(world, layout, parcel, mine.entree);
    const to = cellOf(world, layout, parcel, mine.sortie);
    // Déjà là, ou une ancienne construction occupe la place.
    if ((world.tiles[from] ?? TILE_EMPTY) !== TILE_EMPTY || (world.tiles[to] ?? TILE_EMPTY) !== TILE_EMPTY) continue;
    const dx = Math.sign(mine.sortie.x - mine.entree.x);
    const dy = Math.sign(mine.sortie.y - mine.entree.y);
    const dir = [0, 1, 2, 3].find((d) => DIRECTION_DX[d] === dx && DIRECTION_DY[d] === dy) ?? 0;
    const kinds = (world.beltKinds ??= {});
    for (const i of [from, to]) {
      world.tiles[i] = TILE_BELT;
      world.beltDirs[i] = dir;
    }
    kinds[from] = BELT_TUNNEL_IN;
    kinds[to] = BELT_TUNNEL_OUT;
    (world.tunnels ??= {})[from] = to;
    world.revision += 1;
    rebuildBelts(world);
  }
}

/** Vrai si la case porte le souterrain d'une mine : ni démoli ni remplacé. */
export function isFixedTunnel(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const mine = mineAt(world, data, x, y);
  if (mine === null) return false;
  const { d, lx, ly } = mine;
  const kind = world.beltKinds?.[y * world.grid.width + x];
  return (kind === BELT_TUNNEL_IN && lx === d.entree.x && ly === d.entree.y) || (kind === BELT_TUNNEL_OUT && lx === d.sortie.x && ly === d.sortie.y);
}

/** Mine de la parcelle sous la case, avec la position relative ; null sinon. */
function mineAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): { d: MineParcelData; lx: number; ly: number } | null {
  const island = world.island;
  const layout = island && islandLayout(data);
  if (island === undefined || layout === undefined) return null;
  const p = parcelIndexAt(layout, island, x, y);
  if (p < 0 || layout.parcels[p]!.speciale !== 'mine') return null;
  const parcel = layout.parcels[p]!;
  return { d: mineOf(data.island!, parcel)!, lx: localX(layout, island, parcel, x), ly: localY(layout, island, parcel, y) };
}

/** Vrai si la case est sur la colline infranchissable d'une mine. */
export function isHill(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  const mine = mineAt(world, data, x, y);
  if (mine === null) return false;
  const h = mine.d.colline;
  return mine.lx >= h.x && mine.ly >= h.y && mine.lx < h.x + h.largeur && mine.ly < h.y + h.hauteur;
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
  // Une trouvaille garantie par ruine, tant qu'il en reste.
  const { ere, region = null } = islandLayout(data)!.parcels[found.parcel]!;
  const id = drawTrouvaille(world, data, 'ruine', createRng((world.seed ^ FIND_SALT ^ found.parcel) >>> 0)(), ere, null, region);
  grantSearch(world, data, 'ruine', found.parcel, id);
  return null;
}

/** Repère d'une parcelle spéciale : ruine à fouiller. */
function markerOf(world: Readonly<WorldState>, data: Readonly<GameData>, layout: Readonly<IslandLayout>, p: number): string {
  const parcel = layout.parcels[p]!;
  const state = world.island?.parcels[p] ?? 'cachee';
  if (state === 'cachee') return '';
  // Repérée, l'icône d'indice suffit : la ruine ne se montre qu'une fois défrichée.
  if (state === 'reperee' && coastRevealed(world, data)) return wreckOf(world, data, layout, p)?.def.icone ?? '';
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
export function takeStored(world: WorldState, data: Readonly<GameData>, item: ItemId, count: number): void {
  let left = count;
  const spare = Math.min(world.reserve?.[item] ?? 0, left);
  if (spare > 0) {
    world.reserve![item] = world.reserve![item]! - spare;
    left -= spare;
  }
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

const FIND_SALT = 0x2f1d5a3b;

/**
 * Retire l'obstacle de la case (mutation, tout ou rien ; l'appelant a vérifié
 * qu'il est là) et donne ses pièces ; raison du refus, ou null.
 */
export function removeObstacle(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const wreck = wreckAt(world, data, x, y);
  if (wreck !== null) return dismantle(world, data, wreck);
  const found = obstacleAt(world, data, x, y);
  const def = found ? data.island?.obstacles[found.type] : undefined;
  const layout = islandLayout(data);
  if (def === undefined || layout === undefined || world.island === undefined) return 'empty';
  const items = Object.entries(def.cout?.objets ?? {});
  const spent = Object.entries(def.cout?.pieces ?? {});
  if (!hasTool(world, data, def.outil)) return 'missingTool';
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
  const bal = data.trouvaillesBalance;
  if (bal !== undefined) {
    const rng = createRng((world.seed ^ FIND_SALT ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0);
    if (rng() / 0x100000000 < bal.tauxObstacle * (parcel.multTrouvailles ?? 1)) {
      const id = drawTrouvaille(world, data, 'obstacle', rng(), era ?? null, null, parcel.region ?? null);
      if (id !== null) grantTrouvaille(world, id, parcelOfCell(world, data, x, y));
    }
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
  if (parcel.speciale === 'ilot') return exploreIslet(world, data, index, false);
  const cost = data.island?.anneaux.find((r) => r.anneau === parcel.anneau)?.coutDefrichage;
  if (cost === undefined) return 'noClearing';
  const items = { ...cost.objets };
  if (cost.outil !== '' && !hasTool(world, data, cost.outil)) return 'missingTool';
  // Les outils donnés par le mode admin ne se consomment pas.
  if (cost.outil !== '' && cost.consomme && !world.admin?.tools) items[cost.outil] = (items[cost.outil] ?? 0) + 1;
  for (const [id, n] of Object.entries(items)) if (storedCount(world, data, id) < n) return 'notEnoughItems';
  for (const [id, n] of Object.entries(cost.pieces)) if ((world.pieces?.[id] ?? 0) < n) return 'notEnoughPieces';

  for (const [id, n] of Object.entries(items)) takeStored(world, data, id, n);
  for (const [id, n] of Object.entries(cost.pieces)) (world.pieces ??= {})[id]! -= n;
  island.parcels[index] = 'defrichee';
  spotAround(world, data, layout, parcel);
  grantCave(world, data, parcel, index);
  return null;
}

/** Explore l'îlot (mutation) : butin direct dans l'inventaire, une seule fois. */
function exploreIslet(world: WorldState, data: Readonly<GameData>, index: number, free: boolean): CommandRejectReason | null {
  const d = specialData(data, islandLayout(data)!.parcels[index]!, 'ilot') as IsletParcelData | undefined;
  if (d === undefined || world.island!.parcels[index] === 'defrichee') return 'notSpotted';
  if (!free && !world.research.done.includes(d.recherche)) return 'locked';
  const inventory = (world.pieces ??= {});
  for (const [id, n] of Object.entries(d.pieces)) inventory[id] = (inventory[id] ?? 0) + n;
  grantTrouvaille(world, d.trouvaille, index);
  world.island!.parcels[index] = 'defrichee';
  return null;
}

/** Trouvailles garanties d'une grotte, à son défrichage. */
function grantCave(world: WorldState, data: Readonly<GameData>, parcel: Readonly<Parcel>, index: number): void {
  const count = Number(specialData(data, parcel, 'grotte')?.trouvaillesGaranties ?? 0);
  const rng = createRng((world.seed ^ FIND_SALT ^ index) >>> 0);
  for (let k = 0; k < count; k += 1) {
    const region = parcel.region ?? null;
    const id = drawTrouvaille(world, data, 'ruine', rng(), parcel.ere, null, region) ?? drawTrouvaille(world, data, 'obstacle', rng(), parcel.ere, null, region);
    if (id !== null) grantTrouvaille(world, id, index);
  }
}

/** Admin : défriche toutes les parcelles de terre. Faux si rien n'a changé. */
export function clearWholeIsland(world: WorldState, data: Readonly<GameData>): boolean {
  const island = world.island;
  const layout = islandLayout(data);
  if (island === undefined || layout === undefined) return false;
  let changed = false;
  layout.parcels.forEach((p, i) => {
    // Sur la carte Tiled, le mode admin montre aussi les régions fermées.
    if (p.mer || island.parcels[i] === 'defrichee' || (!data.map && beyondRiver(world, data, p))) return;
    island.parcels[i] = 'defrichee';
    grantCave(world, data, p, i);
    changed = true;
  });
  return changed;
}

/** Admin : explore l'îlot au large, sans la recherche. */
export function exploreAllIslets(world: WorldState, data: Readonly<GameData>): void {
  islandLayout(data)?.parcels.forEach((p, i) => {
    if (world.island !== undefined && p.speciale === 'ilot') exploreIslet(world, data, i, true);
  });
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
    wreckAt: (x, y) => wreckAt(world, data, x, y),
    wreckOf: (p) => wreckOf(world, data, layout, p),
    repereAt: (x, y) => repereAt(world, data, x, y),
    bridgeAt: (x, y) => isBridge(world, data, x, y),
    hillAt: (x, y) => isHill(world, data, x, y),
    geyserAt: (x, y) => isGeyser(world, data, x, y),
    findAt: (p) => hasGuaranteedFind(world, data, layout, p),
  };
}
