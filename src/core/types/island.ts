/** Contrat partagé — île et pièces rares (data/pieces.json, data/ile.json ; voir ile.md). */
import type { EraId, ItemId, ResourceId } from './base';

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
  /** Objet outil requis en stock. Les outils sont définis à l'étape 6. */
  outil: ItemId;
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

/** data/ile.json : carte fixe de l'île. */
export interface IslandDef {
  graine: number;
  /** Côté de la grille, en parcelles (impair). */
  taille: number;
  /** Côté d'une parcelle, en tuiles. */
  tailleParcelle: number;
  anneaux: RingDef[];
  speciales: SpecialParcelDef[];
}
