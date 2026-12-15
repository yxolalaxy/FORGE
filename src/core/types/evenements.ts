/** Contrat partagé — événements régionaux (data/evenements.json). */

/** Effet d'un événement : épave échouée (butin à ramasser) ou filon riche temporaire. */
export type EvenementEffet = 'epave' | 'filon';

export interface EvenementDef {
  region: string;
  nom: string;
  icone: string;
  texte: string;
  effet: EvenementEffet;
  /** Écart entre deux événements de la région, en minutes réelles [min, max]. */
  intervalleMin: [number, number];
  dureeMin: number;
  /** effet « epave » : butin. */
  epave?: { or: number; pieces: Record<string, number>; trouvaille: boolean; fragmentPct: number };
  /** effet « filon » : ressource du gisement temporaire et côté de l'amas (en cases). */
  filon?: { ressource: string; cote: number };
}

export interface EvenementsDef {
  evenements: EvenementDef[];
}

/** Événement en cours dans une région. */
export interface EvenementActif {
  /** Numéro de l'événement (clé du fragment, graine du butin). */
  k: number;
  /** Fin, heure réelle en ms. */
  fin: number;
  /** Case (coin haut-gauche de l'amas pour un filon). */
  x: number;
  y: number;
  /** 1 : butin déjà ramassé. */
  prise?: 1;
}

export interface EvenementRegionState {
  /** Prochain numéro d'événement à examiner. */
  index: number;
  /** Heure réelle (ms) du prochain événement. */
  debut: number;
  actif?: EvenementActif;
}

/** `WorldState.evenements` ; absent avant la première heure reçue. */
export interface EvenementsState {
  regions: Record<string, EvenementRegionState>;
}
