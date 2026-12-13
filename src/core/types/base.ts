/** Contrat partagé — temps de simulation et identifiants. Voir ./index.ts. */

// ---------------------------------------------------------------------------
// Temps de simulation
// ---------------------------------------------------------------------------

/** Nombre de ticks de simulation par seconde (pas fixe, déterministe). */
export const TICK_RATE = 20;

/** Durée d'un tick en millisecondes (1000 / TICK_RATE). */
export const TICK_MS = 1000 / TICK_RATE;

/**
 * Ticks par minute (TICK_RATE · 60 = 1200). Sert d'unité entière aux débits
 * exprimés en objets/minute : un accumulateur qui gagne `ratePerMin` par tick
 * produit un objet chaque fois qu'il atteint TICKS_PER_MINUTE (calcul exact,
 * sans flottant).
 */
export const TICKS_PER_MINUTE = TICK_RATE * 60;

// ---------------------------------------------------------------------------
// Identifiants (chaînes stables, issues des fichiers JSON de data/)
// ---------------------------------------------------------------------------

export type ItemId = string;
export type RecipeId = string;
export type MachineId = string;
export type EraId = string;
/** Sorte de gisement (forêt, roche, argile…), issue de data/resources.json. */
export type ResourceId = string;
/** Recherche (F1.4), issue de data/research.json. */
export type ResearchId = string;

/**
 * Identifiant d'une entité posée (machine) dans un monde. Entier ≥ 1, attribué
 * dans l'ordre de pose (`WorldState.nextEntityId`), jamais réutilisé.
 */
export type EntityId = number;
