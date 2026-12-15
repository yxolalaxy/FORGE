/** Contrat partagé — carte en zones : archipel généré (src/sim/archipelago.ts) ou carte Tiled (îlot du tutoriel). */
import type { ResearchId, ResourceId } from './base';
import type { SpecialParcelType } from './island';

/** Décor tiré sur un terrain (noms de data/carte.json). */
export type DecorName = 'buisson' | 'fleurs' | 'cailloux' | 'souche' | 'arbre' | 'rocher';

/** Rendu et règle d'un terrain de la carte. */
export interface MapTerrainDef {
  nom: string;
  /** Image du sol (clé du pack). */
  tuile: string;
  eau?: boolean;
  /** Infranchissable (falaise). */
  bloque?: boolean;
  /** Variantes d'herbe et rivages. */
  herbe?: boolean;
  /** Image dressée sur chaque case (falaise). */
  objet?: string;
  decor?: Array<{ nature: DecorName; pct: number }>;
}

export interface MapRegion {
  id: string;
  nom: string;
  /** Numéro d'ère (1 à 7) ; 0 : emplacement réservé. */
  ere: number;
  /** Archipel : emplacement de l'île. */
  ile?: string;
  /** Archipel : emplacement réservé (ère pas encore faite). */
  reservee?: true;
}

/** Objet du calque « contenu » ; (x, y) en cases. */
export interface MapObject {
  nom: string;
  type: string;
  x: number;
  y: number;
  /** Propriétés Tiled : `repere`, `speciale`, `epave`, `region`… */
  props: Record<string, string | number | boolean>;
}

/** Objet montré en ombre chinoise au-dessus du brouillard. */
export interface MapSilhouette {
  x: number;
  y: number;
  image: string;
  echelle: number;
}

/** data/carte.json : gisement de la carte (nom d'objet → ressource du jeu). */
export interface MapDepositDef {
  ressource: ResourceId;
  /** Nombre de cases de l'amas, autour du point de l'objet. */
  cases: number;
  /** Recherche à acquérir pour l'extraire. */
  recherche?: ResearchId;
}

/**
 * Parcelle spéciale de data/ile.json posée sur la carte : (x, y) est le coin
 * de sa parcelle virtuelle (`IslandDef.tailleParcelle` de côté, centrée sur
 * l'objet) ; les cases relatives de `donnees` s'y rapportent.
 */
export interface MapSpecial {
  type: SpecialParcelType;
  /** Zone qui la porte. */
  zone: number;
  x: number;
  y: number;
  donnees: Record<string, unknown>;
  indice: string;
}

export interface MapData {
  largeur: number;
  hauteur: number;
  graine: number;
  terrains: MapTerrainDef[];
  /** Index dans `terrains`, une valeur par case (y · largeur + x). */
  terrain: number[];
  regions: MapRegion[];
  /** Index dans `regions`, −1 en mer. */
  region: number[];
  objets: MapObject[];
  /** Zone de brouillard de chaque case (calque « zone »), −1 : aucune (mer). */
  zone: number[];
  /** Région de chaque zone, −1 : zone en mer (îlot au trésor). */
  zoneRegion: number[];
  /** Gisement de chaque case : index dans `gisements`, −1 : aucun. */
  gisement: number[];
  gisements: MapDepositDef[];
  speciales: MapSpecial[];
  /** Case et région de départ. */
  depart: { x: number; y: number };
  regionDepart: number;
  /** Région ouverte par le pont (rive 2) ; les autres restent fermées. −1 : aucune. */
  regionRive2: number;
  /** Rayon sans décor autour du départ. */
  degagement: number;
  /** Image des récifs. */
  recif: string;
  silhouettes: MapSilhouette[];
  /** Archipel : zones de coin des îles (rivages). */
  rivages?: number[];
  /** Archipel : vrai (seule la zone de départ est défrichée au début). */
  archipel?: true;
}
