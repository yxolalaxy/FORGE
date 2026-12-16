/**
 * Contrat partagé — équipage : personnages qui boostent l'usine, la mine de
 * gemmes et le port de pêche (data/personnages.json, data/balance/equipage.json).
 * Voir ./index.ts. Tout est facultatif dans le monde : une ancienne sauvegarde
 * n'a pas d'équipage.
 */
import type { PieceId } from './island';

export const CREW_RARETES = ['commun', 'peu-commun', 'rare', 'epique', 'legendaire'] as const;
export type CrewRarete = (typeof CREW_RARETES)[number];

/** Métier d'un personnage : le domaine de ses bonus. */
export const CREW_METIERS = ['usine', 'mine', 'port'] as const;
export type CrewMetier = (typeof CREW_METIERS)[number];

/**
 * Types de bonus, tous en % (entiers) :
 * - usine : vitesse des machines, chance de pièce rare (relative), prix de vente, coût d'amélioration réduit ;
 * - mine : production, valeur des gemmes, poids des gemmes rares, coût des foreuses réduit ;
 * - port : prises, valeur du poisson, chance de prise légendaire (relative), coût des filets réduit.
 */
export const CREW_BONUS_TYPES = [
  'vitesse',
  'chancePiece',
  'prixVente',
  'coutAmelioration',
  'mineProduction',
  'mineValeur',
  'mineRare',
  'mineCout',
  'portPrises',
  'portValeur',
  'portLegende',
  'portCout',
] as const;
export type CrewBonusType = (typeof CREW_BONUS_TYPES)[number];

/** Domaine de chaque type de bonus (un personnage ne tire que ceux de son métier). */
export const CREW_BONUS_METIER: Readonly<Record<CrewBonusType, CrewMetier>> = {
  vitesse: 'usine',
  chancePiece: 'usine',
  prixVente: 'usine',
  coutAmelioration: 'usine',
  mineProduction: 'mine',
  mineValeur: 'mine',
  mineRare: 'mine',
  mineCout: 'mine',
  portPrises: 'port',
  portValeur: 'port',
  portLegende: 'port',
  portCout: 'port',
};

/** data/personnages.json : un personnage. */
export interface CharacterDef {
  id: string;
  nom: string;
  metier: CrewMetier;
  rarete: CrewRarete;
  /** Symbole de repli (une image peut être déclarée plus tard dans data/sprites.json). */
  emoji: string;
  histoire: string;
  /** D'où il peut venir (« boite », « quete »…) : lu plus tard par les boîtes et les quêtes. */
  sources: string[];
}

/** Coût d'un reroll : pièces rares, prises du port et gemmes de la mine (les plus communes d'abord). */
export interface CrewRerollCost {
  pieces: Record<PieceId, number>;
  poissons: number;
  gemmes: number;
}

export interface CrewRarityBalance {
  nom: string;
  /** Couleur CSS (#rrggbb). */
  couleur: string;
  /** Nombre de bonus tirés (au plus le nombre de types du métier). */
  bonus: number;
  /** Intervalle [min, max] (en %) de chaque type de bonus. */
  intervalles: Record<CrewBonusType, [number, number]>;
}

/** data/balance/equipage.json. */
export interface CrewBalance {
  /** Emplacements d'équipement. */
  emplacements: number;
  /** Réduction de coût totale maximale (en %), tous équipiers confondus. */
  plafondReductionPct: number;
  raretes: Record<CrewRarete, CrewRarityBalance>;
  reroll: {
    /** Coût du premier reroll, par rareté. */
    cout: Record<CrewRarete, CrewRerollCost>;
    /** Hausse du coût (en % du coût de base) par reroll déjà fait. */
    haussePctParReroll: number;
    /** Supplément (en %) quand un bonus est verrouillé. */
    verrouPct: number;
  };
}

/** Un bonus tiré : type et valeur (en %). */
export interface CrewBonusRoll {
  type: CrewBonusType;
  valeur: number;
}

/** Un personnage possédé. */
export interface CrewMember {
  bonus: CrewBonusRoll[];
  /** Rerolls déjà faits (le coût monte avec). */
  rerolls: number;
  /** Réduction (%) du coût de reroll gagnée avec les doublons de fragments. Absent : 0. */
  remise?: number;
}

export interface CrewState {
  /** Personnages possédés (id → état). */
  possedes: Record<string, CrewMember>;
  /** Un id par emplacement, null : libre. */
  equipes: Array<string | null>;
  /** Générateur des tirages (entier 32 bits non signé). */
  rng: number;
}

/** Un bonus vu de l'écran de l'équipage. */
export interface CrewBonusView {
  type: CrewBonusType;
  valeur: number;
  min: number;
  max: number;
}

/** Une carte de personnage (possédé ou non) vue de l'écran. */
export interface CrewCardView {
  def: CharacterDef;
  possede: boolean;
  /** Emplacement où il est équipé ; null : pas équipé. */
  slot: number | null;
  bonus: CrewBonusView[];
  rerolls: number;
  /** Coût du prochain reroll, sans et avec un bonus verrouillé ; null : pas possédé. */
  cout: CrewRerollCost | null;
  coutVerrou: CrewRerollCost | null;
}

export interface CrewView {
  /** Un id par emplacement, null : libre. */
  equipes: Array<string | null>;
  cartes: CrewCardView[];
  /** Ce que possède le joueur pour payer : pièces, prises et gemmes en stock. */
  pieces: Record<PieceId, number>;
  poissons: number;
  gemmes: number;
  /** Bonus totaux des équipés, par type (types absents : 0). */
  totaux: Partial<Record<CrewBonusType, number>>;
}
