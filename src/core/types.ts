/**
 * FORGE — contrat partagé entre tous les domaines.
 *
 * Règles :
 * - Ce fichier ne contient que des types et des constantes. Aucune logique.
 * - Il n'importe rien (ni src/sim, ni src/render, ni src/ui, ni PixiJS).
 * - Toute modification passe par l'agent `architecte`.
 *
 * Version du contrat : F0.3 (tuiles + commandes). Les définitions de données
 * sont volontairement minimales ; F1.x les étoffera.
 */

// ---------------------------------------------------------------------------
// Temps de simulation
// ---------------------------------------------------------------------------

/** Nombre de ticks de simulation par seconde (pas fixe, déterministe). */
export const TICK_RATE = 20;

/** Durée d'un tick en millisecondes (1000 / TICK_RATE). */
export const TICK_MS = 1000 / TICK_RATE;

// ---------------------------------------------------------------------------
// Identifiants (chaînes stables, issues des fichiers JSON de data/)
// ---------------------------------------------------------------------------

export type ItemId = string;
export type RecipeId = string;
export type MachineId = string;
export type EraId = string;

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
 * Contenu d'une case (entier ≥ 0). F0.3 ne connaît que TILE_EMPTY et
 * TILE_BLOCK. En F1.x, les valeurs > 0 pourront désigner d'autres sortes de
 * tuiles (issues de data/) ou un identifiant d'entité : seule la règle
 * « 0 = vide, > 0 = occupée » est garantie durablement.
 */
export type TileKind = number;

/** Case vide. */
export const TILE_EMPTY: TileKind = 0;

/** Tuile générique posée par le joueur (F0.3, avant machines et tapis). */
export const TILE_BLOCK: TileKind = 1;

// ---------------------------------------------------------------------------
// État du monde
// ---------------------------------------------------------------------------

/**
 * État complet et sérialisable du monde. Doit rester du JSON pur
 * (pas de classes, pas de Map/Set, pas de TypedArray, pas de références au
 * rendu) : `JSON.parse(JSON.stringify(world))` doit redonner un monde égal.
 */
export interface WorldState {
  /** Nombre de ticks écoulés depuis la création de la partie. */
  tick: number;
  /** Dimensions de la grille (F0.2). */
  grid: GridSize;
  /**
   * Cases de la grille (F0.3), tableau plat de longueur width · height,
   * index = y · width + x (voir section « Tuiles »). Modifié uniquement par
   * `applyCommand` dans src/sim/.
   */
  tiles: TileKind[];
  /**
   * Compteur de modifications (F0.3) : +1 à chaque commande acceptée qui
   * modifie le monde (jamais par `step` seul, jamais par une commande
   * refusée). Déterministe et sauvegardé. Le rendu le compare à la dernière
   * valeur vue pour savoir s'il doit resynchroniser les tuiles ; il ne
   * l'écrit jamais.
   */
  revision: number;
}

// ---------------------------------------------------------------------------
// Vue (caméra) — état d'affichage, HORS WorldState, jamais une commande
// ---------------------------------------------------------------------------
//
// Espaces de coordonnées :
// - écran : pixels CSS relatifs au coin haut-gauche du canvas (pas les pixels
//   physiques : le rendu utilise autoDensity) ;
// - monde : pixels monde ; la tuile (tx, ty) occupe
//   [tx·TILE_SIZE, (tx+1)·TILE_SIZE[ × [ty·TILE_SIZE, (ty+1)·TILE_SIZE[ ;
//   la grille entière occupe [0, width·TILE_SIZE] × [0, height·TILE_SIZE].
//
// Formules de référence (les fonctions pures de src/input/camera.ts et la
// transformation appliquée par le rendu doivent les respecter à l'identique) :
//   monde → écran : sx = (wx − camera.x) · camera.zoom + viewport.width  / 2
//                   sy = (wy − camera.y) · camera.zoom + viewport.height / 2
//   écran → monde : wx = camera.x + (sx − viewport.width  / 2) / camera.zoom
//                   wy = camera.y + (sy − viewport.height / 2) / camera.zoom
//   monde → tuile : tx = floor(wx / TILE_SIZE), ty = floor(wy / TILE_SIZE)

/** Côté d'une tuile en pixels monde (= pixels CSS à zoom 1). */
export const TILE_SIZE = 32;

/** Zoom minimal (dézoom max) : 0,2 → 6,4 px CSS par tuile, grille 64 ≈ 410 px. */
export const CAMERA_MIN_ZOOM = 0.2;

/** Zoom maximal : 4 → 128 px CSS par tuile. */
export const CAMERA_MAX_ZOOM = 4;

/** Point 2D (écran ou monde selon le contexte, nombres réels). */
export interface Vec2 {
  x: number;
  y: number;
}

/** Taille de la zone d'affichage, en pixels CSS. */
export interface Viewport {
  width: number;
  height: number;
}

/**
 * Caméra 2D. État de vue : ne fait pas partie de WorldState, n'est pas
 * sauvegardé avec le monde, n'est jamais modifié par une commande.
 *
 * Invariants (garantis par clampCamera) :
 * - CAMERA_MIN_ZOOM ≤ zoom ≤ CAMERA_MAX_ZOOM ;
 * - 0 ≤ x ≤ grid.width·TILE_SIZE et 0 ≤ y ≤ grid.height·TILE_SIZE
 *   (le centre de l'écran reste au-dessus de la grille).
 */
export interface Camera {
  /** Abscisse monde (pixels monde) affichée au centre de l'écran. */
  x: number;
  /** Ordonnée monde (pixels monde) affichée au centre de l'écran. */
  y: number;
  /** Pixels CSS par pixel monde. */
  zoom: number;
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

//
// Une commande est du JSON pur (rejouable, sauvegardable dans un replay).
// Elle est appliquée par `applyCommand(world, cmd)` (src/sim/), qui renvoie
// toujours un CommandResult explicite ; une commande refusée n'a AUCUN effet
// sur le monde (ni tiles, ni revision, ni tick).

/** Commande sans effet (toujours acceptée, ne change pas `revision`). */
export interface NoopCommand {
  type: 'noop';
}

/**
 * Pose une tuile TILE_BLOCK en (x, y).
 * Refus : 'invalidCoord' (x ou y non entier), 'outOfBounds' (hors grille),
 * 'occupied' (case déjà occupée).
 */
export interface PlaceTileCommand {
  type: 'placeTile';
  x: number;
  y: number;
}

/**
 * Supprime la tuile en (x, y) (la case redevient TILE_EMPTY).
 * Refus : 'invalidCoord', 'outOfBounds', 'empty' (case déjà vide).
 */
export interface RemoveTileCommand {
  type: 'removeTile';
  x: number;
  y: number;
}

/**
 * Union discriminée (champ `type`) de toutes les actions du joueur.
 * Toute modification du monde passe par une commande.
 */
export type Command = NoopCommand | PlaceTileCommand | RemoveTileCommand;

/** Raison d'un refus de commande. */
export type CommandRejectReason =
  | 'invalidCoord'
  | 'outOfBounds'
  | 'occupied'
  | 'empty';

/** Résultat explicite de `applyCommand`. */
export type CommandResult =
  | { ok: true }
  | { ok: false; reason: CommandRejectReason };

// ---------------------------------------------------------------------------
// Schéma des données (data/*.json) — provisoire, étoffé en F1.x
// ---------------------------------------------------------------------------

/** Quantité d'un objet (intrant ou extrant de recette). */
export interface ItemStack {
  item: ItemId;
  count: number;
}

export interface ItemDef {
  id: ItemId;
  /** Nom affiché (français). */
  name: string;
  /** Ère où l'objet apparaît. */
  era: EraId;
}

export interface RecipeDef {
  id: RecipeId;
  /** Machine capable d'exécuter la recette. */
  machine: MachineId;
  inputs: ItemStack[];
  outputs: ItemStack[];
  /** Durée en secondes (1 à 10 s) ; la simulation la convertit en ticks. */
  durationS: number;
}

export interface MachineDef {
  id: MachineId;
  /** Nom affiché (français). */
  name: string;
  era: EraId;
}

export interface EraDef {
  id: EraId;
  /** Ordre de progression : 1 = Artisanat … 7 = Spatial. */
  index: number;
  /** Nom affiché (français). */
  name: string;
}
