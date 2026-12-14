/** Choix des tuiles de terrain du pack : variantes d'herbe et rivages. Pur, sans Pixi. */

const GRASS_SEED = 0x5eed;
/** Herbe unie plus fréquente, fleurs rares. */
const GRASS_WEIGHTS = [['tiles/grass', 40], ['tiles/grass_2', 25], ['tiles/grass_3', 25], ['tiles/grass_flowers', 10]] as const;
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
