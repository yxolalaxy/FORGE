/** Choix des tuiles de terrain du pack : variantes d'herbe et rivages. Pur, sans Pixi. */

const GRASS_SEED = 0x5eed;
/** Herbe unie plus fréquente, fleurs rares. */
const GRASS_WEIGHTS = [['tiles/grass', 32], ['tiles/grass_2', 22], ['tiles/grass_3', 20], ['tiles/grass_flowers', 8], ['tiles/grass_dry', 10], ['tiles/grass_tall', 8]] as const;
export const GRASS_KEYS = GRASS_WEIGHTS.map(([key]) => key);

/** Variante d'herbe d'une position du motif : pseudo-aléatoire, graine fixe. */
export function grassKey(u: number, v: number): string {
  let h = Math.imul(u + 1, 0x27d4eb2d) ^ Math.imul(v + 1, 0x165667b1) ^ GRASS_SEED;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  let roll = (h >>> 0) % 100;
  for (const [key, weight] of GRASS_WEIGHTS) {
    if (roll < weight) return key;
    roll -= weight;
  }
  return GRASS_KEYS[0]!;
}

export const SHORE_KEYS = ['ne', 'nw', 'se', 'sw', 'out_n', 'out_e', 'out_s', 'out_w', 'in_n', 'in_e', 'in_s', 'in_w'].map((s) => `tiles/shore_${s}`);

/**
 * Tuile de rivage d'une case de terre selon ses voisines en eau, `null` si
 * aucune. Grille : (0, −1) borde le côté NE à l'écran, (−1, 0) le côté NO.
 * Eau sur deux côtés opposés : un seul est dessiné.
 */
export function shoreKey(wet: (dx: number, dy: number) => boolean): string | null {
  const ne = wet(0, -1);
  const nw = wet(-1, 0);
  const se = wet(1, 0);
  const sw = wet(0, 1);
  const side =
    nw && ne ? 'out_n' : ne && se ? 'out_e' : se && sw ? 'out_s' : sw && nw ? 'out_w'
    : ne ? 'ne' : nw ? 'nw' : se ? 'se' : sw ? 'sw'
    : wet(-1, -1) ? 'in_n' : wet(1, -1) ? 'in_e' : wet(1, 1) ? 'in_s' : wet(-1, 1) ? 'in_w'
    : null;
  return side === null ? null : `tiles/shore_${side}`;
}

/** Matières qui bordent l'herbe : tuiles de transition `tr_grass_<matière>_<côté>`. */
export type EdgeMatter = 'sand' | 'dirt';
const TRANSITIONS: readonly EdgeMatter[] = ['sand', 'dirt'];
const SIDES: ReadonlyArray<readonly [string, number, number]> = [['ne', 0, -1], ['nw', -1, 0], ['se', 1, 0], ['sw', 0, 1], ['n', -1, -1], ['e', 1, -1], ['s', 1, 1], ['w', -1, 1]];
export const TRANSITION_KEYS = [
  ...TRANSITIONS.flatMap((m) => SIDES.map(([d]) => `tiles/tr_grass_${m}_${d}`)),
  ...SIDES.map(([d]) => `tiles/tr_dirt_stone_${d}`),
];

/** Sols de roche qui bordent la terre. */
export const isStoneTile = (tile: string | null): boolean => tile === 'tiles/rock_ground' || tile === 'tiles/ore_stone';

/** Tuile terre → roche selon les voisines de roche (bord d'abord, puis coin). */
export function dirtStoneKey(stone: (dx: number, dy: number) => boolean): string | null {
  for (const [dir, dx, dy] of SIDES) if (stone(dx, dy)) return `tiles/tr_dirt_stone_${dir}`;
  return null;
}

/** Matière d'une tuile de sol voisine, `null` si elle ne borde pas l'herbe. */
export function edgeMatter(tile: string | null): EdgeMatter | null {
  if (tile === null) return null;
  if (tile === 'tiles/sand' || tile === 'tiles/sand_2' || tile === 'tiles/sand_wet') return 'sand';
  if (tile === 'tiles/dirt' || tile === 'tiles/path') return 'dirt';
  return null;
}

/**
 * Tuile de transition d'une case d'herbe selon la matière de ses voisines :
 * bord (ne, nw, se, sw) d'abord, sinon coin rentrant (n, e, s, w). Le sable
 * passe avant la terre. `null` sans voisine concernée.
 */
export function transitionKey(matter: (dx: number, dy: number) => EdgeMatter | null): string | null {
  for (const m of TRANSITIONS) {
    for (const [dir, dx, dy] of SIDES) if (matter(dx, dy) === m) return `tiles/tr_grass_${m}_${dir}`;
  }
  return null;
}

/** Décor d'herbe : ~6 % des cases, graine fixe. Rivage : roseaux. */
const DECOR_KEYS = ['nature/berry_bush', 'nature/fern', 'nature/mushrooms', 'nature/mossy_rock', 'nature/fallen_log', 'nature/cairn'] as const;
export const DECOR_ALL = [...DECOR_KEYS, 'nature/reeds', 'nature/lily_pad'] as const;

function hash(u: number, v: number, seed: number): number {
  let h = Math.imul(u + 1, 0x2545f491) ^ Math.imul(v + 1, 0x9e3779b1) ^ seed;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) % 1000;
}

/** Décor posé sur une case d'herbe libre (`shore` : bordée d'eau), ou `null`. */
export function decorKey(u: number, v: number, shore: boolean): string | null {
  const roll = hash(u, v, 0xdec0);
  if (shore) return roll < 120 ? 'nature/reeds' : null;
  return roll < 60 ? (DECOR_KEYS[hash(u, v, 0xa11) % DECOR_KEYS.length] as string) : null;
}

/** Nénuphar sur une case d'eau peu profonde. */
export function lilyKey(u: number, v: number): string | null {
  return hash(u, v, 0x11b) < 40 ? 'nature/lily_pad' : null;
}

/** Cases d'eau de rivière : droite (NE↔SO), coude (NE↔SE) ; l'autre orientation est le miroir. */
export interface RiverTile {
  key: string;
  flip: boolean;
}

/** Image d'une case de rivière selon ses voisines d'eau, `null` : eau ordinaire (lac, bout, confluence). */
export function riverTile(wet: (dx: number, dy: number) => boolean): RiverTile | null {
  const ne = wet(0, -1);
  const nw = wet(-1, 0);
  const se = wet(1, 0);
  const sw = wet(0, 1);
  const count = Number(ne) + Number(nw) + Number(se) + Number(sw);
  if (count !== 2) return null;
  if (ne && sw) return { key: 'tiles/river_straight', flip: false };
  if (nw && se) return { key: 'tiles/river_straight', flip: true };
  if (ne && se) return { key: 'tiles/river_bend', flip: false };
  if (nw && sw) return { key: 'tiles/river_bend', flip: true };
  return null;
}

export const RIVER_KEYS = ['tiles/river_straight', 'tiles/river_bend'];
export const FOAM_KEYS = ['fx/foam_f0', 'fx/foam_f1', 'fx/foam_f2', 'fx/foam_f3'];
export const GULL_KEYS = ['nature/seagull_f0', 'nature/seagull_f1', 'nature/seagull_f2', 'nature/seagull_f3'];
