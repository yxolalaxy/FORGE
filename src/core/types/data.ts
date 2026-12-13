/** Contrat partagé — schéma des données (data/*.json). Voir ./index.ts. */
import type { EraId, ItemId, MachineId, RecipeId, ResearchId, ResourceId } from './base';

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

/** Décor naturel, réglé par bloc de TERRAIN_CHUNK × TERRAIN_CHUNK cases. */
export interface NatureGenDef {
  /** Lacs par bloc et taille en cases. */
  lakes: number;
  lakeMinSize: number;
  lakeMaxSize: number;
  /** Cases de chaque petit décor par bloc. */
  bushes: number;
  flowers: number;
  rocks: number;
  stumps: number;
  trees: number;
  boulders: number;
  /** Rayon (distance de Chebyshev) laissé libre autour du centre de la carte. */
  clearRadius: number;
}

/** data/balance/worldgen.json : génération des gisements. */
export interface WorldGenDef {
  /** Décor des cartes naturelles (absent : aucun). */
  nature?: NatureGenDef;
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
