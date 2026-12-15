/** Contrat partagé — sauvegarde. Voir ./index.ts. */
import type { ResearchId } from './base';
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
 * 2 : la grande île (carte Tiled) remplace l'ancienne ; une partie 1 n'est pas reprise.
 * 3 : zones de brouillard aux contours libres (E4) ; une partie 2 n'est pas reprise.
 * 4 : l'archipel (archipel.md) remplace la grande île ; une partie 3 n'est pas
 *     reprise (« La carte a changé »), elle est mise de côté.
 * F2 (arbre) : l'ancien `research` { done: nombre, delivered } est converti au
 * chargement (voir LEGACY_RESEARCH_ORDER).
 */
export const SAVE_VERSION = 4;

/**
 * Ordre de la recherche linéaire (avant l'arbre) : `done: n` d'une ancienne
 * sauvegarde désigne les n premières. Figé : ne suit pas data/research.json.
 */
export const LEGACY_RESEARCH_ORDER: readonly ResearchId[] = [
  'scierie',
  'four',
  'terre-cuite',
  'usine',
  'commerce',
  'vapeur',
  'electricite',
];

/** Partie sauvegardée (JSON pur). `GameData` n'en fait pas partie : les données viennent du build. */
export interface SaveFile {
  version: number;
  world: WorldState;
  /** État de vue, restauré au chargement ; null s'il est absent ou invalide. */
  camera: Camera | null;
}
