/** Contrat partagé — sauvegarde. Voir ./index.ts. */
import type { Camera } from './view';
import type { WorldState } from './world';

// ---------------------------------------------------------------------------
// Sauvegarde (F1.5)
// ---------------------------------------------------------------------------

/**
 * Version du format de sauvegarde. +1 à tout changement de `WorldState` qui rend les anciennes illisibles.
 * Champs ajoutés depuis F1.5 sans changer la version (valeur par défaut au
 * chargement s'ils manquent) : `gold`, `market` (F2.1), `power` (F2.2) ;
 * `MachineState.charge` (F2.2) est facultatif.
 */
export const SAVE_VERSION = 1;

/** Partie sauvegardée (JSON pur). `GameData` n'en fait pas partie : les données viennent du build. */
export interface SaveFile {
  version: number;
  world: WorldState;
  /** État de vue, restauré au chargement ; null s'il est absent ou invalide. */
  camera: Camera | null;
}
