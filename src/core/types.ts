/**
 * FORGE — contrat partagé entre tous les domaines.
 *
 * Règles :
 * - Ce fichier ne contient que des types et des constantes. Aucune logique.
 * - Il n'importe rien (ni src/sim, ni src/render, ni src/ui, ni PixiJS).
 * - Toute modification passe par l'agent `architecte`.
 *
 * Version du contrat : F1.5 (sauvegarde : SaveFile, SAVE_VERSION). Voir
 * docs/handoff/f1.4-labo.md (et f1.3-machines.md, f1.2-tapis.md, f1.1-gisements-extracteurs.md).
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
/** Recherche (F1.4), issue de data/research.json. */
export type ResearchId = string;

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
 *
 * Machine à recette (kind 'crafter', F1.3) : voir `step` (src/sim/world.ts).
 * - Entrée : un tapis dont la tête est sans suite (`next = −1`) et dont la case
 *   de sortie est la machine la nourrit, sauf s'il est posé sur la case de
 *   sortie de la machine. Objet accepté si `recipe` est null et qu'une recette
 *   de la machine le consomme (la 1re, ordre de data/recipes.json, devient
 *   `recipe`), ou si `recipe` le consomme ; et si sa pile d'`input` a moins de
 *   `inputCapacity` objets.
 * - Cycle de D = durationS · TICK_RATE ticks : `progress` = 0 au repos ; au
 *   repos, si `input` contient tous les intrants, ils sont consommés et le
 *   cycle démarre. Chaque tick de cycle : `progress += 1` (≤ D) ; à D, si le
 *   tampon a la place de tous les extrants, ils y entrent et `progress = 0`
 *   (sinon la machine attend à D). Débit continu : 1 cycle tous les D ticks.
 * - `recipe` redevient null quand la machine est au repos, `input` vide.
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
  /**
   * Extracteur : accumulateur entier, 0 ≤ progress ≤ TICKS_PER_MINUTE.
   * Machine à recette : ticks écoulés du cycle en cours, 0 (repos) ≤ progress ≤ D.
   */
  progress: number;
  /**
   * Tampon d'entrée (F1.3, machine à recette ; toujours [] pour un
   * extracteur). Même forme canonique que `buffer`. Chaque pile ≤
   * `inputCapacity` (data/balance). Perdu si la machine est démolie.
   */
  input: ItemStack[];
  /** Recette sur laquelle la machine est calée (F1.3), ou null. Toujours null pour un extracteur. */
  recipe: RecipeId | null;
  /**
   * Tampon de sortie. Forme canonique : au plus une pile par objet, jamais de
   * pile à `count` 0 (tampon vide = `[]`), piles dans l'ordre d'arrivée.
   * Somme des `count` ≤ `bufferCapacity` (data/balance). Vidé vers le tapis
   * de la case de sortie (F1.2 : au plus 1 objet par tick, pris dans
   * `buffer[0]`) ; perdu si la machine est démolie.
   */
  buffer: ItemStack[];
}

// ---------------------------------------------------------------------------
// Tapis (F1.2) — simulés par segments, jamais objet par objet
// ---------------------------------------------------------------------------
//
// Géométrie (vérité) : `tiles[i] = TILE_BELT` et `beltDirs[i]` = sens d'avance.
// Topologie + objets : `belts`, la décomposition CANONIQUE de la géométrie en
// segments, recalculée par la simulation après toute commande qui change la
// structure (voir docs/handoff/f1.2-tapis.md, « Segmentation canonique ») :
//
//   succ(t)     = tapis u sur la case de sortie de t, si beltDirs[u] n'est pas
//                 l'opposé de beltDirs[t] (deux tapis face à face : aucun succ).
//   feeders(t)  = { tapis p : succ(p) = t } ∪ { machines m : sortie(m) = t }.
//   t prolonge le segment de p  ⇔  feeders(t) = { p } exactement.
//   Sinon t commence un segment. Un cycle sans début commence à sa case
//   d'index minimal.
//
// Conséquence : tout objet entre dans un segment par sa QUEUE (début) et le
// quitte par sa TÊTE (fin) ; aucune insertion au milieu d'un segment.
//
// Positions : entiers, en unités de tapis. Une case = BELT_UNITS_PER_TILE
// unités ; un segment de L cases a une longueur len = L · BELT_UNITS_PER_TILE.
// Les objets sont rangés de la tête vers la queue (items[0] = le plus avancé) :
//   gaps[0] = distance de items[0] à la fin du segment (0 = arrivé en tête) ;
//   gaps[k] = distance de items[k − 1] à items[k] (k ≥ 1) ;
//   tailGap = distance du dernier objet (ou de la fin si vide) au début
//           = len − Σ gaps.
// Mouvement libre = on ne modifie qu'UN écart par tick (O(1) par segment).

/**
 * Résolution des positions sur un tapis : unités par case (entier).
 * 120 = divisible par 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 40, 60.
 * Constante de format (pas un réglage de jeu) : vitesse et espacement sont
 * dans data/balance/belts.json.
 */
export const BELT_UNITS_PER_TILE = 120;

/**
 * Segment de tapis : chaîne maximale de cases où chaque case n'a qu'un seul
 * fournisseur, la précédente. JSON pur. Ne contient que de la géométrie et des
 * objets : rien qui dépende de GameData (vitesse, espacement).
 */
export interface BeltSegment {
  /**
   * Cases du segment (index de grille y · width + x), dans le sens d'avance :
   * tiles[0] = début (queue), tiles[L − 1] = fin (tête). L ≥ 1.
   * Pour k ≥ 1, tiles[k] est la case de sortie de tiles[k − 1].
   */
  tiles: number[];
  /**
   * Index dans `WorldState.belts` du segment qui reçoit les objets sortant
   * par la tête (celui qui commence en succ(tête)), ou −1 si aucun (fin de
   * ligne, case de sortie vide / bloc / machine / tapis face à face).
   * Peut désigner le segment lui-même (boucle fermée).
   */
  next: number;
  /** Objets, de la tête vers la queue. Même longueur que `gaps`. */
  items: ItemId[];
  /**
   * Écarts entiers ≥ 0 (voir en-tête de section). En régime normal
   * gaps[k] ≥ spacing pour k ≥ 1 ; une fusion de segments peut laisser
   * des écarts plus petits (jamais négatifs). Ils ne se rétablissent pas en
   * avançant (la file derrière l'objet mobile avance d'un bloc) : seulement
   * quand l'objet de devant quitte le segment par la tête (transfert vers
   * `next`). Sur une ligne bloquée, ils peuvent rester.
   */
  gaps: number[];
  /** len − Σ gaps, entier ≥ 0. Un objet n'entre en queue que si tailGap ≥ spacing. */
  tailGap: number;
}

/** Une case d'un tracé de tapis : position et sens d'avance. */
export interface BeltCell {
  x: number;
  y: number;
  dir: Direction;
}

/**
 * Aperçu du tracé en cours de glissé (état de vue, HORS WorldState, jamais une
 * commande). Produit par src/input, affiché par src/render via src/main.ts.
 * - `cells` : cases qui seront posées au relâcher (déjà tronquées avant
 *   l'obstacle), sens inclus ;
 * - `blocked` : première case refusée sur laquelle le doigt est passé
 *   (bloc, machine, hors grille ramené au bord), ou null.
 */
export interface BeltPreview {
  cells: BeltCell[];
  blocked: TileCoord | null;
}

// ---------------------------------------------------------------------------
// Outil de construction — état d'interface, HORS WorldState, jamais une commande
// ---------------------------------------------------------------------------

/**
 * Outil choisi dans la barre d'outils (src/ui) et appliqué au tap (src/input).
 * - 'block'    : case vide → placeTile ; case TILE_BLOCK → removeTile ;
 *                autre (machine, tapis) → rien.
 * - 'machine'  : case vide → placeMachine(machine, dir) ; occupée → rien.
 * - 'belt'     : (F1.2) tap sur case vide → placeBelts([{x, y, dir}]) ;
 *                tap sur un tapis → placeBelts([{x, y, (sens actuel + 1) % 4}])
 *                (rotation horaire) ; tap sur bloc/machine → rien.
 *                Glissé à un doigt / bouton gauche → tracé, UNE commande
 *                placeBelts au relâcher (voir f1.2-tapis.md, « Geste de tracé »).
 *                `dir` sert à la pose d'une case isolée.
 * - 'demolish' : case occupée (bloc, machine ou tapis) → removeTile ; vide → rien.
 */
export type BuildTool =
  | { kind: 'block' }
  | { kind: 'machine'; machine: MachineId; dir: Direction }
  | { kind: 'belt'; dir: Direction }
  | { kind: 'demolish' };

// ---------------------------------------------------------------------------
// État du monde
// ---------------------------------------------------------------------------

/**
 * État complet et sérialisable du monde. Doit rester du JSON pur
 * (pas de classes, pas de Map/Set, pas de TypedArray, pas de références au
 * rendu) : `JSON.parse(JSON.stringify(world))` doit redonner un monde égal.
 */
export interface ResearchState {
  /** Recherches terminées, dans l'ordre de `GameData.research` (0 = aucune). */
  done: number;
  /**
   * Objets déjà livrés pour la recherche en cours (`research[done]`), même forme
   * canonique que les tampons. Vidé quand elle se termine.
   */
  delivered: ItemStack[];
}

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
   * valeur vue pour savoir s'il doit resynchroniser tuiles, machines et
   * segments de tapis ; il ne l'écrit jamais. N.B. : `step` remplit les
   * tampons et déplace les objets sur les tapis SANS changer `revision`.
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
  /**
   * Sens des tapis (F1.2), tableau plat de longueur width · height, même index
   * que `tiles`. Si tiles[i] = TILE_BELT : beltDirs[i] ∈ {0, 1, 2, 3} ;
   * sinon beltDirs[i] = 0 (forme canonique).
   */
  beltDirs: number[];
  /**
   * Segments de tapis (F1.2) : décomposition canonique de la géométrie
   * (tiles + beltDirs + sorties des machines), triés par `tiles[0]` strictement
   * croissant. Recalculés uniquement par `applyCommand` ; `step` ne fait que
   * déplacer les objets (items, gaps, tailGap).
   */
  belts: BeltSegment[];
  /** Avancement de la recherche (F1.4), partagé entre tous les labos. Modifié par `step`. */
  research: ResearchState;
}

// ---------------------------------------------------------------------------
// Sauvegarde (F1.5)
// ---------------------------------------------------------------------------

/** Version du format de sauvegarde. +1 à tout changement de `WorldState` qui rend les anciennes illisibles. */
export const SAVE_VERSION = 1;

/** Partie sauvegardée (JSON pur). `GameData` n'en fait pas partie : les données viennent du build. */
export interface SaveFile {
  version: number;
  world: WorldState;
  /** État de vue, restauré au chargement ; null s'il est absent ou invalide. */
  camera: Camera | null;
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
 * Démolit ce qui occupe la case (x, y) : tuile TILE_BLOCK, machine (retirée de
 * `machines`, tampon perdu) ou tapis (F1.2 : beltDirs[i] = 0, les objets
 * situés sur CETTE case sont perdus, les autres restent sur les segments
 * recalculés). La case redevient TILE_EMPTY ; le gisement éventuel reste.
 * Démolir une machine ou un tapis recalcule `belts`.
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
 *   1 bis. 'locked'       : (F1.4) machine débloquée par une recherche non terminée ;
 *   2. 'invalidDirection' : `dir` ∉ {0, 1, 2, 3} ;
 *   3. 'invalidCoord'     : x ou y non entier ;
 *   4. 'outOfBounds'      : hors grille ;
 *   5. 'occupied'         : case non vide ;
 *   6. 'noDeposit'        : extracteur sur une case sans gisement ;
 *   7. 'wrongDeposit'     : gisement dont la ressource ∉ `extracts` de la machine.
 * Une machine à recette (F1.3) se pose sur toute case vide, gisement ou non.
 * Si acceptée : tiles[i] = TILE_MACHINE, ajout en fin de `machines` de
 * { id: nextEntityId, machine, x, y, dir, progress: 0, buffer: [], input: [],
 * recipe: null },
 * nextEntityId += 1, revision += 1, puis `belts` recalculé (F1.2 : la sortie
 * de la machine peut couper un segment).
 */
export interface PlaceMachineCommand {
  type: 'placeMachine';
  machine: MachineId;
  x: number;
  y: number;
  dir: Direction;
}

/**
 * Pose (ou réoriente) un lot de tapis, TOUT OU RIEN (F1.2). Un tracé glissé
 * = une seule commande. Les cases n'ont pas à être contiguës (blueprints).
 * Validation, cellule par cellule dans l'ordre du tableau, chaque cellule
 * passant tous ses contrôles avant la suivante ; la première faute gagne :
 *   0. 'emptyPath'        : `cells` absent, pas un tableau, ou vide ;
 *   1. 'invalidDirection' : dir ∉ {0, 1, 2, 3} ;
 *   2. 'invalidCoord'     : x ou y non entier ;
 *   3. 'outOfBounds'      : hors grille ;
 *   4. 'duplicateCell'    : case déjà présente plus tôt dans `cells` ;
 *   5. 'occupied'         : case ni vide ni tapis (bloc, machine).
 * Si acceptée : pour chaque cellule, tiles[i] = TILE_BELT, beltDirs[i] = dir
 * (une case déjà tapis est réorientée, ses objets restent à la même position
 * dans la case). Si au moins une case a changé : revision += 1 et `belts`
 * recalculé ; sinon acceptée sans effet (revision inchangée).
 * Un tapis peut être posé sur un gisement.
 */
export interface PlaceBeltsCommand {
  type: 'placeBelts';
  cells: BeltCell[];
}

/**
 * Union discriminée (champ `type`) de toutes les actions du joueur.
 * Toute modification du monde passe par une commande.
 */
export type Command =
  | NoopCommand
  | PlaceTileCommand
  | RemoveTileCommand
  | PlaceMachineCommand
  | PlaceBeltsCommand;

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
  | 'wrongDeposit'
  // F1.2
  | 'emptyPath'
  | 'duplicateCell'
  // F1.4
  | 'locked';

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
//   data/recipes.json            RecipeDef[]            (contenu, F1.3)
//   data/balance/machines.json   MachineBalanceTable    (economie)
//   data/balance/worldgen.json   WorldGenDef            (economie)
//   data/balance/belts.json      BeltBalance            (economie, F1.2)
//   data/research.json           ResearchDef[]        (contenu, F1.4)
//   data/balance/research.json   ResearchBalanceTable (economie, F1.4)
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

/** data/recipes.json (F1.3). */
export interface RecipeDef {
  id: RecipeId;
  /** Machine (kind 'crafter') capable d'exécuter la recette. */
  machine: MachineId;
  /** Intrants : non vide, au plus une pile par objet. */
  inputs: ItemStack[];
  /** Extrants : non vide, au plus une pile par objet. */
  outputs: ItemStack[];
  /**
   * Durée en secondes, 0 < durationS ≤ 10, multiple de 1 / TICK_RATE (la
   * simulation la convertit en un nombre entier de ticks).
   */
  durationS: number;
}

/**
 * data/research.json (F1.4). Les recherches se font une à une, dans l'ordre du
 * fichier. Un labo (kind 'lab') nourri par tapis n'accepte que les objets encore
 * demandés par la recherche en cours et les consomme aussitôt.
 */
export interface ResearchDef {
  id: ResearchId;
  /** Nom affiché (français). */
  name: string;
  /** Machines débloquées à la fin (peut être vide). Jamais un labo. */
  unlocks: MachineId[];
}

/** data/balance/research.json : objets à livrer, clé = ResearchId. */
export type ResearchBalanceTable = Record<ResearchId, ItemStack[]>;

/**
 * Famille de machine : extracteur (F1.1), machine à recette (F1.3) ou labo
 * (F1.4 : sans sortie ni tampon, `dir` sans effet).
 */
export type MachineKind = 'extractor' | 'crafter' | 'lab';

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
   * Extracteur (obligatoire, interdit sinon) : débit en objets/minute, entier
   * 1 ≤ ratePerMin ≤ TICKS_PER_MINUTE (au plus 1 objet par tick).
   */
  ratePerMin?: number;
  /**
   * Capacité du tampon de sortie (somme des objets), entier ≥ 1. Machine à
   * recette : ≥ somme des extrants de chacune de ses recettes. Labo : entrée
   * `{}` dans le JSON, 0 une fois validée.
   */
  bufferCapacity: number;
  /**
   * Machine à recette (F1.3, obligatoire, interdit sinon) : objets au plus par
   * pile du tampon d'entrée, entier ≥ quantité de chaque intrant de ses recettes.
   */
  inputCapacity?: number;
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

/**
 * data/balance/belts.json : réglages des tapis (F1.2), en unités de tapis
 * (BELT_UNITS_PER_TILE par case). Un seul type de tapis en phase 1.
 * Débit max d'un tapis saturé : 1 objet tous les ceil(spacing / speed) ticks,
 * soit TICKS_PER_MINUTE / ceil(spacing / speed) objets/min (exact si
 * spacing est un multiple de speed).
 */
export interface BeltBalance {
  /** Avance par tick, entier 1 ≤ speed ≤ BELT_UNITS_PER_TILE. */
  speed: number;
  /**
   * Distance minimale entre deux objets consécutifs, entier
   * 1 ≤ spacing ≤ BELT_UNITS_PER_TILE (BELT_UNITS_PER_TILE / spacing objets
   * par case au plus).
   */
  spacing: number;
}

/** Équilibrage regroupé. */
export interface BalanceDef {
  machines: MachineBalanceTable;
  worldgen: WorldGenDef;
  /** F1.2 */
  belts: BeltBalance;
  /** F1.4 */
  research: ResearchBalanceTable;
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
  /** F1.3 */
  recipes: RecipeDef[];
  /** F1.4, dans l'ordre de progression. */
  research: ResearchDef[];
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
  /** data/recipes.json (F1.3) */
  recipes: unknown;
  /** data/balance/machines.json */
  machineBalance: unknown;
  /** data/balance/worldgen.json */
  worldgen: unknown;
  /** data/balance/belts.json (F1.2) */
  beltBalance: unknown;
  /** data/research.json (F1.4) */
  research: unknown;
  /** data/balance/research.json (F1.4) */
  researchBalance: unknown;
}
