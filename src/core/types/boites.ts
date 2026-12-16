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

export interface BoxBalance {
  paliers: Record<string, BoxTierBalance>;
  pitie: BoxPityBalance;
}

/** Un lot tiré (décidé par la sim avant l'animation, appliqué ensuite). */
export type BoxDrop =
  | { categorie: 'or'; quantite: number }
  | { categorie: 'objets'; id: string; quantite: number }
  | { categorie: 'pieces'; id: string; quantite: number }
  | { categorie: 'consommables'; site: 'mine' | 'port'; id: string; quantite: number }
  | { categorie: 'fragments'; recherche: string; pct: number }
  | { categorie: 'personnage'; id: string };

/** État sauvegardé : générateur et pitié (ouvertures sans personnage, tous paliers confondus). */
export interface BoxState {
  /** Entier 32 bits non signé. */
  rng: number;
  /** Ouvertures consécutives sans personnage. */
  pitie: number;
}
