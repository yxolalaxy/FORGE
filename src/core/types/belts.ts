/** Contrat partagé — tapis et aperçu de tracé. Voir ./index.ts. */
import type { ItemId } from './base';
import type { Direction, TileCoord } from './grid';

// ---------------------------------------------------------------------------
// Tapis (F1.2) — simulés par segments, jamais objet par objet
// ---------------------------------------------------------------------------
//
// Géométrie (vérité) : `tiles[i] = TILE_BELT` et `beltDirs[i]` = sens d'avance.
// Topologie + objets : `belts`, la décomposition CANONIQUE de la géométrie en
// segments, recalculée par la simulation après toute commande qui change la
// structure (voir docs/handoff/f1.2-tapis.md, « Segmentation canonique ») :
//
//   succ(t)     = tapis u sur la case de sortie de t, si beltDirs[u] n'est pas
//                 l'opposé de beltDirs[t] (deux tapis face à face : aucun succ).
//   feeders(t)  = { tapis p : succ(p) = t } ∪ { machines m : sortie(m) = t }.
//   t prolonge le segment de p  ⇔  feeders(t) = { p } exactement.
//   Sinon t commence un segment. Un cycle sans début commence à sa case
//   d'index minimal.
//
// Conséquence : tout objet entre dans un segment par sa QUEUE (début) et le
// quitte par sa TÊTE (fin) ; aucune insertion au milieu d'un segment.
//
// Positions : entiers, en unités de tapis. Une case = BELT_UNITS_PER_TILE
// unités ; un segment de L cases a une longueur len = L · BELT_UNITS_PER_TILE.
// Les objets sont rangés de la tête vers la queue (items[0] = le plus avancé) :
//   gaps[0] = distance de items[0] à la fin du segment (0 = arrivé en tête) ;
//   gaps[k] = distance de items[k − 1] à items[k] (k ≥ 1) ;
//   tailGap = distance du dernier objet (ou de la fin si vide) au début
//           = len − Σ gaps.
// Mouvement libre = on ne modifie qu'UN écart par tick (O(1) par segment).

// Splitter et tapis souterrain (F2.4) : des tapis (TILE_BELT) marqués dans
// `WorldState.beltKinds`.
//   - Splitter : forme son segment à lui seul, `next` = −1, `outs` = segments de
//     sortie. Il n'est alimenté que par l'arrière. Sorties : les tapis voisins
//     (3 au plus) parmi devant, droite, gauche qui repartent (devant : tout
//     sens sauf le retour ; côtés : flèche vers l'extérieur).
//   - Souterrain : le segment [entrée, sortie], long de `hidden` cases de plus.
//     L'entrée n'est alimentée que par l'arrière, la sortie que par l'entrée.

export const BELT_PLAIN = 0;
export const BELT_SPLITTER = 1;
export const BELT_TUNNEL_IN = 2;
export const BELT_TUNNEL_OUT = 3;

/** Identifiants à citer dans `unlocks` d'une recherche pour les verrouiller. */
export const SPLITTER_ID = 'splitter';
export const TUNNEL_ID = 'tunnel';

/** Longueur d'un segment en unités de tapis, cases souterraines comprises. */
export function segmentLength(seg: Readonly<BeltSegment>): number {
  return (seg.tiles.length + (seg.hidden ?? 0)) * BELT_UNITS_PER_TILE;
}

/**
 * Résolution des positions sur un tapis : unités par case (entier).
 * 120 = divisible par 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 40, 60.
 * Constante de format (pas un réglage de jeu) : vitesse et espacement sont
 * dans data/balance/belts.json.
 */
export const BELT_UNITS_PER_TILE = 120;

/**
 * Segment de tapis : chaîne maximale de cases où chaque case n'a qu'un seul
 * fournisseur, la précédente. JSON pur. Ne contient que de la géométrie et des
 * objets : rien qui dépende de GameData (vitesse, espacement).
 */
export interface BeltSegment {
  /**
   * Cases du segment (index de grille y · width + x), dans le sens d'avance :
   * tiles[0] = début (queue), tiles[L − 1] = fin (tête). L ≥ 1.
   * Pour k ≥ 1, tiles[k] est la case de sortie de tiles[k − 1].
   */
  tiles: number[];
  /**
   * Index dans `WorldState.belts` du segment qui reçoit les objets sortant
   * par la tête (celui qui commence en succ(tête)), ou −1 si aucun (fin de
   * ligne, case de sortie vide / bloc / machine / tapis face à face).
   * Peut désigner le segment lui-même (boucle fermée).
   */
  next: number;
  /** Souterrain : nombre de cases sous terre entre tiles[0] et tiles[1]. */
  hidden?: number;
  /** Splitter : index des segments de sortie (0 à 3), à la place de `next`. */
  outs?: number[];
  /** Splitter : sortie servie en premier au prochain objet (index dans `outs`). */
  turn?: number;
  /**
   * Splitter : filtre de chaque sortie de `outs` (même ordre) ; null = « le
   * reste ». Absent : aucun filtre, les sorties alternent.
   */
  filters?: Array<ItemId | null>;
  /** Objets, de la tête vers la queue. Même longueur que `gaps`. */
  items: ItemId[];
  /**
   * Écarts entiers ≥ 0 (voir en-tête de section). En régime normal
   * gaps[k] ≥ spacing pour k ≥ 1 ; une fusion de segments peut laisser
   * des écarts plus petits (jamais négatifs). Ils ne se rétablissent pas en
   * avançant (la file derrière l'objet mobile avance d'un bloc) : seulement
   * quand l'objet de devant quitte le segment par la tête (transfert vers
   * `next`). Sur une ligne bloquée, ils peuvent rester.
   */
  gaps: number[];
  /** len − Σ gaps, entier ≥ 0. Un objet n'entre en queue que si tailGap ≥ spacing. */
  tailGap: number;
}

/** Une case d'un tracé de tapis : position et sens d'avance. */
export interface BeltCell {
  x: number;
  y: number;
  dir: Direction;
}

/**
 * Aperçu du tracé en cours de glissé (état de vue, HORS WorldState, jamais une
 * commande). Produit par src/input, affiché par src/render via src/main.ts.
 * - `cells` : cases qui seront posées au relâcher (déjà tronquées avant
 *   l'obstacle), sens inclus ;
 * - `blocked` : première case refusée sur laquelle le doigt est passé
 *   (bloc, machine, hors grille ramené au bord), ou null.
 */
export interface BeltPreview {
  cells: BeltCell[];
  blocked: TileCoord | null;
  /** Zone à démolir (coins inclus), affichée en rouge. */
  area?: { from: TileCoord; to: TileCoord };
  /** La zone est copiée, pas démolie. */
  copy?: boolean;
}
