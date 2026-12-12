/**
 * FORGE — contrat partagé entre tous les domaines.
 *
 * Règles :
 * - Ce fichier ne contient que des types et des constantes. Aucune logique.
 * - Il n'importe rien (ni src/sim, ni src/render, ni src/ui, ni PixiJS).
 * - Toute modification passe par l'agent `architecte`.
 *
 * Version du contrat : F0.1 (socle). Les définitions de données sont
 * volontairement minimales ; F0.2 / F0.3 / F1.x les étofferont.
 */

// ---------------------------------------------------------------------------
// Temps de simulation
// ---------------------------------------------------------------------------

/** Nombre de ticks de simulation par seconde (pas fixe, déterministe). */
export const TICK_RATE = 20;

/** Durée d'un tick en millisecondes (1000 / TICK_RATE). */
export const TICK_MS = 1000 / TICK_RATE;

// ---------------------------------------------------------------------------
// Identifiants (chaînes stables, issues des fichiers JSON de data/)
// ---------------------------------------------------------------------------

export type ItemId = string;
export type RecipeId = string;
export type MachineId = string;
export type EraId = string;

// ---------------------------------------------------------------------------
// État du monde
// ---------------------------------------------------------------------------

/**
 * État complet et sérialisable du monde. Doit rester du JSON pur
 * (pas de classes, pas de Map/Set, pas de références au rendu).
 */
export interface WorldState {
  /** Nombre de ticks écoulés depuis la création de la partie. */
  tick: number;
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

/**
 * Commande sans effet. Placeholder pour que l'union discriminée existe dès
 * F0.1 ; les vraies commandes (poser / supprimer une tuile…) arrivent en F0.3.
 */
export interface NoopCommand {
  type: 'noop';
}

/**
 * Union discriminée (champ `type`) de toutes les actions du joueur.
 * Toute modification du monde passe par une commande.
 */
export type Command = NoopCommand;

// ---------------------------------------------------------------------------
// Schéma des données (data/*.json) — provisoire, étoffé en F1.x
// ---------------------------------------------------------------------------

/** Quantité d'un objet (intrant ou extrant de recette). */
export interface ItemStack {
  item: ItemId;
  count: number;
}

export interface ItemDef {
  id: ItemId;
  /** Nom affiché (français). */
  name: string;
  /** Ère où l'objet apparaît. */
  era: EraId;
}

export interface RecipeDef {
  id: RecipeId;
  /** Machine capable d'exécuter la recette. */
  machine: MachineId;
  inputs: ItemStack[];
  outputs: ItemStack[];
  /** Durée en secondes (1 à 10 s) ; la simulation la convertit en ticks. */
  durationS: number;
}

export interface MachineDef {
  id: MachineId;
  /** Nom affiché (français). */
  name: string;
  era: EraId;
}

export interface EraDef {
  id: EraId;
  /** Ordre de progression : 1 = Artisanat … 7 = Spatial. */
  index: number;
  /** Nom affiché (français). */
  name: string;
}
