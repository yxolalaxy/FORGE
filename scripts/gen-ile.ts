/**
 * Script hors jeu (`npm run gen:ile`) : génère la grande île et l'îlot du
 * tutoriel au format Tiled (.tmj, isométrique) et leurs aperçus PNG
 * (1 pixel = 1 case). Déterministe : la graine est dans les données.
 * N'importe rien du jeu.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readData = (name: string): any => {
  const inDocs = join(ROOT, 'docs/monde', name);
  return JSON.parse(readFileSync(existsSync(inDocs) ? inDocs : join(ROOT, name), 'utf8'));
};
const write = (path: string, content: string | Buffer): void => {
  const full = join(ROOT, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
};

/** Terrain : image de tuile du pack et couleur dans l'aperçu. */
const TERRAINS: Record<string, readonly [string, number]> = {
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
const TERRAIN_NAMES = Object.keys(TERRAINS);
const REEF_COLOR = 0x6d6a66;

/** Terrain recherché sous un gisement. */
const GROUNDS: Record<string, readonly string[]> = {
  Bois: ['foret', 'foret_dense'],
  Pierre: ['roche', 'colline'],
  Argile: ['sable'],
  Sable: ['sable', 'sable_blanc'],
  Tourbe: ['tourbiere'],
  Houille: ['tourbiere', 'marais'],
  Bauxite: ['terre_rouge'],
  'Sable de quartz': ['sable_blanc'],
  Ilménite: ['sable_noir'],
};

type Point = readonly [number, number];
interface Item {
  name: string;
  type: string;
  x: number;
  y: number;
  props: Record<string, string | number | boolean>;
}

// --- Aléatoire et bruit -----------------------------------------------------

function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bruit de valeurs sur 3 octaves, dans [0, 1]. */
function createNoise(seed: number): (x: number, y: number, scale: number, channel?: number) => number {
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

const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

// --- Grille -----------------------------------------------------------------

function createGrid(width: number, height: number) {
  const size = width * height;
  const at = (i: number): Point => [i % width, Math.floor(i / width)];
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height;
  const near = (i: number, radius = 1, diagonals = false): number[] => {
    const [x, y] = at(i);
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
  return { width, height, size, at, inside, near, components, cells: Array.from({ length: size }, (_, i) => i) };
}

// --- Exports ----------------------------------------------------------------

function toTmj(width: number, height: number, seed: number, terrain: string[], region: number[], regions: any[], items: Item[]): string {
  const image = (name: string) => ({ image: `../assets/forge_assets/png/tiles/${name}.png`, imagewidth: 128, imageheight: 64 });
  const props = (o: Record<string, unknown>) =>
    Object.entries(o).map(([name, value]) => ({ name, type: typeof value === 'boolean' ? 'bool' : typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float') : 'string', value }));
  const tileset = (firstgid: number, name: string, tiles: object[]) => ({
    firstgid, name, tiles, tilecount: tiles.length, columns: 0, tilewidth: 128, tileheight: 64, margin: 0, spacing: 0, tilerendersize: 'grid',
  });
  const regionFirst = TERRAIN_NAMES.length + 1;
  const layer = (id: number, name: string, data: number[], visible: boolean) => ({ id, name, type: 'tilelayer', width, height, x: 0, y: 0, opacity: 1, visible, data });
  return `${JSON.stringify({
    type: 'map', version: '1.10', tiledversion: '1.11.0', orientation: 'isometric', renderorder: 'right-down', infinite: false,
    width, height, tilewidth: 64, tileheight: 32, nextlayerid: 4, nextobjectid: items.length + 1,
    properties: props({ graine: seed }),
    tilesets: [
      tileset(1, 'terrains', TERRAIN_NAMES.map((t, id) => ({ id, ...image(TERRAINS[t]![0]), properties: props({ terrain: t }) }))),
      tileset(regionFirst, 'regions', regions.map((r, id) => ({ id, ...image('grass'), properties: props({ region: r.id, nom: r.nom, ere: r.ere ?? 0 }) }))),
    ],
    layers: [
      layer(1, 'terrain', terrain.map((t) => TERRAIN_NAMES.indexOf(t) + 1), true),
      layer(2, 'region', region.map((r) => (r < 0 ? 0 : regionFirst + r)), false),
      {
        id: 3, name: 'contenu', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
        // En isométrique, Tiled mesure les deux axes des objets en hauteurs de tuile.
        objects: items.map((o, k) => ({ id: k + 1, name: o.name, type: o.type, point: true, x: o.x * 32 + 16, y: o.y * 32 + 16, width: 0, height: 0, rotation: 0, visible: true, properties: props(o.props) })),
      },
    ],
  })}\n`;
}

function toPng(width: number, height: number, pixels: number[]): Buffer {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) raw.writeUIntBE(pixels[y * width + x]!, y * (width * 3 + 1) + 1 + x * 3, 3);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function preview(width: number, terrain: string[], items: Item[]): Buffer {
  const pixels = terrain.map((t) => TERRAINS[t]![1]);
  const dot = (type: string, color: number): void => {
    for (const o of items) if (o.type === type) pixels[o.y * width + o.x] = color;
  };
  dot('recif', REEF_COLOR);
  dot('repere', 0xffffff);
  dot('passage', 0xff0000);
  return toPng(width, terrain.length / width, pixels);
}

// --- Grande île -------------------------------------------------------------

function generateIsland(): string[] {
  const world = readData('regions.json');
  const { largeur: width, hauteur: height, graine: seed, part_terre_visee: share } = world.carte;
  const grid = createGrid(width, height);
  const { at, near, components, cells } = grid;
  const noise = createNoise(seed);
  const random = createRandom(seed);
  const regions: any[] = world.regions;
  const idx = (id: string): number => regions.findIndex((r) => r.id === id);
  const islet = idx('ilot_noir');
  const centre = idx('centre');
  const cote = idx('cote');
  const collines = idx('collines');
  const isletAt: Point = regions[islet].centre;
  const middle: Point = [width / 2, height / 2];
  const problems: string[] = [];

  // --- Forme : bruit + masque radial ; seuil abaissé jusqu'à la part visée. ---
  const score = cells.map((i) => {
    const p = at(i);
    const [x, y] = p;
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2 || dist(p, isletAt) < regions[islet].rayon + 6) return -9;
    return 1 - dist(p, middle) / (width * 0.44) + (noise(x, y, 18) - 0.5) * 0.7;
  });
  const onIslet = (i: number): boolean => dist(at(i), isletAt) + (noise(...at(i), 4, 7) - 0.5) * 4 < regions[islet].rayon;
  let land: boolean[] = [];
  for (let threshold = 0.2; threshold > -0.5; threshold -= 0.005) {
    const main = new Set(components((i) => score[i]! > threshold)[0] ?? []);
    land = cells.map((i) => main.has(i) || onIslet(i));
    if (land.filter(Boolean).length >= share * grid.size) break;
  }

  // --- Régions : Voronoi pondéré par le rayon, coordonnées déformées. ---
  const region = cells.map((i) => {
    if (!land[i]) return -1;
    if (onIslet(i)) return islet;
    const [x, y] = at(i);
    const w: Point = [x + (noise(x, y, 14, 1) - 0.5) * 16, y + (noise(x, y, 14, 2) - 0.5) * 16];
    let best = 0;
    let bestScore = Infinity;
    regions.forEach((r, k) => {
      const s = dist(w, r.centre) / r.rayon;
      if (k !== islet && s < bestScore) {
        best = k;
        bestScore = s;
      }
    });
    return best;
  });

  // --- Rivières (2 cases), prolongées jusqu'à la mer. ---
  const rivers: Point[][] = world.rivieres.map((river: any) => {
    const points: Point[] = [...river.points];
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
  const wet = new Set<number>();
  for (const points of rivers) {
    for (let k = 1; k < points.length; k += 1) {
      const [a, b] = [points[k - 1]!, points[k]!];
      const steps = Math.ceil(dist(a, b) * 3);
      for (let s = 0; s <= steps; s += 1) {
        const x = a[0] + ((b[0] - a[0]) * s) / steps;
        const y = a[1] + ((b[1] - a[1]) * s) / steps;
        // Petits méandres, nuls aux points donnés.
        const bend = (noise(x, y, 6, 3) - 0.5) * 5 * Math.sin((Math.PI * s) / steps);
        const px = x - ((b[1] - a[1]) / dist(a, b)) * bend;
        const py = y + ((b[0] - a[0]) / dist(a, b)) * bend;
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]] as const) {
          const cx = Math.round(px) + ox;
          const cy = Math.round(py) + oy;
          if (grid.inside(cx, cy) && land[cy * width + cx] && region[cy * width + cx] !== centre) wet.add(cy * width + cx);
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
  for (let pass = 0; pass < 10; pass += 1) {
    const orphans = regions.flatMap((_, k) => components((i) => region[i] === k).slice(1).flat());
    if (orphans.length === 0) break;
    for (const i of orphans) region[i] = -2;
    while (orphans.some((i) => region[i] === -2)) {
      let moved = false;
      for (const i of orphans) {
        if (region[i] !== -2) continue;
        const next = near(i).find((j) => region[j]! >= 0);
        if (next !== undefined) {
          region[i] = region[next]!;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  // --- Terrains. ---
  const coast = (i: number, radius = 2): boolean => near(i, radius).some((j) => !land[j]);
  const terrain = cells.map((i) => {
    if (!land[i]) return near(i, 3).some((j) => land[j]) ? 'eau' : 'eau_profonde';
    const { principal, secondaires } = regions[region[i]!].terrains;
    if (wet.has(i)) return 'eau';
    if (secondaires.includes('sable') && coast(i)) return 'sable';
    const [x, y] = at(i);
    const patches: string[] = secondaires.filter((t: string) => t !== 'sable');
    for (let k = 0; k < patches.length; k += 1) if (noise(x, y, 7, 10 + k) > 0.64) return patches[k]!;
    return principal;
  });

  // --- Falaise autour du Centre, sauf la porte (côté Volcan). ---
  const cliff = cells.filter((i) => region[i] === centre && near(i, 1, true).some((j) => region[j] !== centre));
  for (const i of cliff) terrain[i] = 'falaise';
  const volcano = idx('volcan');
  const gates = cliff.filter((i) => near(i).some((j) => region[j] === volcano) && near(i).some((j) => region[j] === centre && terrain[j] !== 'falaise'));
  const gate = gates.sort((a, b) => Math.abs(at(a)[0] - width / 2) - Math.abs(at(b)[0] - width / 2))[0];
  if (gate === undefined) problems.push('aucune case possible pour la porte du Centre');
  else {
    terrain[gate] = 'dalle_batisseurs';
    for (const j of near(gate)) if (region[j] === volcano && terrain[j] === 'eau') terrain[j] = regions[volcano].terrains.principal;
  }

  // --- Contenu. ---
  const items: Item[] = [];
  const taken: Point[] = [];
  const walkable = (i: number): boolean => land[i]! && terrain[i] !== 'eau' && terrain[i] !== 'falaise';
  const put = (name: string, type: string, i: number, props: Item['props']): void => {
    const [x, y] = at(i);
    items.push({ name, type, x, y, props });
    taken.push([x, y]);
  };
  const gap = (i: number): number => Math.min(99, ...taken.map((p) => dist(p, at(i))));
  /** Case la mieux notée parmi les candidates. */
  const best = (list: number[], rate: (i: number) => number): number | undefined => {
    let found: number | undefined;
    let top = -Infinity;
    for (const i of list) {
      const value = rate(i);
      if (value > top) {
        top = value;
        found = i;
      }
    }
    return found;
  };

  const COASTAL = ['Cabane du naufragé', 'Port', 'Épave du cargo', 'Phare'];
  regions.forEach((r, k) => {
    const own = cells.filter((i) => region[i] === k);
    const open = own.filter((i) => walkable(i) && near(i, 1, true).every((j) => region[j] === k && walkable(j)));
    for (const spot of r.reperes) {
      const coastal = COASTAL.includes(spot.nom);
      const list = coastal ? open.filter((i) => coast(i, 3)) : open;
      // La tour est au milieu du plateau, le pas de tir à côté.
      const i = best(list.length ? list : open, (c) => Math.min(gap(c), coastal ? 14 : 8) * 4 - dist(at(c), r.centre) + random());
      if (i === undefined) {
        problems.push(`pas de place pour ${spot.nom}`);
        continue;
      }
      const second = items.some((o) => o.name === spot.nom);
      put(spot.nom, 'repere', i, { region: r.id, ...(spot.pnj ? { pnj: spot.pnj } : {}), ...(second ? { position: 2 } : {}) });
    }
    for (let n = 0; n < r.epaves; n += 1) {
      const beach = own.filter((i) => walkable(i) && coast(i) && gap(i) >= 3);
      const i = best(beach, (c) => Math.min(gap(c), 16) + random() * 6);
      if (i === undefined) problems.push(`pas de plage pour une épave (${r.id})`);
      else put('Épave', 'epave', i, { region: r.id });
    }
    for (const res of r.ressources) {
      if (!res.gisements) {
        put(res.nom, 'bonus', own.find((c) => walkable(c) && gap(c) >= 2)!, { region: r.id, note: res.note ?? '' });
        continue;
      }
      const grounds = GROUNDS[res.nom] ?? ['roche', 'colline'];
      for (let n = 0; n < res.gisements; n += 1) {
        const free = own.filter((i) => walkable(i) && gap(i) >= 3);
        const liked = free.filter((i) => grounds.includes(terrain[i]!));
        const list = liked.length ? liked : free;
        const i = list[Math.floor(random() * list.length)];
        if (i === undefined) problems.push(`pas de place pour ${res.nom} (${r.id})`);
        else put(res.nom, 'gisement', i, { region: r.id, ...(res.nouveau ? { nouveau: true } : {}) });
      }
    }
  });
  const crater = best(cells.filter((i) => region[i] === volcano && walkable(i) && gap(i) >= 2), (i) => -dist(at(i), regions[volcano].centre));
  if (crater !== undefined) put('Panache du volcan', 'silhouette', crater, { region: 'volcan' });

  // --- Passages : sur la frontière commune, sinon à la sortie vers la destination. ---
  const apart: string[] = [];
  const touches = (i: number, other: number): boolean => near(i).some((j) => region[j] === other);
  for (const pass of world.passages) {
    const from = idx(pass.de);
    const to = idx(pass.vers);
    const goal: Point = regions[to].centre;
    const start: Point = regions[from].centre;
    const props: Item['props'] = { id: pass.id, de: pass.de, vers: pass.vers };
    const border = cells.filter((i) => region[i] === from && touches(i, to));
    let i: number | undefined;
    if (pass.id === 'porte') i = gate;
    else if (pass.id === 'pont') i = best(border.filter((c) => wet.has(c)), (c) => -Math.abs(at(c)[1] - 92));
    else if (border.length) i = best(border.filter(walkable), (c) => -dist(at(c), start) - dist(at(c), goal));
    else {
      apart.push(`${pass.id} (${pass.de} → ${pass.vers})`);
      const bySea = pass.id === 'barque' || pass.id === 'recifs';
      const exit = (region0: number, towards: Point): number | undefined =>
        best(cells.filter((c) => region[c] === region0 && walkable(c) && gap(c) >= 1 && near(c).some((j) => (bySea ? !land[j] : region[j] !== region0))), (c) => Math.min(gap(c), 4) * 5 - dist(at(c), towards));
      i = exit(from, goal);
      const landing = exit(to, start);
      if (landing !== undefined) [props.arrivee_x, props.arrivee_y] = at(landing);
    }
    if (i === undefined) problems.push(`passage ${pass.id} non placé`);
    else put(pass.obstacle, 'passage', i, props);
  }

  // Récifs en couronne autour de l'îlot.
  for (const i of cells) {
    const d = dist(at(i), isletAt);
    if (!land[i] && d > regions[islet].rayon + 2 && d < regions[islet].rayon + 6 && random() < 0.12) put('Récifs', 'recif', i, {});
  }

  // --- Contrôles. ---
  if (new Set(items.map((o) => o.y * width + o.x)).size !== items.length) problems.push('deux objets sur la même case');
  regions.forEach((r, k) => {
    const parts = components((i) => region[i] === k).length;
    if (parts !== 1) problems.push(`région ${r.id} en ${parts} morceaux`);
  });
  for (const o of items) {
    const i = o.y * width + o.x;
    if (o.type === 'repere' && !walkable(i)) problems.push(`${o.name} dans l'eau ou sur la falaise`);
    if (o.type === 'passage' && !near(i).some((j) => region[j] !== region[i])) problems.push(`passage ${o.name} hors frontière`);
  }

  write('public/maps/ile.tmj', toTmj(width, height, seed, terrain, region, regions, items));
  write('scripts/out/ile-apercu.png', preview(width, terrain, items));
  const part = land.filter(Boolean).length / grid.size;
  console.log(`Grande île : ${(part * 100).toFixed(1)} % de terre, ${items.length} objets.`);
  if (apart.length) console.log(`Régions sans frontière commune (arrivée en propriété) : ${apart.join(', ')}`);
  return problems;
}

// --- Îlot du naufrage -------------------------------------------------------

function generateIslet(): string[] {
  const data = readData('ilot-tutoriel.json');
  const { largeur: width, hauteur: height, graine: seed, contenu } = data.carte;
  const grid = createGrid(width, height);
  const { at, near, components, cells } = grid;
  const noise = createNoise(seed);
  const random = createRandom(seed);
  const middle: Point = [(width - 1) / 2, (height - 1) / 2];
  const shape = (i: number): boolean => dist(at(i), middle) + (noise(...at(i), 5) - 0.5) * 7 < 8.4;
  const land = new Set(components(shape)[0]);
  const coast = (i: number): boolean => near(i, 2).some((j) => !land.has(j));
  const terrain = cells.map((i) => (land.has(i) ? (coast(i) ? 'sable' : 'herbe') : near(i, 3).some((j) => land.has(j)) ? 'eau' : 'eau_profonde'));

  const items: Item[] = [];
  const inland = [...land].filter((i) => !coast(i));
  const gap = (i: number): number => Math.min(99, ...items.map((o) => dist([o.x, o.y], at(i))));
  const put = (name: string, type: string, x: number, y: number): void => void items.push({ name, type, x, y, props: {} });
  /** Case intérieure loin du contenu déjà posé, entourée du terrain voulu. */
  const place = (name: string, type: string, ground: string): void => {
    const i = inland.map((c) => ({ c, v: Math.min(gap(c), 7) + random() * 3 })).sort((a, b) => b.v - a.v)[0]!.c;
    for (const j of [i, ...near(i, 1, true)]) if (terrain[j] === 'herbe') terrain[j] = ground;
    put(name, type, ...(at(i) as [number, number]));
  };
  for (const c of contenu) {
    if (c.type === 'gisement') for (let n = 0; n < c.nombre; n += 1) place(c.nom, c.type, c.nom === 'Bois' ? 'foret' : 'roche');
    else if (c.type === 'parcelle_a_defricher') place(c.contient, c.type, 'foret');
    // Au nord, au large : visible à l'horizon.
    else put(c.nom, c.type, Math.floor(width / 2), 0);
  }

  write('public/maps/ilot.tmj', toTmj(width, height, seed, terrain, cells.map((i) => (land.has(i) ? 0 : -1)), [{ id: 'ilot', nom: 'Îlot du naufrage' }], items));
  write('scripts/out/ilot-apercu.png', preview(width, terrain, items));
  console.log(`Îlot : ${land.size} cases de terre, ${items.length} objets.`);
  return [];
}

const problems = [...generateIsland(), ...generateIslet()];
if (problems.length) {
  console.error(`À corriger :\n- ${problems.join('\n- ')}`);
  process.exitCode = 1;
}
