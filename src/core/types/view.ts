/** Contrat partagé — états de vue : outil de construction et caméra. Voir ./index.ts. */
import type { MachineId } from './base';
import type { Blueprint } from './commands';
import type { Direction } from './grid';

// ---------------------------------------------------------------------------
// Outil de construction — état d'interface, HORS WorldState, jamais une commande
// ---------------------------------------------------------------------------

/**
 * Outil choisi dans la barre d'outils (src/ui) et appliqué au tap (src/input).
 * - 'block'    : case vide → placeTile ; case TILE_BLOCK → removeTile ;
 *                autre (machine, tapis) → rien.
 * - 'machine'  : case vide → placeMachine(machine, dir) ; occupée → rien.
 * - 'belt'     : (F1.2) tap sur case vide → placeBelts([{x, y, dir}]) ;
 *                tap sur un tapis → placeBelts([{x, y, (sens actuel + 1) % 4}])
 *                (rotation horaire) ; tap sur bloc/machine → rien.
 *                Glissé à un doigt / bouton gauche → tracé, UNE commande
 *                placeBelts au relâcher (voir f1.2-tapis.md, « Geste de tracé »).
 *                `dir` sert à la pose d'une case isolée.
 * - 'demolish' : case occupée (bloc, machine ou tapis) → removeTile ; vide → rien.
 *                Glissé → zone rectangulaire, UNE commande removeArea au
 *                relâcher (la vue se déplace à deux doigts).
 *
 * Outils de la vue énergie (seuls utilisés quand elle est active) :
 * - 'inspect'    : aucune commande (le tap affiche le réseau) ; glissé = pan.
 * - 'cable'      : tap sur case sans câble → placeCables ; glissé = tracé, UNE
 *                  commande placeCables au relâcher, sans obstacle.
 * - 'cableErase' : tap sur un câble → removeCables ; glissé = tracé de retrait.
 */
export type BuildTool =
  /** Hors mode construction : aucun tap ne construit (le décor se retire encore). */
  | { kind: 'none' }
  | { kind: 'block' }
  | { kind: 'machine'; machine: MachineId; dir: Direction }
  | { kind: 'belt'; dir: Direction }
  | { kind: 'splitter'; dir: Direction }
  /** Se pose en glissant de l'entrée à la sortie. */
  | { kind: 'tunnel' }
  | { kind: 'demolish' }
  /** Encadrer une zone pour en faire un plan (aucune commande). */
  | { kind: 'copy' }
  /** Tap : pose le plan copié, coin nord-ouest sur la case. */
  | { kind: 'paste'; blueprint: Blueprint }
  | { kind: 'inspect' }
  | { kind: 'cable' }
  | { kind: 'cableErase' };

// ---------------------------------------------------------------------------
// Vue (caméra) — état d'affichage, HORS WorldState, jamais une commande
// ---------------------------------------------------------------------------
//
// Espaces de coordonnées :
// - écran : pixels CSS relatifs au coin haut-gauche du canvas (pas les pixels
//   physiques : le rendu utilise autoDensity) ;
// - monde : pixels monde ; la tuile (tx, ty) occupe
//   [tx·TILE_SIZE, (tx+1)·TILE_SIZE[ × [ty·TILE_SIZE, (ty+1)·TILE_SIZE[ ;
//   la grille entière occupe [0, width·TILE_SIZE] × [0, height·TILE_SIZE].
//
// Formules de référence (les fonctions pures de src/input/camera.ts et la
// transformation appliquée par le rendu doivent les respecter à l'identique) :
//   monde → écran : sx = (wx − camera.x) · camera.zoom + viewport.width  / 2
//                   sy = (wy − camera.y) · camera.zoom + viewport.height / 2
//   écran → monde : wx = camera.x + (sx − viewport.width  / 2) / camera.zoom
//                   wy = camera.y + (sy − viewport.height / 2) / camera.zoom
//   monde → tuile : tx = floor(wx / TILE_SIZE), ty = floor(wy / TILE_SIZE)

/** Côté d'une tuile en pixels monde (= pixels CSS à zoom 1). */
export const TILE_SIZE = 32;

/** Zoom minimal (dézoom max) : 0,2 → 6,4 px CSS par tuile, grille 64 ≈ 410 px. */
export const CAMERA_MIN_ZOOM = 0.2;

/** Zoom maximal : 4 → 128 px CSS par tuile. */
export const CAMERA_MAX_ZOOM = 4;

/**
 * Projection entre les axes du monde (pixels de grille, ceux de la caméra) et
 * ceux de l'écran, à zoom 1. Linéaire.
 */
export interface Projection {
  toScreen(v: { x: number; y: number }): { x: number; y: number };
  toWorld(v: { x: number; y: number }): { x: number; y: number };
}

/** Point 2D (écran ou monde selon le contexte, nombres réels). */
export interface Vec2 {
  x: number;
  y: number;
}

/** Taille de la zone d'affichage, en pixels CSS. */
export interface Viewport {
  width: number;
  height: number;
}

/**
 * Caméra 2D. État de vue : ne fait pas partie de WorldState, n'est pas
 * sauvegardé avec le monde, n'est jamais modifié par une commande.
 *
 * Invariants (garantis par clampCamera) :
 * - CAMERA_MIN_ZOOM ≤ zoom ≤ CAMERA_MAX_ZOOM ;
 * - 0 ≤ x ≤ grid.width·TILE_SIZE et 0 ≤ y ≤ grid.height·TILE_SIZE
 *   (le centre de l'écran reste au-dessus de la grille).
 */
export interface Camera {
  /** Abscisse monde (pixels monde) affichée au centre de l'écran. */
  x: number;
  /** Ordonnée monde (pixels monde) affichée au centre de l'écran. */
  y: number;
  /** Pixels CSS par pixel monde. */
  zoom: number;
}
