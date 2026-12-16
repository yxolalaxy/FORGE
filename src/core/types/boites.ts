/**
 * Contrat partagé — boîtes (butin à ouvrir) : 5 paliers, tirages pondérés,
 * pitié sauvegardée. Données : data/boites.json (paliers), data/balance/boites.json
 * (poids, quantités, pitié). Voir ./index.ts. Tout est facultatif dans le monde.
 */

/** Catégories de butin d'une boîte. */
export const BOX_CATEGORIES = ['or', 'objets', 'pieces', 'consommables', 'fragments', 'personnage'] as const;
export type BoxCategory = (typeof BOX_CATEGORIES)[number];

/** data/boites.json : un palier. */
export interface BoxTierDef {
  id: string;
  nom: string;
  icone: string;
  couleur: string;
  /** Poids de ce palier quand une source donne une boîte au hasard. */
  poids: number;
  /** Nombre de tirages [min, max] par ouverture. */
  tirages: [number, number];
  /** Délai d'ouverture en secondes (heure réelle). */
  delai: number;
}

/** data/balance/boites.json : réglages d'un palier. */
export interface BoxTierBalance {
  /** Poids de chaque catégorie (réels ≥ 0, au moins un > 0) ; le taux affiché = poids / somme. */
  categories: Record<BoxCategory, number>;
  /** Or gagné par tirage [min, max]. */
  or: [number, number];
  /** Objets : valeur de base maximale des objets tirables et quantité [min, max]. */
  objets: { valeurMax: number; quantite: [number, number] };
  /** Pièces rares : quantité [min, max] d'une pièce tirée au hasard. */
  pieces: { quantite: [number, number] };
  /** Consommables des sites : quantité [min, max]. */
  consommables: { quantite: [number, number] };
  /** Fragments de plan : réduction en % [min, max] sur une recherche tirée au hasard. */
  fragments: { reduction: [number, number] };
  /** Personnage : fragments [min, max] d'un personnage tiré au hasard (pas le personnage entier). */
  personnage: { fragments: [number, number] };
}

/** Pitié : après `seuil` ouvertures sans personnage, son poids est multiplié (en % par ouverture de plus). */
export interface BoxPityBalance {
  /** Ouvertures sans personnage avant que la pitié ne monte. */
  seuil: number;
  /** Hausse du poids « personnage », en points de poids par ouverture au-delà du seuil. */
  hausse: number;
  /** Ouverture qui donne un personnage à coup sûr. */
  garantie: number;
}

/** Boîte gratuite en heure réelle : une toutes les `heures`, cumul hors ligne plafonné. */
export interface BoxFreeBalance {
  heures: number;
  /** Boîtes gratuites en attente au plus ; le minuteur s'arrête quand c'est plein. */
  plafond: number;
  palier: string;
}

/** Personnages : fragments requis par rareté, probabilité par rareté, doublons. */
export interface BoxCharacterBalance {
  /** Fragments à réunir pour assembler le personnage, par rareté. */
  requis: Record<string, number>;
  /** Poids de tirage d'un personnage selon sa rareté. */
  poidsRarete: Record<string, number>;
  /** Doublon : réduction du coût de reroll (en %) par fragment en trop. */
  remisePctParFragment: number;
  /** Réduction maximale du coût de reroll d'un personnage (en %). */
  plafondRemisePct: number;
}

/**
 * Roulette d'ouverture (présentation) : durées, distances en tuiles, version courte
 * pour les lots communs, presque-ratés (tuiles voisines plus rares que le lot gagné).
 */
export interface BoxRouletteBalance {
  dureeLongueMs: number;
  dureeCourteMs: number;
  /** Tuiles parcourues avant l'arrêt. */
  distanceLongue: number;
  distanceCourte: number;
  /** Temps d'éclat une fois arrêtée. */
  pauseLongueMs: number;
  pauseCourteMs: number;
  /** Rareté maximale (incluse) qui a droit à la version courte. */
  courteJusqua: string;
  /** Tuiles visibles dans la fenêtre (impair). */
  tuilesVisibles: number;
  /** Tuiles voisines du lot gagné rendues plus rares : 0, 1 ou 2. */
  presque: number;
  /** Rareté d'un lot, par catégorie (le personnage prend celle du personnage). */
  rarete: Record<'or' | 'objets' | 'pieces' | 'consommables' | 'fragments', string>;
}

/**
 * Sources de boîtes (sections facultatives) : ce qui en donne, hors boîtes gratuites.
 * Un palier absent ou null = rien.
 */
export interface BoxSourcesBalance {
  /** Commandes clients : une boîte toutes les `tous` commandes livrées ; `serie` : palier de bonus quand la série atteint ce nombre. */
  commandes?: { tous: number; palier: string; serie: Record<string, string> };
  /** Convoi du port : palier donné quand toutes les caisses sont remplies. */
  convois?: { final: string };
  /** Trouvailles : palier donné à la première obtention d'une trouvaille, selon sa rareté. */
  trouvailles?: Partial<Record<'commun' | 'rare' | 'legendaire', string>>;
}

export interface BoxBalance {
  sources?: BoxSourcesBalance;
  paliers: Record<string, BoxTierBalance>;
  pitie: BoxPityBalance;
  gratuite: BoxFreeBalance;
  personnages: BoxCharacterBalance;
  roulette: BoxRouletteBalance;
}

/** Un lot tiré (décidé par la sim avant l'animation, appliqué ensuite). */
export type BoxDrop =
  | { categorie: 'or'; quantite: number }
  | { categorie: 'objets'; id: string; quantite: number }
  | { categorie: 'pieces'; id: string; quantite: number }
  | { categorie: 'consommables'; site: 'mine' | 'port'; id: string; quantite: number }
  | { categorie: 'fragments'; recherche: string; pct: number }
  | { categorie: 'personnage'; id: string; fragments: number };

/** Boîte en cours d'ouverture : le butin est déjà tiré, il est donné à `fin`. */
export interface BoxOpening {
  palier: string;
  /** Heure réelle (ms) de la fin de l'ouverture. */
  fin: number;
  drops: BoxDrop[];
}

/** État sauvegardé : générateur, pitié, inventaire et boîtes gratuites. */
export interface BoxState {
  /** Entier 32 bits non signé. */
  rng: number;
  /** Ouvertures consécutives sans personnage. */
  pitie: number;
  /** Boîtes possédées par palier. */
  inventaire: Record<string, number>;
  /** Consommables gagnés, clé « site/id » (la mine et le port les utilisent avant d'en acheter). */
  consommables: Record<string, number>;
  /** Fragments de personnages pas encore assemblés. */
  fragments: Record<string, number>;
  /** Ouverture en cours (une à la fois). */
  ouverture?: BoxOpening;
  /** Dernier butin donné (pour l'écran d'ouverture). */
  dernier?: { palier: string; drops: BoxDrop[] };
  /** Boîtes gratuites : heure de référence du minuteur et boîtes en attente. */
  gratuit?: { depuis: number; disponibles: number };
}

/** Un palier vu de l'écran des boîtes (calculé par la simulation). */
export interface BoxTierView {
  id: string;
  nom: string;
  icone: string;
  couleur: string;
  /** Délai d'ouverture en secondes. */
  delai: number;
  tirages: [number, number];
  /** Boîtes possédées. */
  possedees: number;
  /** Taux d'obtention (0..1) de chaque catégorie, pitié actuelle comprise : source de l'affichage. */
  taux: Record<BoxCategory, number>;
}

/** Ce que montre l'écran des boîtes (lecture seule). */
export interface BoxView {
  paliers: BoxTierView[];
  pitie: { actuelle: number; seuil: number; garantie: number };
  /** Ouverture en cours : heure de fin (ms). Le butin est déjà décidé mais n'est pas montré. */
  ouverture: { palier: string; fin: number } | null;
  dernier: { palier: string; drops: BoxDrop[] } | null;
  gratuit: { disponibles: number; plafond: number; palier: string; /** Heure (ms) de la prochaine boîte ; null : rien à attendre. */ prochaine: number | null };
}
