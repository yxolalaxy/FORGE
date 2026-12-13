/** Contrat partagé — état du monde. Voir ./index.ts. */
import type { EntityId, ResourceId } from './base';
import type { BeltSegment } from './belts';
import type { ItemStack } from './data';
import type { CellMap, GridSize } from './grid';
import type { MachineState } from './machines';

// ---------------------------------------------------------------------------
// État du monde
// ---------------------------------------------------------------------------

/**
 * État complet et sérialisable du monde. Doit rester du JSON pur
 * (pas de classes, pas de Map/Set, pas de TypedArray, pas de références au
 * rendu) : `JSON.parse(JSON.stringify(world))` doit redonner un monde égal.
 */
export interface ResearchState {
  /** Recherches terminées, dans l'ordre de `GameData.research` (0 = aucune). */
  done: number;
  /**
   * Objets déjà livrés pour la recherche en cours (`research[done]`), même forme
   * canonique que les tampons. Vidé quand elle se termine.
   */
  delivered: ItemStack[];
}

export interface WorldState {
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
   * Terrain généré à la demande depuis `seed` (gisements + décor naturel).
   * Absent : `deposits` fait foi et il n'y a pas de décor.
   */
  natural?: boolean;
  /** Décor retiré par le joueur (index de case → 1). */
  cleared?: CellMap;
}

/** Petit monde non naturel : ses trois grilles sont des tableaux de longueur width · height. */
export interface DenseWorld extends WorldState {
  tiles: number[];
  deposits: number[];
  beltDirs: number[];
}
