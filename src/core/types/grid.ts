/** Contrat partagé — grille, tuiles, gisements, orientation. Voir ./index.ts. */

// ---------------------------------------------------------------------------
// Grille
// ---------------------------------------------------------------------------

/** Dimensions de la grille, en tuiles. */
export interface GridSize {
  /** Nombre de colonnes (axe x), entier > 0. */
  width: number;
  /** Nombre de lignes (axe y), entier > 0. */
  height: number;
}

/**
 * Taille de grille d'une nouvelle partie (F0.2 : 64×64).
 * La simulation la COPIE dans WorldState.grid ; personne d'autre ne la lit :
 * le rendu et l'entrée lisent toujours `world.grid`.
 */
export const DEFAULT_GRID_SIZE: Readonly<GridSize> = { width: 64, height: 64 };

/** Taille de la carte d'une partie jouée : terrain généré à la demande, stockage creux. */
export const NEW_GAME_GRID_SIZE: Readonly<GridSize> = { width: 5000, height: 5000 };

/** Côté d'un bloc de terrain généré, en cases. */
export const TERRAIN_CHUNK = 64;

/**
 * Valeurs par case, indexées par y · width + x. Une case absente vaut 0 : sur
 * une grande carte seules les cases occupées sont stockées (les petites cartes
 * peuvent rester des tableaux denses).
 */
export type CellMap = Record<number, number>;

// ---------------------------------------------------------------------------
// Décor naturel (cartes `natural`) : calculé depuis la graine, jamais stocké.
// Il bloque la construction jusqu'à son retrait (`removeTile`).
// ---------------------------------------------------------------------------

export const NATURE_NONE = 0;
export const NATURE_WATER = 1;
export const NATURE_BUSH = 2;
export const NATURE_FLOWERS = 3;
export const NATURE_ROCKS = 4;
export const NATURE_STUMP = 5;
export const NATURE_TREE = 6;
export const NATURE_BOULDER = 7;
/** Obstacle d'une parcelle de l'île : se retire avec un outil, jamais par zone. */
export const NATURE_OBSTACLE = 8;

/** Lecture du terrain d'un monde, fournie au rendu et à l'entrée. */
export interface TerrainQuery {
  /** Gisement de la case (0 = aucun, k > 0 = `depositResources[k − 1]`). */
  depositAt(x: number, y: number): number;
  /** Décor de la case (NATURE_*), NATURE_NONE s'il a été retiré. */
  natureAt(x: number, y: number): number;
  /** Carte Tiled : image du sol de la case, ou null (hors carte, ou monde sans carte). */
  groundAt?(x: number, y: number): string | null;
  /** Carte Tiled : image dressée propre au lieu (falaise, récif), ou null. */
  objectAt?(x: number, y: number): string | null;
}

/**
 * Coordonnées entières d'une tuile. Origine (0, 0) = coin haut-gauche,
 * x vers la droite, y vers le bas. Valide si 0 ≤ x < width et 0 ≤ y < height.
 */
export interface TileCoord {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// Tuiles (F0.3)
// ---------------------------------------------------------------------------
//
// Stockage : tableau plat `WorldState.tiles`, ligne par ligne.
//   index(x, y) = y · grid.width + x      (0 ≤ index < width · height)
//   x = index mod width, y = floor(index / width)
// Chaque case contient un TileKind : TILE_EMPTY (0) = vide, > 0 = occupée.

/**
 * Contenu d'une case (entier ≥ 0) : TILE_EMPTY, TILE_BLOCK, TILE_MACHINE ou
 * TILE_BELT. Seule la règle « 0 = vide, > 0 = occupée » est garantie
 * durablement ; d'autres valeurs pourront être ajoutées.
 */
export type TileKind = number;

/** Case vide. */
export const TILE_EMPTY: TileKind = 0;

/** Tuile générique posée par le joueur (F0.3, placeholder de construction). */
export const TILE_BLOCK: TileKind = 1;

/**
 * Case occupée par une machine (F1.1). La machine elle-même est décrite dans
 * `WorldState.machines` (champ x, y) ; la case ne porte que l'occupation.
 * Toute machine occupe exactement 1 case en F1.1.
 */
export const TILE_MACHINE: TileKind = 2;

/**
 * Case occupée par un tapis (F1.2). Son sens est dans `WorldState.beltDirs`,
 * ses objets dans le segment de `WorldState.belts` qui contient la case.
 */
export const TILE_BELT: TileKind = 3;

// ---------------------------------------------------------------------------
// Gisements (F1.1)
// ---------------------------------------------------------------------------
//
// Stockage : tableau plat `WorldState.deposits`, même indexation que `tiles`.
//   deposits[i] = DEPOSIT_NONE (0)  → pas de gisement ;
//   deposits[i] = k > 0             → gisement de `depositResources[k − 1]`.
// La palette `depositResources` rend la sauvegarde indépendante de l'ordre de
// data/resources.json. Les gisements sont générés UNE fois par `createWorld`
// (graine `seed`), puis immuables : aucune commande ni `step` ne les modifie.
// Ils sont inépuisables (débit constant ; le hors-ligne se calcule par débits).
// Un gisement est un sol : une case peut porter un gisement ET une tuile.

/** Pas de gisement sur la case. */
export const DEPOSIT_NONE = 0;

/** Graine de génération utilisée quand aucune n'est fournie. */
export const DEFAULT_WORLD_SEED = 1;

// ---------------------------------------------------------------------------
// Orientation (F1.1)
// ---------------------------------------------------------------------------

/**
 * Orientation = côté de sortie (machine) ou sens d'avance (tapis). Sens horaire :
 * 0 = nord (y − 1), 1 = est (x + 1), 2 = sud (y + 1), 3 = ouest (x − 1).
 * La case de sortie d'une machine ou d'un tapis en (x, y) est
 * (x + DIRECTION_DX[dir], y + DIRECTION_DY[dir]). Direction opposée : (dir + 2) % 4.
 */
export type Direction = 0 | 1 | 2 | 3;

export const DIRECTION_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DIRECTION_DY: readonly [number, number, number, number] = [-1, 0, 1, 0];
