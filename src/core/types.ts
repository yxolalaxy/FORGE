/**
 * FORGE — contrat partagé entre tous les domaines.
 *
 * Règles :
 * - Ce fichier ne contient que des types et des constantes. Aucune logique.
 * - Il n'importe rien (ni src/sim, ni src/render, ni src/ui, ni PixiJS).
 * - Toute modification passe par l'agent `architecte`.
 *
 * Version du contrat : F1.1 (gisements + extracteurs). Voir
 * docs/handoff/f1.1-gisements-extracteurs.md.
 */

// ---------------------------------------------------------------------------
// Temps de simulation
// ---------------------------------------------------------------------------

/** Nombre de ticks de simulation par seconde (pas fixe, déterministe). */
export const TICK_RATE = 20;

/** Durée d'un tick en millisecondes (1000 / TICK_RATE). */
export const TICK_MS = 1000 / TICK_RATE;

/**
 * Ticks par minute (TICK_RATE · 60 = 1200). Sert d'unité entière aux débits
 * exprimés en objets/minute : un accumulateur qui gagne `ratePerMin` par tick
 * produit un objet chaque fois qu'il atteint TICKS_PER_MINUTE (calcul exact,
 * sans flottant).
 */
export const TICKS_PER_MINUTE = TICK_RATE * 60;

// ---------------------------------------------------------------------------
// Identifiants (chaînes stables, issues des fichiers JSON de data/)
// ---------------------------------------------------------------------------

export type ItemId = string;
export type RecipeId = string;
export type MachineId = string;
export type EraId = string;
/** Sorte de gisement (forêt, roche, argile…), issue de data/resources.json. */
export type ResourceId = string;

/**
 * Identifiant d'une entité posée (machine) dans un monde. Entier ≥ 1, attribué
 * dans l'ordre de pose (`WorldState.nextEntityId`), jamais réutilisé.
 */
export type EntityId = number;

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
 * Contenu d'une case (entier ≥ 0) : TILE_EMPTY, TILE_BLOCK ou TILE_MACHINE.
 * Seule la règle « 0 = vide, > 0 = occupée » est garantie durablement ;
 * F1.2 pourra ajouter d'autres valeurs (tapis).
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
 * Orientation d'une machine = côté de sa sortie. Sens horaire :
 * 0 = nord (y − 1), 1 = est (x + 1), 2 = sud (y + 1), 3 = ouest (x − 1).
 * La case de sortie d'une machine en (x, y) est
 * (x + DIRECTION_DX[dir], y + DIRECTION_DY[dir]) ; F1.2 y branchera les tapis.
 */
export type Direction = 0 | 1 | 2 | 3;

export const DIRECTION_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DIRECTION_DY: readonly [number, number, number, number] = [-1, 0, 1, 0];

// ---------------------------------------------------------------------------
// Machines posées (F1.1)
// ---------------------------------------------------------------------------

/**
 * État d'une machine posée. JSON pur.
 *
 * Extracteur (kind 'extractor') : à chaque tick, si le tampon n'est pas plein,
 * `progress += ratePerMin` (data/balance) ; chaque fois que
 * `progress ≥ TICKS_PER_MINUTE`, un objet (l'`item` de la ressource du
 * gisement sous la machine) entre dans `buffer` et `progress −= TICKS_PER_MINUTE`.
 * Tampon plein : `progress` est plafonné à TICKS_PER_MINUTE (la production
 * reprend au premier tick où il y a de la place).
 */
export interface MachineState {
  /** Identifiant unique dans le monde (≥ 1, jamais réutilisé). */
  id: EntityId;
  /** Définition (data/machines.json). */
  machine: MachineId;
  /** Case occupée (entiers, dans la grille). */
  x: number;
  y: number;
  /** Côté de sortie. */
  dir: Direction;
  /** Accumulateur entier de production, 0 ≤ progress ≤ TICKS_PER_MINUTE. */
  progress: number;
  /**
   * Tampon de sortie. Forme canonique : au plus une pile par objet, jamais de
   * pile à `count` 0 (tampon vide = `[]`), piles dans l'ordre d'arrivée.
   * Somme des `count` ≤ `bufferCapacity` (data/balance). Vidé par les tapis
   * à partir de F1.2 ; perdu si la machine est démolie (F1.1).
   */
  buffer: ItemStack[];
}

// ---------------------------------------------------------------------------
// Outil de construction — état d'interface, HORS WorldState, jamais une commande
// ---------------------------------------------------------------------------

/**
 * Outil choisi dans la barre d'outils (src/ui) et appliqué au tap (src/input).
 * - 'block'    : case vide → placeTile ; case TILE_BLOCK → removeTile ;
 *                case TILE_MACHINE → rien.
 * - 'machine'  : case vide → placeMachine(machine, dir) ; occupée → rien.
 * - 'demolish' : case occupée (bloc ou machine) → removeTile ; vide → rien.
 */
export type BuildTool =
  | { kind: 'block' }
  | { kind: 'machine'; machine: MachineId; dir: Direction }
  | { kind: 'demolish' };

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
   * valeur vue pour savoir s'il doit resynchroniser tuiles et machines ; il ne
   * l'écrit jamais. N.B. : la production (`step`) remplit les tampons SANS
   * changer `revision`.
   */
  revision: number;
  /** Graine de génération du monde (F1.1), entier 32 bits non signé. */
  seed: number;
  /**
   * Gisements (F1.1), tableau plat de longueur width · height, même index que
   * `tiles` ; 0 = aucun, k > 0 = `depositResources[k − 1]`. Immuable après
   * `createWorld`.
   */
  deposits: number[];
  /** Palette des ressources de gisement référencées par `deposits` (F1.1). */
  depositResources: ResourceId[];
  /**
   * Machines posées (F1.1), triées par `id` croissant (= ordre de pose ; une
   * démolition retire l'élément sans réordonner). `step` les met à jour dans
   * cet ordre (déterminisme).
   */
  machines: MachineState[];
  /** Prochain `EntityId` à attribuer (F1.1). Commence à 1. */
  nextEntityId: EntityId;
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
 * Démolit ce qui occupe la case (x, y) : tuile TILE_BLOCK ou machine (F1.1 :
 * la machine est retirée de `machines`, son tampon est perdu). La case
 * redevient TILE_EMPTY ; le gisement éventuel reste.
 * Refus : 'invalidCoord', 'outOfBounds', 'empty' (case déjà vide).
 */
export interface RemoveTileCommand {
  type: 'removeTile';
  x: number;
  y: number;
}

/**
 * Pose une machine `machine` en (x, y), sortie vers `dir` (F1.1).
 * Ordre de validation et refus :
 *   1. 'unknownMachine'   : `machine` absent des données ;
 *   2. 'invalidDirection' : `dir` ∉ {0, 1, 2, 3} ;
 *   3. 'invalidCoord'     : x ou y non entier ;
 *   4. 'outOfBounds'      : hors grille ;
 *   5. 'occupied'         : case non vide ;
 *   6. 'noDeposit'        : extracteur sur une case sans gisement ;
 *   7. 'wrongDeposit'     : gisement dont la ressource ∉ `extracts` de la machine.
 * Si acceptée : tiles[i] = TILE_MACHINE, ajout en fin de `machines` de
 * { id: nextEntityId, machine, x, y, dir, progress: 0, buffer: [] },
 * nextEntityId += 1, revision += 1.
 */
export interface PlaceMachineCommand {
  type: 'placeMachine';
  machine: MachineId;
  x: number;
  y: number;
  dir: Direction;
}

/**
 * Union discriminée (champ `type`) de toutes les actions du joueur.
 * Toute modification du monde passe par une commande.
 */
export type Command =
  | NoopCommand
  | PlaceTileCommand
  | RemoveTileCommand
  | PlaceMachineCommand;

/** Raison d'un refus de commande. */
export type CommandRejectReason =
  | 'invalidCoord'
  | 'outOfBounds'
  | 'occupied'
  | 'empty'
  // F1.1
  | 'unknownMachine'
  | 'invalidDirection'
  | 'noDeposit'
  | 'wrongDeposit';

/** Résultat explicite de `applyCommand`. */
export type CommandResult =
  | { ok: true }
  | { ok: false; reason: CommandRejectReason };

// ---------------------------------------------------------------------------
// Schéma des données (data/*.json)
// ---------------------------------------------------------------------------
//
// Identifiants : ASCII minuscule, chiffres et tirets (/^[a-z0-9]+(-[a-z0-9]+)*$/),
// uniques dans leur fichier. Couleurs : "#rrggbb" (placeholder d'affichage).
// Fichiers (F1.1) :
//   data/eras.json               EraDef[]               (contenu)
//   data/items.json              ItemDef[]              (contenu)
//   data/resources.json          ResourceDef[]          (contenu)
//   data/machines.json           MachineDef[]           (contenu)
//   data/balance/machines.json   MachineBalanceTable    (economie)
//   data/balance/worldgen.json   WorldGenDef            (economie)
// La simulation n'importe jamais ces fichiers : src/main.ts les importe et
// les passe à `buildGameData` (src/sim), qui valide et renvoie un GameData.

/** Quantité d'un objet (intrant ou extrant de recette, contenu de tampon). */
export interface ItemStack {
  item: ItemId;
  /** Entier ≥ 1. */
  count: number;
}

export interface ItemDef {
  id: ItemId;
  /** Nom affiché (français). */
  name: string;
  /** Ère où l'objet apparaît. */
  era: EraId;
  /** Couleur placeholder "#rrggbb" (objets sur tapis à partir de F1.2). */
  color?: string;
  /** Fiche découverte : 3-4 lignes (procédé réel, usage, date clé). Affichée en phase 2. */
  discovery?: string[];
}

/** Sorte de gisement (F1.1). Inépuisable. */
export interface ResourceDef {
  id: ResourceId;
  /** Nom affiché (français), ex. « Forêt ». */
  name: string;
  era: EraId;
  /** Objet produit par un extracteur posé sur ce gisement. */
  item: ItemId;
  /** Couleur placeholder "#rrggbb" du gisement à l'écran. */
  color: string;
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

/** Famille de machine. F1.3 ajoutera 'crafter' (machine à recette). */
export type MachineKind = 'extractor';

export interface MachineDef {
  id: MachineId;
  /** Nom affiché (français). */
  name: string;
  era: EraId;
  /** Famille (F1.1). */
  kind: MachineKind;
  /**
   * Extracteur : ressources de gisement sur lesquelles il peut être posé
   * (non vide pour kind 'extractor').
   */
  extracts?: ResourceId[];
  /** Couleur placeholder "#rrggbb" du corps de la machine. */
  color?: string;
}

export interface EraDef {
  id: EraId;
  /** Ordre de progression : 1 = Artisanat … 7 = Spatial. */
  index: number;
  /** Nom affiché (français). */
  name: string;
}

// --- Équilibrage (data/balance/, possédé par economie) ----------------------

/** Valeurs d'équilibrage d'une machine. */
export interface MachineBalance {
  /**
   * Extracteur : débit en objets/minute, entier 1 ≤ ratePerMin ≤ TICKS_PER_MINUTE
   * (au plus 1 objet par tick).
   */
  ratePerMin: number;
  /** Capacité du tampon de sortie (somme des objets), entier ≥ 1. */
  bufferCapacity: number;
}

/** data/balance/machines.json : une entrée par MachineDef, clé = MachineId. */
export type MachineBalanceTable = Record<MachineId, MachineBalance>;

/** Règle de génération d'une sorte de gisement. */
export interface DepositGenDef {
  resource: ResourceId;
  /** Nombre d'amas, entier ≥ 1. */
  clusters: number;
  /** Taille d'un amas en cases, entiers 1 ≤ minSize ≤ maxSize. */
  minSize: number;
  maxSize: number;
}

/** data/balance/worldgen.json : génération des gisements. */
export interface WorldGenDef {
  /**
   * Le 1er amas de chaque ressource a son centre à une distance de Chebyshev
   * ≤ startRadius du centre de la grille (départ jouable), entier ≥ 0.
   */
  startRadius: number;
  /** Une entrée par ResourceDef (toutes les ressources sont générées). */
  deposits: DepositGenDef[];
}

/** Équilibrage regroupé. */
export interface BalanceDef {
  machines: MachineBalanceTable;
  worldgen: WorldGenDef;
}

/**
 * Données de jeu validées, passées en paramètre à la simulation, au rendu et à
 * l'interface. Lecture seule partout ; ne fait PAS partie de WorldState.
 */
export interface GameData {
  eras: EraDef[];
  items: ItemDef[];
  resources: ResourceDef[];
  machines: MachineDef[];
  balance: BalanceDef;
}

/**
 * Contenu brut des fichiers JSON, tel qu'importé par src/main.ts (ou les
 * tests), avant validation par `buildGameData` (src/sim/data.ts).
 */
export interface GameDataFiles {
  eras: unknown;
  items: unknown;
  resources: unknown;
  machines: unknown;
  /** data/balance/machines.json */
  machineBalance: unknown;
  /** data/balance/worldgen.json */
  worldgen: unknown;
}
