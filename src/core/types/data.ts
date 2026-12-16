/** Contrat partagé — schéma des données (data/*.json). Voir ./index.ts. */
import type { MapData } from './map';
import type { TutorialDef } from './tutorial';
import type { QuestsDef } from './quests';
import type { TresorsDef } from './tresors';
import type { EvenementsDef } from './evenements';
import type { GemmesDef } from './gemmes';
import type { CharacterDef, CrewBalance } from './equipage';
import type { BoxBalance, BoxTierDef } from './boites';
import type { EraId, ItemId, MachineId, RecipeId, ResearchId, ResourceId } from './base';
import type { IslandDef, WreckDef, PieceDef, ConvoyDef, MerchantDef, PassageDef, ProjectDef, RepereDef, TrouvailleDef, TrouvailleBalance } from './island';

// ---------------------------------------------------------------------------
// Schéma des données (data/*.json)
// ---------------------------------------------------------------------------
//
// Identifiants : ASCII minuscule, chiffres et tirets (/^[a-z0-9]+(-[a-z0-9]+)*$/),
// uniques dans leur fichier. Couleurs : "#rrggbb" (placeholder d'affichage).
// Fichiers (F1.1) :
//   data/eras.json               EraDef[]               (contenu)
//   data/items.json              ItemDef[]              (contenu)
//   data/discovery.json          Record<ItemId, string[]> (contenu, fiches découverte)
//   data/resources.json          ResourceDef[]          (contenu)
//   data/machines.json           MachineDef[]           (contenu)
//   data/recipes.json            RecipeDef[]            (contenu, F1.3)
//   data/balance/machines.json   MachineBalanceTable    (economie)
//   data/balance/worldgen.json   WorldGenDef            (economie)
//   data/balance/belts.json      BeltBalance            (economie, F1.2)
//   data/research.json           ResearchDef[]        (contenu, F1.4)
//   data/balance/research.json   ResearchBalanceTable (economie, F1.4)
//   data/balance/market.json     MarketBalance        (economie, F2.1)
//   data/balance/energy.json     EnergyBalance        (economie, F2.2)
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
  /** Symbole de l'objet (icône de recette). */
  emoji?: string;
  /** Fiche découverte : 3-4 lignes (procédé réel, usage, date clé). Vient de data/discovery.json. Affichée en phase 2. */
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
  /** Vrai : gisement posé seulement par la carte Tiled (data/carte.json), jamais tiré. */
  carte?: boolean;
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
  /** Recherche qui débloque la recette. Absente : disponible avec la machine. */
  research?: ResearchId;
}

/**
 * Branches de l'arbre des compétences, de gauche à droite : Production au centre
 * pour que ses liens vers les deux autres ne traversent aucun nœud.
 */
export const RESEARCH_BRANCHES = ['commerce', 'production', 'energie'] as const;
export type ResearchBranch = (typeof RESEARCH_BRANCHES)[number];

/**
 * data/research.json (F1.4, arbre F2) : un nœud par recherche. Le joueur choisit
 * (commande `selectResearch`) celle que les labos alimentent, parmi celles dont
 * tous les prérequis sont acquis. Un labo (kind 'lab') nourri par tapis n'accepte
 * que les objets encore demandés par elle et les consomme aussitôt.
 */
export interface ResearchDef {
  id: ResearchId;
  /** Nom affiché (français). */
  name: string;
  /** Machines débloquées à la fin (peut être vide). Jamais un labo. */
  unlocks: MachineId[];
  branch: ResearchBranch;
  /** Symbole affiché sur le nœud (emoji). */
  symbol: string;
  /** Recherches à acquérir avant de pouvoir choisir celle-ci ; sans cycle. */
  requires: ResearchId[];
  /** F2.3 : niveau de machine (≥ 2) autorisé à la fin, pour toutes les machines. */
  unlocksLevel?: number;
  /** Cachée dans l'arbre tant que son repère (data/reperes.json) n'est pas visité. */
  requiertRepere?: boolean;
}

/** data/balance/research.json : objets à livrer, clé = ResearchId. */
export type ResearchBalanceTable = Record<ResearchId, ItemStack[]>;

/**
 * Famille de machine : extracteur (F1.1), machine à recette (F1.3), labo
 * (F1.4 : sans sortie ni tampon, `dir` sans effet) ou comptoir de vente
 * (F2.1 : comme le labo, sans sortie ni tampon ; nourri par tapis, il accepte
 * tout objet ayant une valeur et le vend aussitôt au cours du moment) ou
 * générateur électrique (F2.2 : sans sortie ni tampon de sortie, nourri par
 * tapis en combustible ; voir `EnergyBalance` et src/sim/energy.ts) ou
 * stockage (entrée par l'arrière, sortie devant ; garde jusqu'à
 * `bufferCapacity` objets dans `buffer`).
 */
export type MachineKind = 'extractor' | 'crafter' | 'lab' | 'seller' | 'generator' | 'storage';

export interface MachineDef {
  id: MachineId;
  /** Nom affiché (français). */
  name: string;
  era: EraId;
  /** Famille (F1.1). */
  kind: MachineKind;
  /** Symbole placeholder. */
  emoji?: string;
  /** Côté de l'emprise carrée en cases (1..MAX_MACHINE_SIZE). Absent = 1. */
  size?: number;
  /**
   * Extracteur : ressources de gisement sur lesquelles il peut être posé
   * (non vide pour kind 'extractor').
   */
  extracts?: ResourceId[];
  /** Générateur : produit en continu sans combustible (eau, vent, soleil). */
  renewable?: boolean;
  /** Générateur à combustible : combustibles acceptés (absent : tous ceux d'`EnergyBalance`). */
  fuels?: ItemId[];
  /** Vrai : se pose seulement sur une case voisine (côté) d'une case d'eau. */
  nearWater?: boolean;
  /** Ne se pose que sur une source chaude. */
  onGeyser?: boolean;
  /**
   * Couleur "#rrggbb" du corps de la machine ; pour un générateur, aussi celle
   * de son réseau dans la vue énergie.
   */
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
/** Pièces rares demandées, clé = PieceId (data/pieces.json). */
export type PieceCost = Record<string, number>;

/** Agrandissement d'un stockage, sans limite de niveau. */
export interface StorageExpansion {
  /** Prix du premier agrandissement, en or. */
  cost: number;
  /** Multiplicateur du prix à chaque agrandissement. */
  costFactor: number;
  /** Objets de capacité ajoutés par agrandissement. */
  capacity: number;
  /** Pièces rares du premier agrandissement, multipliées comme l'or. */
  pieces?: PieceCost;
}

export interface MachineBalance {
  /** Extracteur seulement : chance de pièce rare par objet extrait, dans [0, 1]. */
  tauxPiece?: number;
  /** Stockage seulement : agrandissements payés en or. */
  expand?: StorageExpansion;
  /** Prix de pose en or, entier ≥ 0. Absent : gratuit. */
  cost?: number;
  /**
   * Extracteur (obligatoire, interdit sinon) : débit en objets/minute, entier
   * 1 ≤ ratePerMin ≤ TICKS_PER_MINUTE (au plus 1 objet par tick).
   */
  ratePerMin?: number;
  /**
   * Capacité du tampon de sortie (somme des objets), entier ≥ 1. Machine à
   * recette : ≥ somme des extrants de chacune de ses recettes. Labo, comptoir
   * (F2.1) et générateur (F2.2) : absente du JSON, 0 une fois validée.
   */
  bufferCapacity: number;
  /**
   * Machine à recette (F1.3, obligatoire) : objets au plus par pile du tampon
   * d'entrée, entier ≥ quantité de chaque intrant de ses recettes.
   * Générateur (F2.2, obligatoire) : combustibles au plus par pile, entier ≥ 1.
   * Interdit sinon.
   */
  inputCapacity?: number;
  /** Machine à recette : tampon par ingrédient = quantité requise × inputCycles. */
  inputCycles?: number;
  /**
   * F2.2 — extracteur ou machine à recette ÉLECTRIQUE : puissance demandée
   * quand elle travaille, en kW, entier ≥ 1. Absent : machine artisanale,
   * sans énergie (les machines de la phase 1 n'en ont pas). Interdit sinon.
   */
  powerKw?: number;
  /**
   * F2.3 — extracteur ou machine à recette : niveaux 2, 3… dans l'ordre
   * (`levels[0]` = niveau 2). Absent : machine non améliorable.
   */
  levels?: MachineLevel[];
  /** F2.2 — générateur (obligatoire, interdit sinon) : puissance fournie à pleine charge, kW, entier ≥ 1. */
  outputKw?: number;
}

/** F2.3 — un niveau d'amélioration d'une machine. */
export interface MachineLevel {
  /** Multiplicateur du débit par rapport au niveau 1 (entier ≥ 2, croissant). */
  speed: number;
  /** Prix du passage à ce niveau depuis le précédent, en or (entier ≥ 1, croissant). */
  cost: number;
  /** Pièces rares du passage à ce niveau, en plus de l'or. */
  pieces?: PieceCost;
  /** Puissance demandée à ce niveau quand elle travaille, kW (entier, croissant). */
  powerKw: number;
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
  /** Absent : aucune rivière. */
  river?: RiverGenDef;
}

/**
 * Rivières (cartes naturelles) : bandes d'eau courtes et contournables, tirées
 * par bloc avec un générateur à part (lacs et décor inchangés). Elles
 * recouvrent le décor, jamais un gisement.
 */
export interface RiverGenDef {
  /** Rivières par bloc. */
  perChunk: number;
  /** Longueur en cases, 1 ≤ minLength ≤ maxLength. */
  minLength: number;
  maxLength: number;
  /** Bloc central : distance entre le centre de la carte et la rivière de départ. */
  startDistance: number;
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
  /**
   * Gisements ajoutés après coup (cartes naturelles) : tirés à part, sur les
   * seules cases libres, pour ne pas déplacer le terrain des parties en cours.
   */
  ores?: DepositGenDef[];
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
  /** Nombre maximal de cases sous terre d'un tapis souterrain, entier ≥ 1. */
  tunnelMaxHidden: number;
}

/**
 * data/balance/market.json (F2.1) : valeur des objets et cours boursier fictif.
 * Pourcentages et pour-mille entiers ; l'or est toujours un entier.
 *
 * Valeur de base (`GameData.itemValues`, calculée par `buildGameData`) :
 * - objet brut (clé de `rawValues`) : sa valeur ;
 * - objet fabriqué : 1re recette (ordre de data/recipes.json) qui le produit,
 *   V = Σ (valeur × quantité des intrants) × transformBonusPct / 100, répartie
 *   sur les extrants : chaque objet produit vaut max(1, arrondi(V / Σ quantités
 *   des extrants)) (arrondi au plus proche, demi vers le haut, en entiers).
 * Tout objet doit avoir une valeur ; un cycle de recettes est refusé.
 *
 * Cours d'un objet découvert (`ItemQuote`, src/core/types/world.ts) : voir
 * src/sim/market.ts.
 */
export interface MarketBalance {
  /** Valeur des objets bruts (or, entier ≥ 1), clé = ItemId. */
  rawValues: Record<ItemId, number>;
  /** Bonus de transformation, en % (entier ≥ 100 : transformer n'appauvrit pas). */
  transformBonusPct: number;
  /** Période de cotation en secondes (entier ≥ 1). */
  quoteIntervalS: number;
  /** Pas maximal de la marche aléatoire par cotation, en ‰ (entier ≥ 0). */
  volatilityPermille: number;
  /** Rappel vers 1000 ‰ par cotation, en % de l'écart (entier 0..100). */
  reversionPct: number;
  /** Bornes du cours effectif, en ‰ de la valeur de base (1 ≤ min ≤ 1000 ≤ max). */
  minPermille: number;
  maxPermille: number;
  /** Saturation ajoutée par objet vendu, en ‰ (entier ≥ 0). */
  saturationPerSalePermille: number;
  /** Saturation maximale, en ‰ (entier 0..999). */
  maxSaturationPermille: number;
  /** Part de la saturation résorbée à chaque cotation, en % (entier 1..100, arrondi au-dessus). */
  saturationRecoveryPct: number;
  /** Nombre de cours gardés pour les courbes (entier ≥ 2). */
  historyLength: number;
}

/**
 * data/balance/energy.json (F2.2). Combustibles des générateurs.
 * Énergie d'un combustible dans un générateur = burnS · TICK_RATE · outputKw
 * (kW·tick) : la durée de combustion vaut à pleine charge ; à charge partielle
 * il dure plus longtemps, et rien ne brûle sans demande.
 */
export interface EnergyBalance {
  /**
   * Combustibles acceptés par les générateurs : durée de combustion à pleine
   * charge en secondes, 0 < burnS ≤ 600, multiple de 1 / TICK_RATE. Clé = ItemId.
   */
  fuels: Record<ItemId, number>;
}

/** data/balance/economy.json : or. */
export interface EconomyBalance {
  /** Capital d'une partie neuve, reçu aussi une fois par les parties d'avant l'or payant (entier ≥ 0). */
  startingGold: number;
  /** Prix d'une case de câble (entier ≥ 0) ; le retrait en rembourse la moitié. */
  cableCost: number;
}

/** Équilibrage regroupé. */
export interface BalanceDef {
  machines: MachineBalanceTable;
  worldgen: WorldGenDef;
  /** F1.2 */
  belts: BeltBalance;
  /** F1.4 */
  research: ResearchBalanceTable;
  /** F2.1 */
  market: MarketBalance;
  /** F2.2 */
  energy: EnergyBalance;
  economy: EconomyBalance;
  orders?: OrderBalance;
  news?: NewsBalance;
}

/**
 * Données de jeu validées, passées en paramètre à la simulation, au rendu et à
 * l'interface. Lecture seule partout ; ne fait PAS partie de WorldState.
 */
/**
 * Palier d'avancement : s'applique dès `research` recherches terminées. Liste
 * croissante, le premier palier à 0.
 */
export interface ProgressTier {
  research: number;
}

/** data/balance/orders.json : commandes clients. */
export interface OrderBalance {
  firstDelayS: number;
  cooldownS: number;
  durationS: number;
  /** Prime, en % de la valeur de base des objets demandés. */
  rewardPct: number;
  /** Bonus de prime par commande honorée d'affilée, en %. */
  streakPct: number;
  /** Série au-delà de laquelle le bonus ne monte plus. */
  maxStreak: number;
  /** Noms des clients. */
  clients: string[];
  /** Offres proposées en même temps : multiplicateurs en % de la quantité et de la prime. */
  choices: Array<{ name: string; quantityPct: number; rewardPct: number }>;
  tiers: Array<ProgressTier & { quantityPct: number; rewardPct: number }>;
  /** Objets demandables → quantité ; proposés une fois découverts. */
  quantities: Record<ItemId, number>;
}

/** data/balance/news.json : nouvelles du marché, qui font monter un prix un moment. */
export interface NewsBalance {
  firstDelayS: number;
  /** Attente entre la fin d'une nouvelle et la suivante. */
  intervalS: number;
  durationS: number;
  tiers: Array<ProgressTier & { bonusPct: number }>;
  events: Array<{ title: string; items: ItemId[] }>;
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
  /** F1.4 : nœuds de l'arbre, dans l'ordre du fichier (ordre d'affichage). */
  research: ResearchDef[];
  balance: BalanceDef;
  /**
   * F2.1 : valeur de base de chaque objet (or, entier ≥ 1), clé = ItemId.
   * Calculée par `buildGameData` depuis `balance.market` et les recettes,
   * jamais écrite dans les fichiers.
   */
  itemValues: Record<ItemId, number>;
  /** data/pieces.json : pièces rares (facultatif). */
  pieces?: PieceDef[];
  /** data/ile.json : carte de l'île (facultatif). */
  island?: IslandDef;
  /** data/epaves.json (facultatif). */
  epaves?: WreckDef[];
  /** data/reperes.json (facultatif). */
  reperes?: RepereDef[];
  /** data/trouvailles.json et data/balance/trouvailles.json (facultatifs). */
  trouvailles?: TrouvailleDef[];
  trouvaillesBalance?: TrouvailleBalance;
  /** data/projets.json (facultatif). */
  projets?: ProjectDef[];
  /** data/quetes.json (facultatif). */
  quetes?: QuestsDef;
  /** data/tresors.json (facultatif). */
  tresors?: TresorsDef;
  /** data/evenements.json (facultatif). */
  evenements?: EvenementsDef;
  /** data/gemmes.json et data/balance/gemmes.json : mine de la grotte (facultatif). */
  gemmes?: GemmesDef;
  /** data/peche.json et data/balance/peche.json : port de pêche du mini port (facultatif). */
  peche?: GemmesDef;
  /** data/personnages.json (facultatif). */
  personnages?: CharacterDef[];
  /** data/balance/equipage.json (facultatif, avec les personnages). */
  equipage?: CrewBalance;
  /** data/boites.json (paliers, facultatif, avec l'équilibrage). */
  boites?: BoxTierDef[];
  /** data/balance/boites.json (facultatif, avec les paliers). */
  boitesBalance?: BoxBalance;
  /** Îlot du naufrage : présent seulement dans les données du tutoriel. */
  tutoriel?: TutorialDef;
  /** data/passages.json (facultatif, grande île seulement). */
  passages?: PassageDef[];
  convois?: ConvoyDef[];
  marchand?: MerchantDef;
  /** Carte : archipel généré de data/ile.json, ou carte Tiled (îlot du tutoriel). */
  map?: MapData;
}

/**
 * Contenu brut des fichiers JSON, tel qu'importé par src/main.ts (ou les
 * tests), avant validation par `buildGameData` (src/sim/data.ts).
 */
export interface GameDataFiles {
  /** Carte Tiled, data/carte.json et silhouettes (facultatif, voir src/sim/map.ts). */
  map?: { tmj: unknown; def: unknown; silhouettes: unknown };
  /** data/carte.json : terrains de l'archipel généré (sans `map`, voir src/sim/archipelago.ts). */
  carte?: unknown;
  /** data/balance/ile.json : coût de défrichage par île. */
  islandBalance?: unknown;
  eras: unknown;
  items: unknown;
  /** data/discovery.json : fiches découverte par id d'objet (facultatif). */
  discovery?: unknown;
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
  /** data/balance/market.json (F2.1) */
  marketBalance: unknown;
  /** data/balance/energy.json (F2.2) */
  energyBalance: unknown;
  /** data/balance/economy.json */
  economy: unknown;
  /** data/balance/orders.json (facultatif). */
  orders?: unknown;
  /** data/balance/news.json (facultatif). */
  news?: unknown;
  /** data/pieces.json (facultatif). */
  pieces?: unknown;
  /** data/ile.json (facultatif). */
  island?: unknown;
  /** data/epaves.json (facultatif). */
  epaves?: unknown;
  /** data/reperes.json (facultatif). */
  reperes?: unknown;
  trouvailles?: unknown;
  trouvaillesBalance?: unknown;
  projets?: unknown;
  quetes?: unknown;
  tresors?: unknown;
  evenements?: unknown;
  /** data/gemmes.json et data/balance/gemmes.json (facultatifs, ensemble). */
  gemmes?: unknown;
  gemmesBalance?: unknown;
  /** data/peche.json et data/balance/peche.json (facultatifs, ensemble). */
  peche?: unknown;
  pecheBalance?: unknown;
  /** data/personnages.json et data/balance/equipage.json (facultatifs, ensemble). */
  personnages?: unknown;
  equipageBalance?: unknown;
  /** data/boites.json et data/balance/boites.json (facultatifs, ensemble). */
  boites?: unknown;
  boitesBalance?: unknown;
  /** data/passages.json (facultatif). */
  passages?: unknown;
  convois?: unknown;
  marchand?: unknown;
}
