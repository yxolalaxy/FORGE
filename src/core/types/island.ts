/** Contrat partagé — île et pièces rares (data/pieces.json, data/ile.json ; voir ile.md). */
import type { EraId, ItemId, ResourceId } from './base';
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

/** Table de génération d'un anneau (distance de Chebyshev au centre). */
export interface RingDef {
  anneau: number;
  ere: EraId;
  obstacles: Array<{ type: string; poids: number }>;
  gisements: Array<{ ressource: ResourceId; poids: number }>;
  coutDefrichage: ClearingCost;
}

export const SPECIAL_PARCEL_TYPES = ['depart', 'ruine', 'gisement', 'pnj', 'riviere', 'pasDeTir'] as const;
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

/** data/ile.json : carte fixe de l'île. */
export interface IslandDef {
  graine: number;
  /** Côté de la grille, en parcelles (impair). */
  taille: number;
  /** Côté d'une parcelle, en tuiles. */
  tailleParcelle: number;
  mer: SeaDef;
  /**
   * Icône d'indice (emoji) d'une parcelle repérée : clé = type de parcelle
   * spéciale ou ressource de gisement ; `defaut` pour les autres (obligatoire).
   */
  icones: Record<string, string>;
  /** Noms affichés : obstacles et types de parcelle spéciale. */
  noms: Record<string, string>;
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
  /** Obstacle tiré dans la table de l'anneau (null : aucun). */
  obstacle: string | null;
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
}
