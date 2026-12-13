/** Contrat partagé — machines posées. Voir ./index.ts. */
import type { EntityId, MachineId, RecipeId } from './base';
import type { ItemStack } from './data';
import type { Direction } from './grid';

// ---------------------------------------------------------------------------
// Machines posées (F1.1)
// ---------------------------------------------------------------------------

/**
 * État d'une machine posée. JSON pur.
 *
 * Extracteur (kind 'extractor') : à chaque tick, si le tampon n'est pas plein,
 * `progress += ratePerMin` (data/balance) ; chaque fois que
 * `progress ≥ TICKS_PER_MINUTE`, un objet (l'`item` de la ressource du
 * gisement sous la machine) entre dans `buffer` et `progress −= TICKS_PER_MINUTE`.
 * Tampon plein : `progress` est plafonné à TICKS_PER_MINUTE (la production
 * reprend au premier tick où il y a de la place).
 *
 * Machine à recette (kind 'crafter', F1.3) : voir `step` (src/sim/world.ts).
 * - Entrée : un tapis dont la tête est sans suite (`next = −1`) et dont la case
 *   de sortie est la machine la nourrit, sauf s'il est posé sur la case de
 *   sortie de la machine. Objet accepté si `recipe` est null et qu'une recette
 *   de la machine le consomme (la 1re, ordre de data/recipes.json, devient
 *   `recipe`), ou si `recipe` le consomme ; et si sa pile d'`input` a moins de
 *   `inputCapacity` objets.
 * - Cycle de D = durationS · TICK_RATE ticks : `progress` = 0 au repos ; au
 *   repos, si `input` contient tous les intrants, ils sont consommés et le
 *   cycle démarre. Chaque tick de cycle : `progress += 1` (≤ D) ; à D, si le
 *   tampon a la place de tous les extrants, ils y entrent et `progress = 0`
 *   (sinon la machine attend à D). Débit continu : 1 cycle tous les D ticks.
 * - `recipe` redevient null quand la machine est au repos, `input` vide.
 */
export interface MachineState {
  /** Identifiant unique dans le monde (≥ 1, jamais réutilisé). */
  id: EntityId;
  /** Définition (data/machines.json). */
  machine: MachineId;
  /** Case occupée (entiers, dans la grille). */
  x: number;
  y: number;
  /** Côté de sortie. */
  dir: Direction;
  /**
   * Extracteur : accumulateur entier, 0 ≤ progress ≤ TICKS_PER_MINUTE.
   * Machine à recette : ticks écoulés du cycle en cours, 0 (repos) ≤ progress ≤ D.
   */
  progress: number;
  /**
   * Tampon d'entrée (F1.3, machine à recette ; toujours [] pour un
   * extracteur). Même forme canonique que `buffer`. Chaque pile ≤
   * `inputCapacity` (data/balance). Perdu si la machine est démolie.
   */
  input: ItemStack[];
  /** Recette sur laquelle la machine est calée (F1.3), ou null. Toujours null pour un extracteur. */
  recipe: RecipeId | null;
  /**
   * Tampon de sortie. Forme canonique : au plus une pile par objet, jamais de
   * pile à `count` 0 (tampon vide = `[]`), piles dans l'ordre d'arrivée.
   * Somme des `count` ≤ `bufferCapacity` (data/balance). Vidé vers le tapis
   * de la case de sortie (F1.2 : au plus 1 objet par tick, pris dans
   * `buffer[0]`) ; perdu si la machine est démolie.
   */
  buffer: ItemStack[];
}
