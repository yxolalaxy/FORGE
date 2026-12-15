/** Contrat partagé — machines posées. Voir ./index.ts. */
import type { EntityId, MachineId, RecipeId } from './base';
import type { GameData, ItemStack, MachineBalance, PieceCost, RecipeDef, StorageExpansion } from './data';
import type { Direction } from './grid';
import type { WorldState } from './world';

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
 * - Recette : `recetteId`, choisie par la commande `setRecipe` (à la pose : la
 *   1re débloquée, ordre de data/recipes.json). null (ancienne partie au repos,
 *   ou rien de débloqué) : le 1er intrant accepté la fixe.
 * - Entrée : les tapis de la face arrière (même règle pour le stockage). Objet
 *   accepté si la recette le consomme et que sa pile d'`input` a moins de
 *   quantité requise × `inputCycles` objets ; sinon il reste sur le tapis.
 * - Cycle de D = durationS · TICK_RATE ticks : `progress` = 0 au repos ; au
 *   repos, si `input` contient tous les intrants, ils sont consommés et le
 *   cycle démarre. Chaque tick de cycle : `progress += 1` (≤ D) ; à D, si
 *   chaque pile de sortie a la place (≤ `bufferCapacity`), les extrants entrent
 *   et `progress = 0` (sinon la machine attend à D). Plusieurs extrants
 *   sortent en alternance.
 */
/**
 * Énergie (F2.2), par réseau de câbles (`PowerNetwork`). Une machine électrique
 * non reliée ne travaille pas (sauf énergie illimitée du mode admin). À chaque
 * tick, avant la production, pour chaque réseau :
 * - demande D = Σ powerKw des machines électriques qui travailleraient ce tick
 *   (extracteur au tampon non plein ; machine à recette en cycle, ou au repos
 *   avec tous ses intrants, et pas bloquée sortie pleine) ;
 * - production disponible P = Σ des générateurs : outputKw si leur réserve
 *   (`progress`) ≥ outputKw ou s'ils ont un combustible en entrée, sinon leur
 *   réserve ;
 * - fourni S = min(D, P), prélevé sur les générateurs au prorata de leur
 *   disponible (reste entier : un kW de plus aux premiers, ordre de
 *   `machines`) ; un générateur dont la réserve ne suffit pas brûle le 1er
 *   combustible de son entrée (réserve += énergie du combustible) ;
 * - satisfaction q = D = 0 ? POWER_SCALE : ⌊S · POWER_SCALE / D⌋, la même pour
 *   toutes les machines (indépendante de leur ordre) ;
 * - chaque machine électrique qui veut travailler ajoute q à `charge` ; si
 *   `charge` ≥ POWER_SCALE, elle fait un tick de travail et `charge` −=
 *   POWER_SCALE, sinon elle attend : en sous-production, elle tourne à q / POWER_SCALE
 *   de sa vitesse (arithmétique entière, déterministe).
 */
export const POWER_SCALE = 1024;

/** Côté maximal de l'emprise carrée d'une machine, en cases. */
export const MAX_MACHINE_SIZE = 3;

/** Vrai si l'emprise de la machine (coin nord = x, y) contient la case (x, y). */
export function machineCovers(m: Readonly<MachineState>, x: number, y: number): boolean {
  const s = m.size ?? 1;
  return x >= m.x && x < m.x + s && y >= m.y && y < m.y + s;
}

/**
 * Case de sortie DANS l'emprise, relative à (x, y) : au milieu du côté `dir`
 * (côté 2 : la première des deux dans le sens de lecture).
 */
export function portOffset(size: number, dir: number): [number, number] {
  const mid = (size - 1) >> 1;
  return [dir === 1 ? size - 1 : dir === 3 ? 0 : mid, dir === 2 ? size - 1 : dir === 0 ? 0 : mid];
}

/** Capacité de sortie au niveau `level`, agrandissements du stockage compris. */
export function capacityOf(bal: Readonly<MachineBalance>, level = 1): number {
  return bal.bufferCapacity + (bal.expand?.capacity ?? 0) * (level - 1);
}

/** Prix du prochain agrandissement depuis le niveau `level` : il est multiplié à chaque fois. */
export function expandCost(expand: Readonly<StorageExpansion>, level = 1): number {
  return expand.cost * expand.costFactor ** (level - 1);
}

/** Pièces du prochain agrandissement depuis le niveau `level`. */
export function expandPieces(expand: Readonly<StorageExpansion>, level = 1): PieceCost {
  const out: PieceCost = {};
  for (const [id, n] of Object.entries(expand.pieces ?? {})) out[id] = n * expand.costFactor ** (level - 1);
  return out;
}

/**
 * Pièces rendues à la démolition d'une machine au niveau `level` : la moitié
 * (arrondie en dessous) de celles payées en améliorations ou agrandissements.
 */
export function refundPieces(bal: Readonly<MachineBalance>, level = 1): PieceCost {
  const paid: PieceCost = {};
  for (let from = 1; from < level; from += 1) {
    const cost = bal.expand !== undefined ? expandPieces(bal.expand, from) : (bal.levels?.[from - 1]?.pieces ?? {});
    for (const [id, n] of Object.entries(cost)) paid[id] = (paid[id] ?? 0) + n;
  }
  const out: PieceCost = {};
  for (const [id, n] of Object.entries(paid)) if (n >= 2) out[id] = Math.floor(n / 2);
  return out;
}

/**
 * Archipel, étape 2 : vrai si une maison (data/reperes.json, `debloque`) donne
 * cette machine, recette ou fonction et qu'aucune ne l'a encore donnée (pas
 * encore visitée). Hors de l'île (monde sans `island`) : jamais.
 */
export function houseLocked(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  kind: 'machines' | 'recettes' | 'fonctions',
  id: string,
): boolean {
  const list = data.reperes;
  if (world.island === undefined || list === undefined) return false;
  let listed = false;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i]!;
    if (r.debloque === undefined || !r.debloque[kind].includes(id)) continue;
    if (world.reperes?.[r.id]) return false;
    listed = true;
  }
  return listed;
}

/** Recettes débloquées d'une machine, dans l'ordre de data/recipes.json. */
export function unlockedRecipes(world: Readonly<WorldState>, data: Readonly<GameData>, machine: string): RecipeDef[] {
  return data.recipes.filter((r) => r.machine === machine && (r.research === undefined || world.research.done.includes(r.research)) && !houseLocked(world, data, 'recettes', r.id));
}

export interface MachineState {
  /** Identifiant unique dans le monde (≥ 1, jamais réutilisé). */
  id: EntityId;
  /** Définition (data/machines.json). */
  machine: MachineId;
  /** Coin nord de l'emprise (entiers, dans la grille). */
  x: number;
  y: number;
  /**
   * Côté de l'emprise carrée en cases, copié de la définition à la pose : toutes
   * ces cases sont TILE_MACHINE. Absent = 1 (dont les machines d'avant les emprises).
   */
  size?: number;
  /** Côté de sortie. */
  dir: Direction;
  /**
   * Extracteur : accumulateur entier, 0 ≤ progress ≤ TICKS_PER_MINUTE.
   * Machine à recette : ticks écoulés du cycle en cours, 0 (repos) ≤ progress ≤ D.
   * Générateur (F2.2) : réserve d'énergie du combustible entamé, kW·tick, ≥ 0.
   */
  progress: number;
  /**
   * F2.2 — machine électrique : crédit de travail, 0 ≤ charge < POWER_SCALE
   * (voir POWER_SCALE). Absent = 0 (machines non électriques, anciennes parties).
   */
  charge?: number;
  /** F2.3 — niveau (2, 3…). Absent = 1. Modifié par la commande `upgradeMachine`. */
  level?: number;
  /** Or payé pour cette machine, niveaux compris. Absent = 0 (machine d'avant l'or). */
  paid?: number;
  /**
   * Tampon d'entrée (F1.3, machine à recette ; F2.2, combustibles d'un
   * générateur ; toujours [] sinon). Même forme canonique que `buffer`. Chaque pile ≤
   * `inputCapacity` (data/balance). Perdu si la machine est démolie.
   */
  input: ItemStack[];
  /** Recette active (machine à recette), ou null. Toujours null pour les autres machines. */
  recetteId: RecipeId | null;
  /**
   * Tampon de sortie. Forme canonique : au plus une pile par objet, jamais de
   * pile à `count` 0 (tampon vide = `[]`), piles dans l'ordre d'arrivée.
   * Somme des `count` ≤ `bufferCapacity` (data/balance). Vidé vers le tapis
   * de la case de sortie (F1.2 : au plus 1 objet par tick, pris dans
   * `buffer[0]`) ; perdu si la machine est démolie.
   */
  buffer: ItemStack[];
}
