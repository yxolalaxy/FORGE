/**
 * Génération pure de la grande île (aucun accès disque, rien du jeu importé) :
 * forme, régions, biomes, rivières et lacs, contenu, et zones de brouillard
 * qui suivent les biomes. Déterministe : la graine est dans les données.
 * Utilisée par scripts/gen-ile.ts (`npm run gen:ile`) et par les tests.
 */

export type Point = readonly [number, number];
export type Props = Record<string, string | number | boolean>;
export interface Item {
  name: string;
  type: string;
  x: number;
  y: number;
  props: Props;
}

export interface ResourceSpec {
  nom: string;
  gisements?: number;
  nouveau?: boolean;
  note?: string;
  /** Site spécial du jeu (tourbiere, geyser, gisement) au lieu d'un gisement simple. */
  speciale?: string;
  /** Repère du jeu posé sur le premier site. */
  repere?: string;
}
export interface RepereSpec {
  nom: string;
  /** Repère du jeu (data/reperes.json). */
  id?: string;
  /** Parcelle spéciale du jeu (data/ile.json) portée par la zone. */
  speciale?: string;
  pnj?: string;
  cotier?: boolean;
  riviere?: boolean;
}
export interface RegionSpec {
  id: string;
  nom: string;
  ere?: number;
  centre: Point;
  rayon: number;
  terrains: { principal: string; secondaires: string[] };
  ressources: ResourceSpec[];
  reperes: RepereSpec[];
  epaves: number;
}
export interface PassageSpec {
  id: string;
  de: string;
  vers: string;
  obstacle: string;
  repere?: string;
}
export interface WorldSpec {
  carte: {
    largeur: number;
    hauteur: number;
    /** Côté de la grille où sont écrites les coordonnées (mise à l'échelle). */
    reference?: number;
    graine: number;
    part_terre_visee: number;
    /** Zones : écart entre germes, taille minimale, coût d'un changement de biome. */
    zones: { ecart: number; min: number; penalite: number };
  };
  rivieres: Array<{ nom: string; points: Point[] }>;
  regions: RegionSpec[];
  passages: PassageSpec[];
}
/** Ce que le générateur lit des données du jeu (data/). */
export interface GameSpec {
  tailleParcelle: number;
  speciales: Array<{ type: string; donnees: Record<string, unknown> }>;
  reperes: Array<{ id: string; nom: string; case: [number, number]; bloc: { taille: [number, number] } }>;
  epaves: Array<{ id: string; ere: string; taille: [number, number] }>;
  /** Ids des ères, dans l'ordre (ère 1 = la première). */
  eres: string[];
}
export interface GeneratedIsland {
  width: number;
  height: number;
  seed: number;
  terrain: string[];
  region: number[];
  /** Zone de brouillard de chaque case, −1 : aucune (mer). */
  zone: number[];
  zoneCount: number;
  items: Item[];
  problems: string[];
  notes: string[];
}

/** Terrain : image de tuile du pack et couleur dans l'aperçu. */
export const TERRAINS: Record<string, readonly [string, number]> = {
  eau_profonde: ['water_deep', 0x1d4a75],
  eau: ['water_shallow', 0x3f9db0],
  sable: ['sand', 0xe6cf8f],
  herbe: ['grass', 0x6fae45],
  foret: ['forest_floor', 0x3d7a34],
  foret_dense: ['forest_floor', 0x23522a],
  roche: ['rock_ground', 0x8d8f93],
  colline: ['grass_2', 0x9aa35a],
  tourbiere: ['peat', 0x5a4030],
  marais: ['dirt', 0x52603f],
  falaise: ['rock_ground', 0x55555c],
  sable_blanc: ['sand_2', 0xf3ecd4],
  terre_rouge: ['clay', 0xb4553a],
  lave_refroidie: ['rock_ground', 0x3b3336],
  cendre: ['gravel', 0xa7a3a0],
  sable_noir: ['sand_wet', 0x2b2b30],
  dalle_batisseurs: ['path', 0xcbb893],
};
export const TERRAIN_NAMES = Object.keys(TERRAINS);

/** Familles de biomes : une zone préfère rester dans la sienne. */
const BIOME: Record<string, number> = {
  eau: 0, eau_profonde: 0, sable: 1, sable_blanc: 1, sable_noir: 1, herbe: 2, colline: 3, foret: 4, foret_dense: 4,
  roche: 5, falaise: 5, tourbiere: 6, marais: 6, terre_rouge: 7, lave_refroidie: 8, cendre: 8, dalle_batisseurs: 9,
};

/** Terrain recherché sous un gisement. */
const GROUNDS: Record<string, readonly string[]> = {
  Bois: ['foret', 'foret_dense'],
  Pierre: ['roche', 'colline'],
  Argile: ['herbe', 'tourbiere'],
  Sable: ['sable', 'sable_blanc'],
  Tourbe: ['tourbiere'],
  Houille: ['tourbiere', 'marais'],
  Bauxite: ['terre_rouge'],
  'Sable de quartz': ['sable_blanc'],
  Ilménite: ['sable_noir'],
};
/** Sol peint autour d'un gisement. */
const PAINT: Record<string, string> = { Bois: 'foret', Pierre: 'roche', Sable: 'sable' };
/** Gisements de la Côte posés près du départ (ressources de base). */
const START_RESOURCES = ['Bois', 'Pierre', 'Argile', 'Sable'];
/** Demi-côté de l'emprise réservée à un gisement. */
const DEPOSIT_RADIUS = 2;

// --- Aléatoire et bruit -----------------------------------------------------

export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bruit de valeurs sur 3 octaves, dans [0, 1]. */
export function createNoise(seed: number): (x: number, y: number, scale: number, channel?: number) => number {
  const hash = (x: number, y: number, c: number): number =>
    createRandom(Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(c + 1, 1442695041) ^ seed)();
  const smooth = (x: number, y: number, c: number): number => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = (x - x0) ** 2 * (3 - 2 * (x - x0));
    const fy = (y - y0) ** 2 * (3 - 2 * (y - y0));
    const top = hash(x0, y0, c) * (1 - fx) + hash(x0 + 1, y0, c) * fx;
    const bottom = hash(x0, y0 + 1, c) * (1 - fx) + hash(x0 + 1, y0 + 1, c) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  return (x, y, scale, channel = 0) =>
    (smooth(x / scale, y / scale, channel) * 4 + smooth((2 * x) / scale, (2 * y) / scale, channel + 50) * 2 + smooth((4 * x) / scale, (4 * y) / scale, channel + 90)) / 7;
}

export const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

// --- Grille -----------------------------------------------------------------

export function createGrid(width: number, height: number) {
  const size = width * height;
  const at = (i: number): Point => [i % width, Math.floor(i / width)];
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height;
  const near = (i: number, radius = 1, diagonals = false): number[] => {
    const x = i % width;
    const y = Math.floor(i / width);
    const out: number[] = [];
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if ((dx === 0 && dy === 0) || (!diagonals && Math.abs(dx) + Math.abs(dy) > radius)) continue;
        if (inside(x + dx, y + dy)) out.push((y + dy) * width + x + dx);
      }
    }
    return out;
  };
  /** Composantes connexes (4 voisins) des cases retenues, la plus grande d'abord. */
  const components = (keep: (i: number) => boolean): number[][] => {
    const seen = new Uint8Array(size);
    const out: number[][] = [];
    for (let start = 0; start < size; start += 1) {
      if (seen[start] || !keep(start)) continue;
      const comp = [start];
      seen[start] = 1;
      for (let k = 0; k < comp.length; k += 1) {
        for (const j of near(comp[k]!)) {
          if (!seen[j] && keep(j)) {
            seen[j] = 1;
            comp.push(j);
          }
        }
      }
      out.push(comp);
    }
    return out.sort((a, b) => b.length - a.length);
  };
  /** Distance (4 voisins, en cases) aux cases sources ; −1 si inatteignable. */
  const distances = (source: (i: number) => boolean, through: (i: number) => boolean = () => true): Int32Array => {
    const d = new Int32Array(size).fill(-1);
    const queue: number[] = [];
    for (let i = 0; i < size; i += 1) {
      if (source(i)) {
        d[i] = 0;
        queue.push(i);
      }
    }
    for (let k = 0; k < queue.length; k += 1) {
      const i = queue[k]!;
      for (const j of near(i)) {
        if (d[j] === -1 && through(j)) {
          d[j] = d[i]! + 1;
          queue.push(j);
        }
      }
    }
    return d;
  };
  return { width, height, size, at, inside, near, components, distances, cells: Array.from({ length: size }, (_, i) => i) };
}

/** Tas binaire (coût, case) pour les zones. */
function createHeap() {
  const costs: number[] = [];
  const items: number[] = [];
  const swap = (a: number, b: number): void => {
    [costs[a], costs[b]] = [costs[b]!, costs[a]!];
    [items[a], items[b]] = [items[b]!, items[a]!];
  };
  return {
    get size(): number {
      return items.length;
    },
    push(cost: number, item: number): void {
      costs.push(cost);
      items.push(item);
      let k = items.length - 1;
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (costs[parent]! < costs[k]! || (costs[parent] === costs[k] && items[parent]! <= items[k]!)) break;
        swap(k, parent);
        k = parent;
      }
    },
    pop(): [number, number] {
      const top: [number, number] = [costs[0]!, items[0]!];
      const lastCost = costs.pop()!;
      const lastItem = items.pop()!;
      if (items.length > 0) {
        costs[0] = lastCost;
        items[0] = lastItem;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1;
          const r = l + 1;
          let m = k;
          const less = (a: number, b: number): boolean => costs[a]! < costs[b]! || (costs[a] === costs[b] && items[a]! < items[b]!);
          if (l < items.length && less(l, m)) m = l;
          if (r < items.length && less(r, m)) m = r;
          if (m === k) break;
          swap(k, m);
          k = m;
        }
      }
      return top;
    },
  };
}

// --- Exports ----------------------------------------------------------------

/** Carte Tiled (.tmj, isométrique) ; `zones` : calque des zones de brouillard. */
export function toTmj(
  width: number, height: number, seed: number, terrain: readonly string[], region: readonly number[],
  regions: ReadonlyArray<{ id: string; nom: string; ere?: number }>, items: readonly Item[], zones?: { zone: readonly number[]; count: number },
): string {
  const image = (name: string) => ({ image: `../assets/forge_assets/png/tiles/${name}.png`, imagewidth: 128, imageheight: 64 });
  const props = (o: Record<string, unknown>) =>
    Object.entries(o).map(([name, value]) => ({ name, type: typeof value === 'boolean' ? 'bool' : typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float') : 'string', value }));
  const tileset = (firstgid: number, name: string, tiles: object[]) => ({
    firstgid, name, tiles, tilecount: tiles.length, columns: 0, tilewidth: 128, tileheight: 64, margin: 0, spacing: 0, tilerendersize: 'grid',
  });
  const regionFirst = TERRAIN_NAMES.length + 1;
  const zoneFirst = regionFirst + regions.length;
  const layer = (id: number, name: string, data: number[], visible: boolean) => ({ id, name, type: 'tilelayer', width, height, x: 0, y: 0, opacity: 1, visible, data });
  const tilesets = [
    tileset(1, 'terrains', TERRAIN_NAMES.map((t, id) => ({ id, ...image(TERRAINS[t]![0]), properties: props({ terrain: t }) }))),
    tileset(regionFirst, 'regions', regions.map((r, id) => ({ id, ...image('grass'), properties: props({ region: r.id, nom: r.nom, ere: r.ere ?? 0 }) }))),
  ];
  const layers: object[] = [
    layer(1, 'terrain', terrain.map((t) => TERRAIN_NAMES.indexOf(t) + 1), true),
    layer(2, 'region', region.map((r) => (r < 0 ? 0 : regionFirst + r)), false),
  ];
  if (zones) {
    tilesets.push(tileset(zoneFirst, 'zones', Array.from({ length: zones.count }, (_, id) => ({ id, ...image('grass') }))));
    layers.push(layer(3, 'zone', zones.zone.map((z) => (z < 0 ? 0 : zoneFirst + z)), false));
  }
  const objectsId = layers.length + 1;
  layers.push({
    id: objectsId, name: 'contenu', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
    // En isométrique, Tiled mesure les deux axes des objets en hauteurs de tuile.
    objects: items.map((o, k) => ({ id: k + 1, name: o.name, type: o.type, point: true, x: o.x * 32 + 16, y: o.y * 32 + 16, width: 0, height: 0, rotation: 0, visible: true, properties: props(o.props) })),
  });
  return `${JSON.stringify({
    type: 'map', version: '1.10', tiledversion: '1.11.0', orientation: 'isometric', renderorder: 'right-down', infinite: false,
    width, height, tilewidth: 64, tileheight: 32, nextlayerid: objectsId + 1, nextobjectid: items.length + 1,
    properties: props({ graine: seed }),
    tilesets,
    layers,
  })}\n`;
}

/** Aperçu (1 pixel = 1 case) : terrains, bords de zones assombris, objets. */
export function previewPixels(width: number, terrain: readonly string[], items: readonly Item[], zone?: readonly number[]): number[] {
  const pixels = terrain.map((t) => TERRAINS[t]![1]);
  if (zone) {
    for (let i = 0; i < pixels.length; i += 1) {
      const z = zone[i]!;
      const x = i % width;
      const border = z >= 0 && ((x + 1 < width && zone[i + 1] !== z) || (i + width < zone.length && zone[i + width] !== z));
      if (border) pixels[i] = ((pixels[i]! >> 1) & 0x7f7f7f);
    }
  }
  const dot = (type: string, color: number): void => {
    for (const o of items) if (o.type === type) pixels[o.y * width + o.x] = color;
  };
  dot('recif', 0x6d6a66);
  dot('gisement', 0xffd23f);
  dot('epave', 0x8b5a2b);
  dot('speciale', 0xff7ad9);
  dot('repere', 0xffffff);
  dot('passage', 0xff0000);
  return pixels;
}

// --- Grande île -------------------------------------------------------------

/** Rectangle relatif (bornes comprises). */
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const rectOf = (cells: ReadonlyArray<Point>): Rect => ({
  x0: Math.min(...cells.map((c) => c[0])),
  y0: Math.min(...cells.map((c) => c[1])),
  x1: Math.max(...cells.map((c) => c[0])),
  y1: Math.max(...cells.map((c) => c[1])),
});

/**
 * Cases d'une parcelle spéciale du jeu, relatives à son point (centre de la
 * parcelle virtuelle de `t` cases), et coin de son repère éventuel.
 */
function specialShape(type: string, donnees: Record<string, unknown>, t: number, repere?: GameSpec['reperes'][number]): { cells: Point[]; repere?: Point } {
  const half = Math.floor(t / 2);
  const cells: Point[] = [[0, 0]];
  const add = (x: number, y: number): void => void cells.push([x - half, y - half]);
  const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
  const side = num(donnees.cote);
  if (side > 0) {
    const fixed = type === 'mine' && typeof donnees.x === 'number';
    const x0 = fixed ? num(donnees.x) : Math.floor((t - side) / 2);
    const y0 = fixed ? num(donnees.y) : Math.floor((t - side) / 2);
    for (let dy = 0; dy < side; dy += 1) for (let dx = 0; dx < side; dx += 1) add(x0 + dx, y0 + dy);
  }
  const hill = donnees.colline as { x: number; y: number; largeur: number; hauteur: number } | undefined;
  if (hill) for (let dy = 0; dy < hill.hauteur; dy += 1) for (let dx = 0; dx < hill.largeur; dx += 1) add(hill.x + dx, hill.y + dy);
  for (const key of ['entree', 'sortie']) {
    const p = donnees[key] as { x: number; y: number } | undefined;
    if (p) add(p.x, p.y);
  }
  for (const g of (donnees.geysers as Array<{ x: number; y: number }> | undefined) ?? []) add(g.x, g.y);
  if (repere === undefined) return { cells };
  const [w, h] = repere.bloc.taille;
  for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) add(repere.case[0] + dx, repere.case[1] + dy);
  return { cells, repere: [repere.case[0] - half, repere.case[1] - half] };
}

export function generateIsland(world: WorldSpec, game: GameSpec): GeneratedIsland {
  const { largeur: width, hauteur: height, graine: seed, part_terre_visee: share } = world.carte;
  const s = width / (world.carte.reference ?? width);
  const scaled = (p: Point): Point => [p[0] * s, p[1] * s];
  const grid = createGrid(width, height);
  const { at, near, components, distances, cells, size } = grid;
  const noise = createNoise(seed);
  const n = (x: number, y: number, scale: number, channel: number): number => noise(x, y, scale * s, channel);
  const random = createRandom(seed);
  const regions = world.regions.map((r) => ({ ...r, centre: scaled(r.centre), rayon: r.rayon * s }));
  const idx = (id: string): number => regions.findIndex((r) => r.id === id);
  const islet = idx('ilot_noir');
  const centre = idx('centre');
  const cote = idx('cote');
  const collines = idx('collines');
  const volcano = idx('volcan');
  const isletAt: Point = regions[islet]!.centre;
  const middle: Point = [width / 2, height / 2];
  const problems: string[] = [];
  const notes: string[] = [];

  // --- Forme : bruit + masque radial ; seuil cherché pour la part visée. ---
  const score = cells.map((i) => {
    const p = at(i);
    const [x, y] = p;
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2 || dist(p, isletAt) < regions[islet]!.rayon + 6 * s) return -9;
    return 1 - dist(p, middle) / (width * 0.44) + (n(x, y, 18, 0) - 0.5) * 0.7;
  });
  const onIslet = (i: number): boolean => dist(at(i), isletAt) + (noise(...at(i), 4, 7) - 0.5) * 4 < regions[islet]!.rayon;
  const landFor = (threshold: number): boolean[] => {
    const main = new Set(components((i) => score[i]! > threshold)[0] ?? []);
    return cells.map((i) => main.has(i) || onIslet(i));
  };
  let lo = -0.5;
  let hi = 0.3;
  for (let k = 0; k < 18; k += 1) {
    const mid = (lo + hi) / 2;
    if (landFor(mid).filter(Boolean).length >= share * size) lo = mid;
    else hi = mid;
  }
  const land = landFor(lo);

  // --- Régions : Voronoi pondéré par le rayon, coordonnées déformées. ---
  const region = cells.map((i) => {
    if (!land[i]) return -1;
    if (onIslet(i)) return islet;
    const [x, y] = at(i);
    const w: Point = [x + (n(x, y, 14, 1) - 0.5) * 16 * s, y + (n(x, y, 14, 2) - 0.5) * 16 * s];
    let best = 0;
    let bestScore = Infinity;
    regions.forEach((r, k) => {
      const v = dist(w, r.centre) / r.rayon;
      if (k !== islet && v < bestScore) {
        best = k;
        bestScore = v;
      }
    });
    return best;
  });

  // --- Rivières (2 cases), prolongées jusqu'à la mer. ---
  const rivers: Point[][] = world.rivieres.map((river) => {
    const points: Point[] = river.points.map(scaled);
    const [a, b] = [points.at(-2)!, points.at(-1)!];
    const d = dist(a, b);
    let [x, y] = b;
    while (grid.inside(Math.round(x), Math.round(y)) && land[Math.round(y) * width + Math.round(x)]) {
      x += (b[0] - a[0]) / d;
      y += (b[1] - a[1]) / d;
    }
    points.push([x, y]);
    return points;
  });
  const wet = new Uint8Array(size);
  for (const points of rivers) {
    for (let k = 1; k < points.length; k += 1) {
      const [a, b] = [points[k - 1]!, points[k]!];
      const steps = Math.ceil(dist(a, b) * 3);
      for (let st = 0; st <= steps; st += 1) {
        const x = a[0] + ((b[0] - a[0]) * st) / steps;
        const y = a[1] + ((b[1] - a[1]) * st) / steps;
        // Petits méandres, nuls aux points donnés.
        const bend = (n(x, y, 6, 3) - 0.5) * 5 * s * Math.sin((Math.PI * st) / steps);
        const px = x - ((b[1] - a[1]) / dist(a, b)) * bend;
        const py = y + ((b[0] - a[0]) / dist(a, b)) * bend;
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]] as const) {
          const cx = Math.round(px) + ox;
          const cy = Math.round(py) + oy;
          if (grid.inside(cx, cy) && land[cy * width + cx] && region[cy * width + cx] !== centre) wet[cy * width + cx] = 1;
        }
      }
    }
  }

  // La première rivière fait frontière entre la Côte et les Collines (pont).
  const bridgeRiver = rivers[0]!;
  for (const i of cells) {
    const p = at(i);
    if ((region[i] !== cote && region[i] !== collines) || p[1] < bridgeRiver[0]![1]) continue;
    let side = 0;
    let closest = Infinity;
    for (let k = 1; k < bridgeRiver.length; k += 1) {
      const [a, b] = [bridgeRiver[k - 1]!, bridgeRiver[k]!];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      const d = dist(p, [a[0] + dx * t, a[1] + dy * t]);
      if (d < closest) {
        closest = d;
        side = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
      }
    }
    region[i] = side < 0 ? cote : collines;
  }

  // --- Une région d'un seul tenant : les morceaux isolés rejoignent leurs voisines. ---
  const mergeOrphans = (): void => {
    for (let pass = 0; pass < 10; pass += 1) {
      const orphans = regions.flatMap((_, k) => components((i) => region[i] === k).slice(1).flat());
      if (orphans.length === 0) break;
      for (const i of orphans) region[i] = -2;
      for (let moved = true; moved && orphans.some((i) => region[i] === -2);) {
        moved = false;
        for (const i of orphans) {
          if (region[i] !== -2) continue;
          const next = near(i).find((j) => region[j]! >= 0);
          if (next !== undefined) {
            region[i] = region[next]!;
            moved = true;
          }
        }
      }
    }
  };
  mergeOrphans();

  // --- Biomes : relief (distance à la mer + bruit), humidité, détail. ---
  const coastDist = distances((i) => !land[i]);
  const terrain: string[] = cells.map((i) => {
    if (!land[i]) return near(i, 3).some((j) => land[j]) ? 'eau' : 'eau_profonde';
    if (wet[i]) return 'eau';
    const [x, y] = at(i);
    const r = regions[region[i]!]!;
    const d = coastDist[i]!;
    const elev = Math.min(1, d / (14 * s)) * 0.55 + n(x, y, 22, 20) * 0.45;
    const moist = n(x, y, 15, 21);
    const detail = n(x, y, 5, 22);
    const shore = d <= 1 + Math.floor(n(x, y, 9, 23) * 3.2);
    const lake = d >= 5 && n(x, y, 8, 30) > 0.72;
    switch (r.id) {
      case 'cote':
        if (lake) return 'eau';
        if (shore) return n(x, y, 11, 24) > 0.72 ? 'roche' : 'sable';
        // Forêts, clairières, bosquets ; buttes rocheuses ; creux humides.
        if (moist > 0.6) return detail > 0.68 ? 'herbe' : moist > 0.69 ? 'foret_dense' : 'foret';
        if (moist > 0.5 && detail > 0.64) return 'foret';
        if (elev > 0.74 && detail > 0.6) return 'roche';
        if (moist < 0.34 && detail > 0.62) return 'tourbiere';
        return 'herbe';
      case 'collines': {
        if (lake) return 'eau';
        const ridge = Math.abs(n(x, y, 12, 25) - 0.5);
        if (elev > 0.5 && ridge < 0.028) return elev > 0.72 && ridge < 0.01 ? 'falaise' : 'roche';
        if (shore) return n(x, y, 11, 24) > 0.5 ? 'roche' : 'sable';
        if (elev > 0.76 && detail > 0.62) return 'roche';
        if (moist > 0.6) return detail > 0.7 ? 'colline' : 'foret';
        if (moist < 0.42 && elev < 0.5) return 'tourbiere';
        if (detail > 0.68 && moist > 0.42) return 'herbe';
        return 'colline';
      }
      case 'marais':
        if (d >= 3 && n(x, y, 8, 30) > 0.64) return 'eau';
        if (moist > 0.58) return 'tourbiere';
        if (moist > 0.48 && detail > 0.6) return 'foret_dense';
        return 'marais';
      case 'falaises':
        if (d <= 2) return n(x, y, 10, 26) > 0.66 ? 'sable' : 'falaise';
        if (elev > 0.6 && detail > 0.5) return 'roche';
        if (moist > 0.66) return 'foret';
        return 'herbe';
      case 'lagune':
        if (d >= 2 && d < 10 * s && n(x, y, 9, 31) > 0.62) return 'eau';
        if (d <= 4 + n(x, y, 9, 23) * 6) return 'sable_blanc';
        return moist > 0.6 ? 'foret' : 'herbe';
      case 'volcan': {
        const dc = dist([x, y], r.centre) / r.rayon;
        if (dc < 0.35 + (detail - 0.5) * 0.2) return 'lave_refroidie';
        if (dc < 0.62) return detail > 0.58 ? 'cendre' : 'lave_refroidie';
        if (moist > 0.58) return 'terre_rouge';
        return detail > 0.62 ? 'roche' : 'cendre';
      }
      case 'centre':
        return detail > 0.68 ? 'roche' : 'dalle_batisseurs';
      case 'ilot_noir':
        return detail > 0.64 ? 'roche' : 'sable_noir';
      default: {
        const { principal, secondaires } = r.terrains;
        for (let k = 0; k < secondaires.length; k += 1) if (n(x, y, 7, 10 + k) > 0.64) return secondaires[k]!;
        return principal;
      }
    }
  });
  const principalOf = (i: number): string => {
    const r = regions[region[i]!];
    return r === undefined ? 'herbe' : r.id === 'falaises' ? 'herbe' : r.terrains.principal;
  };

  // --- Falaise autour du Centre, sauf la porte (côté Volcan). ---
  const cliff = cells.filter((i) => region[i] === centre && near(i, 1, true).some((j) => region[j] !== centre));
  for (const i of cliff) terrain[i] = 'falaise';
  const gates = cliff.filter((i) => near(i).some((j) => region[j] === volcano) && near(i).some((j) => region[j] === centre && terrain[j] !== 'falaise'));
  const gate = gates.sort((a, b) => Math.abs(at(a)[0] - width / 2) - Math.abs(at(b)[0] - width / 2))[0];
  if (gate === undefined) problems.push('aucune case possible pour la porte du Centre');
  else {
    terrain[gate] = 'dalle_batisseurs';
    for (const j of near(gate)) if (region[j] === volcano && terrain[j] === 'eau') terrain[j] = regions[volcano]!.terrains.principal;
  }

  // --- Contenu. ---
  const items: Item[] = [];
  const reserved = new Uint8Array(size);
  const anchors: Point[] = [];
  /** Sites qui portent du contenu du jeu : une zone chacun, emprise comprise. */
  const sites: Array<{ cells: number[]; region: number }> = [];
  const walkable = (i: number): boolean => land[i]! && terrain[i] !== 'eau' && terrain[i] !== 'falaise';
  const put = (name: string, type: string, i: number, props: Props): void => {
    const [x, y] = at(i);
    items.push({ name, type, x, y, props });
    anchors.push([x, y]);
  };
  const gap = (i: number): number => {
    let best = 99;
    const p = at(i);
    for (const a of anchors) best = Math.min(best, dist(a, p));
    return best;
  };
  const best = <T>(list: readonly T[], rate: (c: T) => number): T | undefined => {
    let found: T | undefined;
    let top = -Infinity;
    for (const c of list) {
      const value = rate(c);
      if (value > top) {
        top = value;
        found = c;
      }
    }
    return found;
  };
  const ownCells = regions.map((_, k) => cells.filter((i) => region[i] === k));
  /** Cases de l'emprise posée en `i`, ou null si elle sort de la carte. */
  const rectCells = (i: number, r: Rect): number[] | null => {
    const [x, y] = at(i);
    if (!grid.inside(x + r.x0, y + r.y0) || !grid.inside(x + r.x1, y + r.y1)) return null;
    const out: number[] = [];
    for (let dy = r.y0; dy <= r.y1; dy += 1) for (let dx = r.x0; dx <= r.x1; dx += 1) out.push((y + dy) * width + x + dx);
    return out;
  };
  /** Emplacements libres de la région pour l'emprise. */
  const spots = (k: number, r: Rect, ok: (c: number[]) => boolean = () => true): Array<{ i: number; c: number[] }> => {
    const out: Array<{ i: number; c: number[] }> = [];
    for (const i of ownCells[k]!) {
      const c = rectCells(i, r);
      if (c !== null && c.every((j) => region[j] === k && walkable(j) && !reserved[j]) && ok(c)) out.push({ i, c });
    }
    return out;
  };
  const claim = (list: readonly number[], margin = 1): void => {
    for (const i of list) for (const j of [i, ...near(i, margin, true)]) reserved[j] = 1;
  };
  const nearWater = distances((i) => wet[i] === 1 || (land[i]! && terrain[i] === 'eau'));
  const nearRiver = distances((i) => wet[i] === 1);
  const repereDef = (id?: string) => (id === undefined ? undefined : game.reperes.find((r) => r.id === id));
  const eraOf = (r: RegionSpec): string | undefined => game.eres[(r.ere ?? 0) - 1];
  let cabane: Point | undefined;

  // Le pont : deux cases d'eau, une rive des Collines à l'ouest et de la Côte à l'est.
  const bridgePass = world.passages.find((p) => p.id === 'pont');
  if (bridgePass !== undefined) {
    const isRegionLand = (x: number, y: number, k: number): boolean => grid.inside(x, y) && region[y * width + x] === k && land[y * width + x]!;
    const options = cells.filter((i) => {
      const [x, y] = at(i);
      if (!wet[i] || y + 1 >= height) return false;
      for (const yy of [y, y + 1]) {
        if (!isRegionLand(x - 1, yy, collines) || !isRegionLand(x + 2, yy, cote)) return false;
        if (region[yy * width + x]! < 0 || region[yy * width + x + 1]! < 0) return false;
      }
      return nearRiver[i]! === 0;
    });
    const i = best(options, (c) => -Math.abs(at(c)[1] - 92 * s) - Math.abs(at(c)[0] - 54 * s) * 0.3);
    if (i === undefined) problems.push('pas de place pour le pont');
    else {
      const [bx, by] = at(i);
      for (const yy of [by, by + 1]) {
        for (let dx = -3; dx <= 4; dx += 1) {
          const j = yy * width + bx + dx;
          if (!grid.inside(bx + dx, yy)) continue;
          if (dx === 0 || dx === 1) {
            wet[j] = 1;
            terrain[j] = 'eau';
            region[j] = cote;
          } else if (wet[j] && region[j] === (dx < 0 ? collines : cote)) {
            wet[j] = 0;
            terrain[j] = principalOf(j);
          }
        }
      }
      const block = rectCells(i, { x0: 0, y0: 0, x1: 1, y1: 1 })!;
      claim(block);
      sites.push({ cells: block, region: cote });
      put(bridgePass.obstacle, 'passage', i, { id: bridgePass.id, de: bridgePass.de, vers: bridgePass.vers, ...(bridgePass.repere ? { repere: bridgePass.repere } : {}) });
    }
  }

  const spread = (c: number, cap: number, k: number): number => Math.min(gap(c), cap) * 4 - dist(at(c), regions[k]!.centre) * 0.3 + random();
  const placeSpecial = (k: number, type: string, label: string, repereId?: string): void => {
    const def = game.speciales.find((sp) => sp.type === type);
    if (def === undefined) {
      problems.push(`parcelle spéciale « ${type} » absente de data/ile.json`);
      return;
    }
    const rep = repereDef(repereId);
    const shape = specialShape(type, def.donnees, game.tailleParcelle, rep);
    const rect = rectOf(shape.cells);
    const found = best(spots(k, rect), (o) => spread(o.i, 16, k));
    if (found === undefined) {
      problems.push(`pas de place pour ${label} (${regions[k]!.id})`);
      return;
    }
    claim(found.c);
    sites.push({ cells: found.c, region: k });
    put(label, 'speciale', found.i, { region: regions[k]!.id, speciale: type });
    if (rep !== undefined && shape.repere !== undefined) {
      const [x, y] = at(found.i);
      put(rep.nom, 'repere', (y + shape.repere[1]) * width + x + shape.repere[0], { region: regions[k]!.id, repere: rep.id });
    }
  };

  regions.forEach((r, k) => {
    // Sites spéciaux d'abord : leur emprise est grande.
    for (const spot of r.reperes) if (spot.speciale && spot.speciale !== 'depart' && spot.speciale !== 'ilot') placeSpecial(k, spot.speciale, spot.nom, spot.id);
    for (const res of r.ressources) {
      for (let m = 0; res.speciale && m < (res.gisements ?? 0); m += 1) placeSpecial(k, res.speciale, res.nom, m === 0 ? res.repere : undefined);
    }
    // Repères : les côtiers d'abord, le départ en tête.
    const ordered = [...r.reperes.filter((sp) => sp.speciale === 'depart'), ...r.reperes.filter((sp) => sp.cotier && sp.speciale !== 'depart'), ...r.reperes.filter((sp) => !sp.cotier && !sp.speciale)];
    for (const spot of ordered) {
      if (spot.id !== undefined && spot.id === bridgePass?.repere) continue;
      const rep = repereDef(spot.id);
      const [w, h] = rep?.bloc.taille ?? [2, 2];
      const second = items.some((o) => o.name === spot.nom);
      const ok = (c: number[]): boolean =>
        (!spot.cotier || c.some((j) => coastDist[j]! <= 3)) && (!spot.riviere || c.some((j) => nearRiver[j]! >= 0 && nearRiver[j]! <= 2));
      const found = best(spots(k, { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }, ok), (o) => spread(o.i, spot.cotier ? 14 : 10, k));
      if (found === undefined) {
        problems.push(`pas de place pour ${spot.nom} (${r.id})`);
        continue;
      }
      claim(found.c);
      if (spot.id !== undefined || spot.speciale !== undefined) sites.push({ cells: found.c, region: k });
      if (spot.speciale === 'depart') {
        cabane = at(found.i);
        // Clairière autour du point d'arrivée : on y voit ses premières machines.
        for (const j of ownCells[k]!) if (dist(at(j), cabane) < 6.5 && (terrain[j] === 'foret' || terrain[j] === 'foret_dense')) terrain[j] = 'herbe';
      }
      put(spot.nom, 'repere', found.i, {
        region: r.id, ...(spot.id ? { repere: spot.id } : {}), ...(spot.pnj ? { pnj: spot.pnj } : {}), ...(second ? { position: 2 } : {}),
      });
    }
    // Épaves : sur une plage (ou au bord de l'eau) ; l'ère de la région choisit le modèle.
    const models = game.epaves.filter((w) => w.ere === eraOf(r));
    for (let m = 0; m < r.epaves; m += 1) {
      const model = models[m % Math.max(1, models.length)];
      const [w, h] = model?.taille ?? [3, 2];
      const beach = (c: number[]): boolean => c.every((j) => coastDist[j]! <= 2) || (k === collines && c.some((j) => nearWater[j]! >= 1 && nearWater[j]! <= 2));
      const rect = { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
      // Côte sans plage (falaises) : au plus près de la mer.
      const list = spots(k, rect, beach);
      const found = best(list.length ? list : spots(k, rect, (c) => c.every((j) => coastDist[j]! <= 5)), (o) => Math.min(gap(o.i), 16) + random() * 6);
      if (found === undefined) {
        problems.push(`pas de plage pour une épave (${r.id})`);
        continue;
      }
      for (const j of found.c) terrain[j] = k === collines ? terrain[j]! : 'sable';
      claim(found.c);
      if (model !== undefined) sites.push({ cells: found.c, region: k });
      put('Épave', 'epave', found.i, { region: r.id, ...(model ? { epave: model.id } : {}) });
    }
    // Gisements simples ; ceux de base près du départ.
    const near0 = new Set<string>();
    for (const res of r.ressources) {
      if (res.speciale) continue;
      if (!res.gisements) {
        const spot = spots(k, { x0: 0, y0: 0, x1: 0, y1: 0 })[0];
        if (spot) put(res.nom, 'bonus', spot.i, { region: r.id, note: res.note ?? '' });
        continue;
      }
      const grounds = GROUNDS[res.nom] ?? ['roche', 'colline'];
      for (let m = 0; m < res.gisements; m += 1) {
        const home = k === cote && cabane !== undefined && START_RESOURCES.includes(res.nom) && !near0.has(res.nom);
        // Petite région (îlot) : une seule case faute de mieux.
        const wide = spots(k, { x0: -DEPOSIT_RADIUS, y0: -DEPOSIT_RADIUS, x1: DEPOSIT_RADIUS, y1: DEPOSIT_RADIUS });
        const found = best(wide.length ? wide : spots(k, { x0: 0, y0: 0, x1: 0, y1: 0 }), (o) =>
          home ? -Math.abs(dist(at(o.i), cabane!) - 9) * 3 + random() : Math.min(gap(o.i), 10) * 2 + (grounds.includes(terrain[o.i]!) ? 5 : 0) + random() * 3);
        if (found === undefined) {
          problems.push(`pas de place pour ${res.nom} (${r.id})`);
          continue;
        }
        if (home) near0.add(res.nom);
        claim(found.c, 0);
        const paint = PAINT[res.nom];
        if (paint) for (const j of found.c) terrain[j] = paint;
        put(res.nom, 'gisement', found.i, { region: r.id, ...(res.nouveau ? { nouveau: true } : {}) });
      }
    }
  });

  // L'îlot au trésor : au large de la Côte, sur l'eau.
  const seaDist = distances((i) => land[i]!);
  const landRegion = new Int32Array(size).fill(-1);
  {
    const queue: number[] = [];
    for (const i of cells) if (land[i]) {
      landRegion[i] = region[i]!;
      queue.push(i);
    }
    for (let q = 0; q < queue.length; q += 1) {
      for (const j of near(queue[q]!)) {
        if (landRegion[j] === -1) {
          landRegion[j] = landRegion[queue[q]!]!;
          queue.push(j);
        }
      }
    }
  }
  const isletZones: number[][] = [];
  for (const r of regions) {
    for (const spot of r.reperes) {
      if (spot.speciale !== 'ilot') continue;
      const k = idx(r.id);
      const options = cells.filter((i) => seaDist[i]! >= 5 && seaDist[i]! <= 8 && landRegion[i] === k && near(i, 2, true).every((j) => !land[j] && seaDist[j]! >= 3));
      const i = best(options, (c) => -Math.abs(seaDist[c]! - 6) * 3 + Math.min(gap(c), 20) + random());
      if (i === undefined) {
        problems.push(`pas de place pour ${spot.nom} (au large)`);
        continue;
      }
      isletZones.push([i, ...near(i, 2, true)]);
      put(spot.nom, 'speciale', i, { region: r.id, speciale: 'ilot' });
    }
  }

  const crater = best(cells.filter((i) => region[i] === volcano && walkable(i) && !reserved[i] && gap(i) >= 2), (i) => -dist(at(i), regions[volcano]!.centre));
  if (crater !== undefined) put('Panache du volcan', 'silhouette', crater, { region: 'volcan' });

  // --- Passages : sur la frontière commune, sinon à la sortie vers la destination. ---
  const apart: string[] = [];
  const touches = (i: number, other: number): boolean => near(i).some((j) => region[j] === other);
  for (const pass of world.passages) {
    if (pass === bridgePass) continue;
    const from = idx(pass.de);
    const to = idx(pass.vers);
    const goal: Point = regions[to]!.centre;
    const start: Point = regions[from]!.centre;
    const props: Props = { id: pass.id, de: pass.de, vers: pass.vers };
    const border = cells.filter((i) => region[i] === from && touches(i, to) && !reserved[i]);
    let i: number | undefined;
    if (pass.id === 'porte') i = gate;
    else if (border.length) i = best(border.filter(walkable), (c) => -dist(at(c), start) - dist(at(c), goal));
    else {
      apart.push(`${pass.id} (${pass.de} → ${pass.vers})`);
      const bySea = pass.id === 'barque' || pass.id === 'recifs';
      const exit = (region0: number, towards: Point): number | undefined =>
        best(cells.filter((c) => region[c] === region0 && walkable(c) && !reserved[c] && gap(c) >= 1 && near(c).some((j) => (bySea ? !land[j] : region[j] !== region0))), (c) => Math.min(gap(c), 4) * 5 - dist(at(c), towards));
      i = exit(from, goal);
      const landing = exit(to, start);
      if (landing !== undefined) [props.arrivee_x, props.arrivee_y] = at(landing);
    }
    if (i === undefined) problems.push(`passage ${pass.id} non placé`);
    else put(pass.obstacle, 'passage', i, props);
  }

  // Récifs en couronne autour de l'îlot noir.
  for (const i of cells) {
    const d = dist(at(i), isletAt);
    if (!land[i] && d > regions[islet]!.rayon + 2 && d < regions[islet]!.rayon + 6 * s && random() < 0.12) put('Récifs', 'recif', i, {});
  }

  // --- Zones de brouillard : germes (sites, puis semis régulier), croissance
  // par coût (changer de biome coûte cher), petites zones fusionnées. ---
  const { ecart, min, penalite } = world.carte.zones;
  const zone = new Int32Array(size).fill(-1);
  const cost = new Float64Array(size).fill(Infinity);
  const forced = new Uint8Array(size);
  const zoneBiome: number[] = [];
  const zoneRegion: number[] = [];
  const content: boolean[] = [];
  const heap = createHeap();
  const seeds: Point[] = [];
  const addZone = (list: readonly number[], isContent: boolean): void => {
    const id = zoneRegion.length;
    zoneRegion.push(region[list[0]!]!);
    zoneBiome.push(BIOME[terrain[list[0]!]!] ?? 0);
    content.push(isContent);
    for (const c of list) {
      zone[c] = id;
      cost[c] = 0;
      forced[c] = 1;
      heap.push(0, c);
    }
    seeds.push(at(list[0]!));
  };
  for (const site of sites) addZone(site.cells, true);
  const order = cells.filter((i) => land[i] && region[i]! >= 0);
  for (let k = order.length - 1; k > 0; k -= 1) {
    const j = Math.floor(random() * (k + 1));
    [order[k], order[j]] = [order[j]!, order[k]!];
  }
  for (const i of order) {
    if (zone[i]! >= 0 || terrain[i] === 'eau' || terrain[i] === 'falaise') continue;
    const p = at(i);
    if (seeds.some((q) => dist(p, q) < ecart)) continue;
    addZone([i], false);
  }
  regions.forEach((_, k) => {
    if (!zoneRegion.includes(k) && ownCells[k]!.length > 0) addZone([ownCells[k]![0]!], false);
  });
  while (heap.size > 0) {
    const [c0, i] = heap.pop();
    if (c0 > cost[i]!) continue;
    const z = zone[i]!;
    for (const j of near(i)) {
      if (forced[j] || region[j] !== region[i]) continue;
      const step = 1 + ((BIOME[terrain[j]!] ?? 0) !== zoneBiome[z] ? penalite : 0);
      if (c0 + step < cost[j]!) {
        cost[j] = c0 + step;
        zone[j] = z;
        heap.push(c0 + step, j);
      }
    }
  }
  // Fusion : une petite zone sans contenu rejoint la voisine avec qui elle partage le plus de bord.
  const sizes = new Array<number>(zoneRegion.length).fill(0);
  for (const i of cells) if (zone[i]! >= 0) sizes[zone[i]!]! += 1;
  for (;;) {
    let victim = -1;
    for (let z = 0; z < sizes.length; z += 1) {
      if (!content[z] && sizes[z]! > 0 && sizes[z]! < min && (victim < 0 || sizes[z]! < sizes[victim]!)) victim = z;
    }
    if (victim < 0) break;
    const shared = new Map<number, number>();
    for (const i of cells) {
      if (zone[i] !== victim) continue;
      for (const j of near(i)) {
        const o = zone[j]!;
        if (o >= 0 && o !== victim && zoneRegion[o] === zoneRegion[victim]) shared.set(o, (shared.get(o) ?? 0) + 1);
      }
    }
    const into = best([...shared.keys()].sort((a, b) => a - b), (o) => shared.get(o)!);
    if (into === undefined) {
      content[victim] = true;
      continue;
    }
    for (const i of cells) if (zone[i] === victim) zone[i] = into;
    sizes[into]! += sizes[victim]!;
    sizes[victim] = 0;
  }
  for (const list of isletZones) {
    const id = zoneRegion.length;
    zoneRegion.push(-1);
    zoneBiome.push(0);
    content.push(true);
    sizes.push(list.length);
    for (const c of list) zone[c] = id;
  }
  // Numérotation compacte, dans l'ordre de lecture.
  const renumber = new Map<number, number>();
  for (const i of cells) if (zone[i]! >= 0 && !renumber.has(zone[i]!)) renumber.set(zone[i]!, renumber.size);
  const zones = Array.from(zone, (z) => (z < 0 ? -1 : renumber.get(z)!));
  const zoneCount = renumber.size;

  // --- Contrôles. ---
  const objectZones = new Map<number, string[]>();
  if (new Set(items.map((o) => o.y * width + o.x)).size !== items.length) problems.push('deux objets sur la même case');
  regions.forEach((r, k) => {
    const parts = components((i) => region[i] === k).length;
    if (parts !== 1) problems.push(`région ${r.id} en ${parts} morceaux`);
  });
  for (let z = 0; z < zoneCount; z += 1) {
    const parts = components((i) => zones[i] === z).length;
    if (parts !== 1) problems.push(`zone ${z} en ${parts} morceaux`);
  }
  for (const o of items) {
    const i = o.y * width + o.x;
    if (o.type === 'repere' && !walkable(i)) problems.push(`${o.name} dans l'eau ou sur la falaise`);
    if (o.type === 'passage' && !near(i).some((j) => region[j] !== region[i])) problems.push(`passage ${o.name} hors frontière`);
    if (o.props.repere !== undefined || o.props.speciale !== undefined || o.props.epave !== undefined) {
      const z = zones[i]!;
      if (z < 0) problems.push(`${o.name} hors zone`);
      const kind = o.props.speciale !== undefined ? 'speciale' : o.props.epave !== undefined ? 'epave' : 'repere';
      const list = objectZones.get(z) ?? [];
      if (list.includes(kind)) problems.push(`deux « ${kind} » dans la zone ${z}`);
      objectZones.set(z, [...list, kind]);
    }
  }

  const part = land.filter(Boolean).length / size;
  notes.push(`Grande île : ${width} × ${height}, ${(part * 100).toFixed(1)} % de terre, ${items.length} objets, ${zoneCount} zones.`);
  for (const k of [cote, collines]) {
    const own = [...new Set(ownCells[k]!.map((i) => zones[i]!))];
    const counts = own.map((z) => zones.filter((v) => v === z).length).sort((a, b) => a - b);
    notes.push(`${regions[k]!.nom} : ${own.length} zones de ${counts[0]} à ${counts.at(-1)} cases.`);
  }
  if (apart.length) notes.push(`Régions sans frontière commune (arrivée en propriété) : ${apart.join(', ')}`);
  return { width, height, seed, terrain, region, zone: zones, zoneCount, items, problems, notes };
}
