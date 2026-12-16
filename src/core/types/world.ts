/** Contrat partagé — état du monde. Voir ./index.ts. */
import type { ConvoyState, Decouverte, MerchantState, ProjectState, VisitorState } from './island';
import type { EntityId, ItemId, MachineId, ResearchId, ResourceId } from './base';
import type { BeltSegment } from './belts';
import type { ItemStack } from './data';
import type { CellMap, GridSize } from './grid';
import type { IslandState } from './island';
import type { TutorialState } from './tutorial';
import type { QuestState } from './quests';
import type { TresorsState } from './tresors';
import type { EvenementsState } from './evenements';
import type { GemState } from './gemmes';
import type { CrewState } from './equipage';
import type { BoxState } from './boites';
import type { MachineState } from './machines';

// ---------------------------------------------------------------------------
// État du monde
// ---------------------------------------------------------------------------

export interface ResearchState {
  /** Recherches acquises, dans l'ordre où elles ont été terminées. */
  done: ResearchId[];
  /** Recherche que les labos alimentent ; null : aucune (ils n'acceptent rien). */
  active: ResearchId | null;
  /**
   * Objets déjà livrés, par recherche entamée et pas terminée (même forme
   * canonique que les tampons) : conservés quand on change de recherche.
   */
  progress: Record<ResearchId, ItemStack[]>;
}

/**
 * Cours d'un objet découvert (F2.1). Règles : src/sim/market.ts et
 * `MarketBalance` (src/core/types/data.ts).
 */
export interface ItemQuote {
  /** Cours de fond, en ‰ de la valeur de base : marche aléatoire rappelée vers 1000, bornée. */
  trend: number;
  /** Saturation en ‰ (0..maxSaturationPermille) : monte à chaque vente, se résorbe à chaque cotation. */
  saturation: number;
  /**
   * Prix de vente actuel d'un objet, en or (entier ≥ 1) :
   * max(1, ⌊valeur × clamp(⌊trend × (1000 − saturation) / 1000⌋, min, max) / 1000⌋).
   * Recalculé à chaque cotation et à chaque vente.
   */
  price: number;
  /** Prix aux dernières cotations, du plus ancien au plus récent (≤ historyLength). */
  history: number[];
}

/** Marché (F2.1), partagé par tous les comptoirs. */
export interface MarketState {
  /**
   * État du générateur pseudo-aléatoire des cours (entier 32 bits non signé),
   * dérivé de `seed` à la création ; avance d'un cran par objet coté.
   */
  rng: number;
  /**
   * Cours des objets découverts, clé = ItemId. Un objet est découvert la
   * première fois qu'une machine le pose sur un tapis ou qu'il est vendu.
   * Parcouru dans l'ordre de `GameData.items` (déterminisme).
   */
  quotes: Record<ItemId, ItemQuote>;
}

/**
 * Un réseau = une composante connexe (voisins par les côtés) de cases câblées.
 * Dérivé de `cables` et `machines`, jamais sauvegardé. Une machine est reliée
 * si sa case porte un câble.
 */
export interface PowerNetwork {
  /** Type de source du réseau (une seule sorte par réseau) ; null : aucune source. */
  source: MachineId | null;
  /** Cases câblées (index de grille). */
  cells: readonly number[];
  /** Bilan du dernier tick, kW, comme `PowerState`. */
  capacityKw: number;
  demandKw: number;
  suppliedKw: number;
}

/** Lecture des réseaux d'un monde, fournie au rendu et à l'interface. */
export interface PowerQuery {
  /** Réseaux, par plus petite case croissante. */
  networks(): readonly PowerNetwork[];
  /** Réseau du câble sous la case (x, y), ou null. */
  networkAt(x: number, y: number): PowerNetwork | null;
}

/**
 * Bilan électrique global du dernier tick, en kW : somme des réseaux, la
 * demande comptant aussi les machines non reliées. Écrit par `step`, lu par
 * l'interface.
 */
export interface PowerState {
  /** Production disponible P (voir POWER_SCALE, src/core/types/machines.ts). */
  capacityKw: number;
  /** Demande D des machines électriques qui travailleraient. */
  demandKw: number;
  /** Puissance fournie S = min(D, P). */
  suppliedKw: number;
}

/**
 * Réglages du mode admin (`?admin`). Présent seulement dans un monde créé en
 * mode admin : sans lui, les commandes `admin…` sont refusées ('adminDisabled').
 */
export interface AdminState {
  /** Tous les outils sont considérés en stock. Absent : non. */
  tools?: boolean;
  /** Les machines électriques sont toujours alimentées, sans combustible. */
  unlimitedPower: boolean;
}

/**
 * État complet et sérialisable du monde. Doit rester du JSON pur
 * (pas de classes, pas de Map/Set, pas de TypedArray, pas de références au
 * rendu) : `JSON.parse(JSON.stringify(world))` doit redonner un monde égal.
 */
/** Cumul d'objets fabriqués et utilisés par les machines (panneau de débit). */
export interface FlowStats {
  made: Record<ItemId, number>;
  used: Record<ItemId, number>;
  /** Or gagné depuis le début (ventes et primes). */
  earned?: number;
}

/** Commande d'un client : livrer `count` objets au comptoir avant l'échéance. */
export interface CustomerOrder {
  /** Nom du client. */
  client: string;
  /** Nom de la taille d'offre (« Petite »…). */
  size: string;
  item: ItemId;
  count: number;
  /** Prime versée en or à la livraison complète, en plus des ventes. */
  reward: number;
  delivered: number;
  /** Tick limite ; 0 tant que la commande n'est pas acceptée. */
  deadline: number;
}

export interface OrderState {
  /** Générateur des propositions (entier 32 bits non signé). */
  rng: number;
  /** Tick à partir duquel une nouvelle proposition peut arriver. */
  nextTick: number;
  /** Offres au choix ; vide tant qu'une commande est en cours. */
  offers: CustomerOrder[];
  active: CustomerOrder | null;
  /** Commandes honorées depuis le début. */
  completed: number;
  /** Commandes honorées d'affilée. */
  streak: number;
}

/** Nouvelle du marché en cours : le prix de `item` est majoré jusqu'à `endTick`. */
export interface MarketNews {
  title: string;
  item: ItemId;
  bonusPct: number;
  endTick: number;
}

export interface NewsState {
  /** Générateur des nouvelles (entier 32 bits non signé). */
  rng: number;
  /** Tick à partir duquel la prochaine peut tomber. */
  nextTick: number;
  current: MarketNews | null;
}

export interface WorldState {
  /** Commandes clients ; absent tant qu'aucun comptoir n'a été posé. */
  orders?: OrderState;
  /** Nouvelles du marché ; absent au début de partie. */
  news?: NewsState;
  /** Absent tant que rien n'a été produit. */
  stats?: FlowStats;
  /** Objets rendus par un changement de recette : comptent comme du stock. */
  reserve?: Record<ItemId, number>;
  /** Pièces rares possédées, clé = PieceId (data/pieces.json). Absent : aucune. */
  pieces?: Record<string, number>;
  /** État du générateur des pièces (entier 32 bits non signé). Absent avant le 1er tirage. */
  pieceRng?: number;
  /** Nombre de ticks écoulés depuis la création de la partie. */
  tick: number;
  /** Dimensions de la grille (F0.2). */
  grid: GridSize;
  /**
   * Cases de la grille (F0.3), tableau plat de longueur width · height,
   * index = y · width + x (voir section « Tuiles »). Modifié uniquement par
   * `applyCommand` dans src/sim/.
   */
  tiles: CellMap;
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
  deposits: CellMap;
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
  beltDirs: CellMap;
  /** Tapis spéciaux : index de case → BELT_SPLITTER, BELT_TUNNEL_IN ou _OUT. Absent : aucun. */
  beltKinds?: CellMap;
  /**
   * Filtres des splitters : case → [devant, droite, gauche], un objet ou null
   * (« le reste »). Un objet filtré ne part que par ses sorties ; les autres
   * par les sorties sans filtre.
   */
  splitFilters?: Record<number, Array<string | null>>;
  /** Souterrains : case d'entrée → case de sortie. */
  tunnels?: CellMap;
  /**
   * Segments de tapis (F1.2) : décomposition canonique de la géométrie
   * (tiles + beltDirs + sorties des machines), triés par `tiles[0]` strictement
   * croissant. Recalculés uniquement par `applyCommand` ; `step` ne fait que
   * déplacer les objets (items, gaps, tailGap).
   */
  belts: BeltSegment[];
  /** Avancement de la recherche (F1.4), partagé entre tous les labos. Modifié par `step`. */
  research: ResearchState;
  /**
   * Solde du joueur en or (F2.1), entier ≥ 0, unique monnaie. Crédité par les
   * ventes des comptoirs (`step`). Absent d'une sauvegarde F1.5 : 0.
   */
  gold: number;
  /** Marché (F2.1). Absent d'une sauvegarde F1.5 : marché neuf dérivé de `seed`. */
  market: MarketState;
  /**
   * Câbles souterrains : index de case → 1, stockage creux. Ils passent sous
   * tout et n'occupent pas la case. Absent d'une sauvegarde plus ancienne : {}.
   */
  cables: CellMap;
  /** Bilan électrique (F2.2). Absent d'une sauvegarde plus ancienne : tout à 0. */
  power: PowerState;
  /**
   * Terrain généré à la demande depuis `seed` (gisements + décor naturel).
   * Absent : `deposits` fait foi et il n'y a pas de décor.
   */
  natural?: boolean;
  /**
   * Carte naturelle : vrai quand `cleared` protège déjà les constructions des
   * rivières. Absent d'une sauvegarde d'avant les rivières : le chargement
   * ajoute à `cleared` toutes les cases occupées, puis met ce drapeau.
   */
  rivers?: boolean;
  /** Décor retiré par le joueur (index de case → 1). */
  cleared?: CellMap;
  /**
   * Vrai une fois le capital de départ reçu (partie neuve, ou commande
   * `claimStartingGold`). Absent : partie d'avant l'or payant.
   */
  grantedStartingGold?: boolean;
  /** Mode admin ; absent d'une partie normale. */
  admin?: AdminState;
  /**
   * Île en parcelles (ile.md, étape 4). Absent (bancs d'essai, petits mondes) :
   * toute la grille est constructible et il n'y a ni mer ni brouillard.
   */
  island?: IslandState;
  /**
   * Île : vrai quand `cleared` protège déjà les constructions des obstacles.
   * Absent d'une sauvegarde plus ancienne (traité comme les rivières).
   */
  obstacles?: boolean;
  /** Île : vrai quand `cleared` protège les constructions du contenu des parcelles spéciales. */
  contenus?: boolean;
  /** Île : vrai quand `cleared` protège les constructions des épaves (démontée = une case dans `cleared`). */
  epaves?: boolean;
  /** Trouvailles de collection obtenues (id → nombre). Absent : aucune. */
  trouvailles?: Record<string, number>;
  /** Première découverte de chaque trouvaille. */
  decouvertes?: Record<string, Decouverte>;
  /** Générateur des trouvailles d'extraction (absent : pas encore tiré). */
  trouvailleRng?: number;
  /** Île : repères visités (id → 1). Absent : sauvegarde d'avant les repères. */
  reperes?: Record<string, 1>;
  /** Île : vrai quand `cleared` protège les constructions de la cabane du naufragé. */
  maison?: boolean;
  /** Îlot du naufrage : étape en cours (absent hors tutoriel). */
  tutoriel?: TutorialState;
  /** Fragments du journal des Bâtisseurs trouvés (numéros). */
  journal?: number[];
  /** Quêtes : étapes, dialogues en attente, plans. Absent : aucune quête commencée. */
  quetes?: QuestState;
  /** Rumeurs, fragments de carte et caches. Absent : rien trouvé. */
  tresors?: TresorsState;
  /** Événements régionaux en cours et prochains. Absent : horloge pas encore reçue. */
  evenements?: EvenementsState;
  /** Socles d'exposition : index de case (TILE_BLOCK) → id de trouvaille. */
  socles?: Record<number, string>;
  /** Caisse des visiteurs de la maison. */
  visiteurs?: VisitorState;
  /** Projets de livraison entamés (id → livraisons). */
  projets?: Record<string, ProjectState>;
  /** Archipel : ponts ouverts (`de-vers` → 1). Absent : tous fermés. */
  ponts?: Record<string, 1>;
  /** Île : vrai quand `cleared` protège les constructions du fleuve. */
  fleuve?: boolean;
  /** Convoi au port ; absent avant la recherche « convois ». */
  convoi?: ConvoyState;
  /** Portée de repérage déjà appliquée (absent : 1). */
  portee?: number;
  /** Île : vrai quand `cleared` protège les constructions de la colline et des nouveaux repères. */
  lointain?: boolean;
  /** Camp nomade ; absent avant la première visite. */
  marchand?: MerchantState;
  /** Rabais achetés au marchand (machine → %), consommés à la pose. */
  rabais?: Record<string, number>;
  /** Unités extraites des cases à stock fini (index de case → nombre). */
  extrait?: CellMap;
  /** Cases à stock fini épuisées. */
  epuisees?: number;
  /** Ruines vidées (index de parcelle → 1). Absent : aucune. */
  ruines?: CellMap;
  /** Fragments de plan trouvés : réduction en % par recherche. Absent : aucun. */
  fragments?: Record<ResearchId, number>;
  /** Mine de gemmes de la grotte ; absent avant sa première horloge (anciennes sauvegardes : créé au besoin). */
  gemmes?: GemState;
  /** Port de pêche du mini port (même format que la mine) ; absent avant sa première horloge. */
  peche?: GemState;
  /** Équipage : personnages possédés et équipés. Absent : aucun (anciennes sauvegardes). */
  crew?: CrewState;
  /** Boîtes : inventaire, générateur, pitié, boîtes gratuites. Absent avant la première utilisation. */
  boites?: BoxState;
}

/** Petit monde non naturel : ses trois grilles sont des tableaux de longueur width · height. */
export interface DenseWorld extends WorldState {
  tiles: number[];
  deposits: number[];
  beltDirs: number[];
}
