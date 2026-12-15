/**
 * Script hors jeu (`npm run gen:ile`) : génère la grande île et l'îlot du
 * tutoriel au format Tiled (.tmj, isométrique) et leurs aperçus PNG
 * (1 pixel = 1 case). Déterministe : la graine est dans les données.
 * La génération de la grande île est dans ./ileGen.ts (pure, testée).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { createGrid, createNoise, createRandom, dist, generateIsland, previewPixels, toTmj, type GameSpec, type Item, type Point, type WorldSpec } from './ileGen.ts';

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

/** Données du jeu lues par le générateur. */
export function gameSpec(read: (path: string) => unknown): GameSpec {
  const ile = read('data/ile.json') as Pick<GameSpec, 'tailleParcelle' | 'speciales'>;
  return {
    tailleParcelle: ile.tailleParcelle,
    speciales: ile.speciales,
    reperes: read('data/reperes.json') as GameSpec['reperes'],
    epaves: read('data/epaves.json') as GameSpec['epaves'],
    eres: (read('data/eras.json') as Array<{ id: string }>).map((e) => e.id),
  };
}

function generateMain(): string[] {
  const world = readData('regions.json') as WorldSpec;
  const island = generateIsland(world, gameSpec((p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))));
  const { width, height, seed, terrain, region, zone, zoneCount, items } = island;
  write('public/maps/ile.tmj', toTmj(width, height, seed, terrain, region, world.regions, items, { zone, count: zoneCount }));
  write('scripts/out/ile-apercu.png', toPng(width, height, previewPixels(width, terrain, items, zone)));
  for (const line of island.notes) console.log(line);
  return island.problems;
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
  write('scripts/out/ilot-apercu.png', toPng(width, height, previewPixels(width, terrain, items)));
  console.log(`Îlot : ${land.size} cases de terre, ${items.length} objets.`);
  return [];
}

const problems = [...generateMain(), ...generateIslet()];
if (problems.length) {
  console.error(`À corriger :\n- ${problems.join('\n- ')}`);
  process.exitCode = 1;
}
