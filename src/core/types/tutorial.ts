/** Contrat partagé — tutoriel de l'îlot du naufrage (data/tutoriel.json). */

export type TutorialCondition =
  | { type: 'machine'; machine: string }
  | { type: 'made'; item: string; count: number }
  | { type: 'earned' }
  | { type: 'research' }
  | { type: 'parcel' }
  | { type: 'project'; id: string }
  | { type: 'fin' };

export interface TutorialStep {
  texte: string;
  /** Machine de la barre à mettre en avant (« parcelle » : la parcelle à défricher). */
  cible?: string;
  condition: TutorialCondition;
  /** Événement joué à la validation. */
  evenement?: 'epave' | 'traversee';
}

export interface TutorialDef {
  orDepart: number;
  orFin: number;
  /**
   * Machines et recettes libres sur l'îlot (sans visiter leur maison). Sur
   * l'archipel, elles s'obtiennent par les maisons de la zone de départ.
   */
  libres: { machines: string[]; recettes: string[] };
  cagettesEpave: number;
  carte: { depart: string; silhouettes: string[] };
  radeau: { id: string; titre: string; lots: Array<{ objet: string; qte: number }> };
  prologue: string[];
  journal1: string;
  etapes: TutorialStep[];
}

/** État du tutoriel dans le monde (absent hors de l'îlot). */
export interface TutorialState {
  /** Index de l'étape en cours ; `etapes.length` : terminé. */
  etape: number;
  /** Tick de début de l'étape (pour le clignotement). */
  depuis: number;
  /** Prologue à montrer (1) : posé à la découverte de la bouteille, retiré à la lecture. */
  prologue?: 1;
  /** Recherches déjà acquises au départ (0 : l'arbre est vierge, la recherche de l'étape 6 est la première). */
  base: number;
}
