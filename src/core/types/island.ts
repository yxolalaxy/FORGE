/** Contrat partagé — île et pièces rares (data/pieces.json, data/ile.json ; voir ile.md). */
import type { EraId, ItemId, ResearchId, ResourceId } from './base';
import type { GameData } from './data';
import type { WorldState } from './world';

export type PieceId = string;

/** data/pieces.json : une pièce rare par ère. */
export interface PieceDef {
  id: PieceId;
  /** Nom affiché (français). */
  nom: string;
  ere: EraId;
  /** Symbole affiché (emoji). */
  icone: string;
}

/** Coût pour défricher une parcelle d'un anneau. */
export interface ClearingCost {
  objets: Record<ItemId, number>;
  pieces: Record<PieceId, number>;
  /** Objet outil requis en stock. */
  outil: ItemId;
  /** Vrai : un outil est consommé au défrichage (absent : il reste en stock). */
  consomme?: boolean;
}

/** Quantité d'un objet dans tous les entrepôts : le stock que dépense le défrichage. */
export function storedCount(world: Readonly<WorldState>, data: Readonly<GameData>, item: ItemId): number {
  let total = 0;
  for (const m of world.machines) {
    if (data.machines.find((d) => d.id === m.machine)?.kind !== 'storage') continue;
    for (const s of m.buffer) if (s.item === item) total += s.count;
  }
  return total;
}

/** `donnees` d'une parcelle « gisement ». */
export interface DepositParcelData {
  ressource: ResourceId;
  /** Débit des extracteurs majoré (`IslandDef.debitRichePct`). */
  riche?: boolean;
  /** Recherche à acquérir pour l'extraire. */
  recherche?: ResearchId;
  /** Côté de l'amas, en cases, centré dans la parcelle. */
  cote: number;
}

/** `donnees` d'une parcelle « ruine ». */
export interface RuinParcelData {
  pieces: Record<PieceId, number>;
  /** Réduit de `reduction` % le coût de la recherche. */
  fragmentPlan: { recherche: ResearchId; reduction: number };
}

/** Quantité d'un coût de recherche après le fragment de plan trouvé (arrondie au-dessus). */
export function discountedCount(world: Readonly<WorldState>, research: ResearchId, count: number): number {
  const pct = world.fragments?.[research] ?? 0;
  return Math.ceil((count * (100 - pct)) / 100);
}

/** data/ile.json : un type d'obstacle, à retirer d'un tap. */
export interface ObstacleDef {
  /** Objet outil requis en stock (il y reste). */
  outil: ItemId;
  /** Coût facultatif, pris dans les entrepôts et l'inventaire. */
  cout?: { objets: Record<ItemId, number>; pieces: Record<PieceId, number> };
  /** Nom de l'image (data/sprites.json). */
  image: string;
  /** Pièces données (celle de l'ère de l'anneau), bornes comprises. */
  pieces: { min: number; max: number };
}

/** Obstacle posé sur une case d'une parcelle (coordonnées relatives à son coin). */
export interface ParcelObstacle {
  x: number;
  y: number;
  type: string;
}

/** Table de génération d'un anneau (distance de Chebyshev au centre). */
export interface RingDef {
  anneau: number;
  ere: EraId;
  /** Nombre d'obstacles par parcelle, bornes comprises. */
  nombreObstacles: { min: number; max: number };
  obstacles: Array<{ type: string; poids: number }>;
  gisements: Array<{ ressource: ResourceId; poids: number }>;
  coutDefrichage: ClearingCost;
}

export const SPECIAL_PARCEL_TYPES = ['depart', 'ruine', 'gisement', 'pnj', 'riviere', 'pasDeTir', 'epave'] as const;
export type SpecialParcelType = (typeof SPECIAL_PARCEL_TYPES)[number];

/** Parcelle écrite à la main, en coordonnées de parcelle (0 ≤ x, y < taille). */
export interface SpecialParcelDef {
  x: number;
  y: number;
  type: SpecialParcelType;
  /** Contenu propre au type, précisé par les étapes qui l'exploitent. */
  donnees: Record<string, unknown>;
  /** Texte montré quand la parcelle est repérée. */
  indice: string;
}

/** Côte : parcelles de mer tirées sur l'anneau extérieur. */
export interface SeaDef {
  /**
   * Probabilité (0 ≤ chance < 1) qu'une parcelle de l'anneau extérieur soit de
   * la mer. Jamais pour une parcelle spéciale ni pour une voisine du départ.
   */
  chance: number;
}

/** data/epaves.json : grosse épave sur plusieurs cases, démontée d'un tap. */
export interface WreckDef {
  id: string;
  nom: string;
  /** Ère des anneaux où la graine peut la tirer. */
  ere: EraId;
  icone: string;
  /** Largeur et hauteur, en cases. */
  taille: [number, number];
  /** Objets outils : un seul en stock suffit (il y reste). */
  outil: ItemId[];
  /** Texte de la fiche de parcelle. */
  indice: string;
  butin: {
    /** Jamais d'objet produisible : pièces rares et objets spéciaux seulement. */
    pieces: Record<PieceId, number>;
    /** Donne un objet spécial de source « epave », de son ère ou d’avant. */
    trouvaille?: boolean;
    fragmentPlan?: { recherche: ResearchId; reduction: number };
  };
}

/** Épave posée dans une parcelle (coin haut-gauche relatif à la parcelle). */
export interface ParcelWreck {
  id: string;
  x: number;
  y: number;
}

/** Épave encore là : sa définition et la case (grille) de son coin haut-gauche. */
export interface PlacedWreck {
  def: WreckDef;
  x: number;
  y: number;
}

/** data/reperes.json : bâtiment ou PNJ qui présente une mécanique. */
export interface RepereDef {
  id: string;
  nom: string;
  /** Coordonnées de parcelle [x, y]. */
  parcelle: [number, number];
  /** Case préférée du coin haut-gauche du bloc dans la parcelle. */
  case: [number, number];
  /** Bâtiment : image (à défaut, volume de couleur et emoji) et taille en cases. */
  bloc: {
    sprite: string;
    taille: [number, number];
    icone: string;
    couleur: string;
    /** Aspect selon l'ère atteinte (1re, 2e…) ; la dernière entrée vaut pour la suite. */
    stades?: Array<{ sprite: string; icone: string; couleur: string }>;
  };
  pnj?: { nom: string; sprite: string; icone: string };
  mecanique: string;
  /** Trois lignes au plus. */
  texte: string[];
  /** Recherche (`requiertRepere`) rendue visible par la première visite. */
  debloque?: { recherche: ResearchId };
  /** Bouton de la bulle à la place de « Compris ». */
  action?: { libelle: string; type: string };
}

/** Repère posé (coin haut-gauche relatif à la parcelle, position préférée). */
export interface ParcelRepere {
  id: string;
  x: number;
  y: number;
}

/** Repère d'une parcelle défrichée : sa définition et sa case (grille). */
export interface PlacedRepere {
  def: RepereDef;
  x: number;
  y: number;
}

/** Vrai si l'outil est en stock (ou donné par le mode admin). */
export function hasTool(world: Readonly<WorldState>, data: Readonly<GameData>, outil: ItemId): boolean {
  return world.admin?.tools === true || storedCount(world, data, outil) > 0;
}

/** Vrai tant que la recherche attend la visite de son repère : cachée de l'arbre. */
export function isResearchHidden(world: Readonly<WorldState>, data: Readonly<GameData>, id: ResearchId): boolean {
  if (world.island === undefined || !data.research.find((r) => r.id === id)?.requiertRepere) return false;
  // Déjà utilisée (ancienne partie) : jamais recachée.
  if (world.research.done.includes(id) || world.research.active === id || world.research.progress[id] !== undefined) return false;
  const places = data.reperes?.filter((r) => r.debloque?.recherche === id) ?? [];
  return places.length > 0 && !places.some((r) => world.reperes?.[r.id]);
}

/** Ère atteinte (0 = la première) : la plus avancée des machines débloquées par la recherche. */
export function reachedEra(world: Readonly<WorldState>, data: Readonly<GameData>): number {
  let best = 0;
  for (const id of world.research.done) {
    for (const machine of data.research.find((r) => r.id === id)?.unlocks ?? []) {
      const era = data.machines.find((m) => m.id === machine)?.era;
      best = Math.max(best, data.eras.findIndex((e) => e.id === era));
    }
  }
  return best;
}

export const RARETES = ['commun', 'rare', 'legendaire'] as const;
export type Rarete = (typeof RARETES)[number];

/** data/trouvailles.json : objet de collection ou page du journal. */
export interface TrouvailleDef {
  id: string;
  nom: string;
  ere: EraId;
  rarete: Rarete;
  type: 'objet' | 'page';
  /** « obstacle », « ruine », « epave » ou « extracteur:<objet extrait> ». */
  sources: string[];
  icone: string;
  anecdote: string;
  /** Pages : anneau où elles se trouvent. */
  anneau?: number;
}

/** data/balance/trouvailles.json. */
export interface TrouvailleBalance {
  /** Chances (0..1) par obstacle retiré et par cycle d'extracteur. */
  tauxObstacle: number;
  tauxExtracteur: number;
  raretes: Record<Rarete, { nom: string; couleur: string; poids: number }>;
}

/** Première découverte : parcelle (−1 sans île) et tick de la partie. */
export interface Decouverte {
  parcelle: number;
  date: number;
}

/** data/ile.json : carte fixe de l'île. */
export interface IslandDef {
  graine: number;
  /** Côté de la grille, en parcelles (impair). */
  taille: number;
  /** Côté d'une parcelle, en tuiles. */
  tailleParcelle: number;
  mer: SeaDef;
  /** Débit d'un extracteur sur un gisement riche, en % (150 = +50 %). */
  debitRichePct: number;
  /**
   * Icône d'indice (emoji) d'une parcelle repérée : clé = type de parcelle
   * spéciale ou ressource de gisement ; `defaut` pour les autres (obligatoire).
   */
  icones: Record<string, string>;
  /** Noms affichés : obstacles et types de parcelle spéciale. */
  noms: Record<string, string>;
  /**
   * Chance qu'une parcelle ordinaire reçoive une épave de l'ère de son anneau :
   * sur une plage, à côté d'une parcelle « riviere », ou ailleurs.
   */
  tiragesEpaves?: { plage: number; riviere: number; ailleurs: number };
  obstacles: Record<string, ObstacleDef>;
  anneaux: RingDef[];
  speciales: SpecialParcelDef[];
}

// ---------------------------------------------------------------------------
// Grille de parcelles (étape 4) : calculée depuis data/ile.json, jamais stockée.
// ---------------------------------------------------------------------------

/** Une parcelle de la grille générée (`buildIsland`, src/sim/island.ts). */
export interface Parcel {
  /** Coordonnées de parcelle (0 ≤ x, y < taille). */
  x: number;
  y: number;
  /** Distance de Chebyshev au centre de la grille. */
  anneau: number;
  /** Parcelle de mer : jamais constructible, dessinée comme de l'eau, sans brouillard. */
  mer: boolean;
  /** Type écrit à la main dans `speciales`, sinon null. */
  speciale: SpecialParcelType | null;
  /** Ère de l'anneau (null : anneau pas encore décrit dans ile.json). */
  ere: EraId | null;
  /** Gisement tiré dans la table de l'anneau (null : aucun). */
  gisement: ResourceId | null;
  /** Obstacles tirés dans la table de l'anneau (ceux retirés sont dans `WorldState.cleared`). */
  obstacles: ParcelObstacle[];
  /** Épave de la parcelle (démontée ou non). */
  epave?: ParcelWreck;
  repere?: ParcelRepere;
  /** Multiplie les taux de trouvailles (absent : 1). */
  multTrouvailles?: number;
  /** Texte d'indice (parcelles spéciales), '' sinon. */
  indice: string;
  /** Icône d'indice montrée quand la parcelle est repérée. */
  icone: string;
}

/** Grille complète, indexée par y · taille + x. */
export interface IslandLayout {
  taille: number;
  tailleParcelle: number;
  parcels: Parcel[];
  /** Index de la parcelle de départ et du pas de tir. */
  depart: number;
  pasDeTir: number;
}

/** État d'une parcelle, sauvegardé. Seules les parcelles défrichées sont constructibles. */
export type ParcelState = 'cachee' | 'reperee' | 'defrichee';
export const PARCEL_STATES: readonly ParcelState[] = ['cachee', 'reperee', 'defrichee'];

/** État de l'île dans le monde (`WorldState.island`). */
export interface IslandState {
  /** Case (tuiles) du coin haut-gauche de la parcelle (0, 0). */
  x: number;
  y: number;
  /** États des parcelles, même index que `IslandLayout.parcels` (taille²). */
  parcels: ParcelState[];
}

/** Lecture de l'île d'un monde, fournie au rendu et à l'entrée (src/sim/island.ts). */
export interface IslandQuery {
  readonly layout: Readonly<IslandLayout>;
  /** Case (tuiles) du coin haut-gauche de l'île. */
  readonly originX: number;
  readonly originY: number;
  /** Index de la parcelle sous la case (x, y), ou −1 hors de l'île. */
  parcelAt(x: number, y: number): number;
  /** État courant d'une parcelle (lu dans le monde à chaque appel). */
  stateOf(parcel: number): ParcelState;
  /** Vrai si la case est dans une parcelle de terre défrichée. */
  buildable(x: number, y: number): boolean;
  /** Type d'obstacle tiré sur la case, ou null (retiré ou non : voir `natureAt`). */
  obstacleAt(x: number, y: number): string | null;
  /** Repère posé sur une parcelle spéciale (ruine à fouiller), ou ''. */
  marker(parcel: number): string;
  /** Contenu de la ruine sous la case si elle est défrichée et pas vidée, sinon null. */
  ruinAt(x: number, y: number): RuinParcelData | null;
  /** Épave encore en place sur la case, ou null. */
  wreckAt(x: number, y: number): PlacedWreck | null;
  /** Épave encore en place dans la parcelle, ou null. */
  wreckOf(parcel: number): PlacedWreck | null;
  /** Repère (parcelle défrichée) dont le bloc couvre la case, ou null. */
  repereAt(x: number, y: number): PlacedRepere | null;
  /** Vrai si la parcelle cache une trouvaille garantie. */
  findAt(parcel: number): boolean;
}
