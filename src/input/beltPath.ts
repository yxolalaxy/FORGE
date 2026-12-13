/**
 * Tracé de tapis (F1.2) : fonctions pures, sans DOM, testables en node.
 * N'importe que ../core/types. Lecture seule de `world.grid` et `world.tiles`.
 *
 * Un tracé est un chemin 4-connexe de cases distinctes, posables (vides ou déjà
 * tapis). Il est tronqué AVANT le premier obstacle (bloc, machine, hors grille) :
 * l'obstacle est renvoyé à part (`blocked`) pour l'aperçu en rouge.
 */
import { NATURE_NONE, TILE_BELT, TILE_EMPTY } from '../core/types';
import type { BeltCell, Direction, TileCoord, WorldState } from '../core/types';

/** Vrai si la case est dans la grille, constructible, et vide ou déjà tapis. */
export function isBeltPlaceable(
  world: Readonly<WorldState>,
  x: number,
  y: number,
  natureAt?: NatureAt,
  /** Cases constructibles (île : parcelles défrichées) ; défaut : toutes. */
  buildable?: (x: number, y: number) => boolean,
): boolean {
  const { width, height } = world.grid;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  if (buildable && !buildable(x, y)) return false;
  const kind = world.tiles[y * width + x] ?? TILE_EMPTY;
  if (kind === TILE_EMPTY) return !natureAt || natureAt(x, y) === NATURE_NONE;
  return kind === TILE_BELT;
}

/** Décor d'une case (obstacle tant qu'il n'est pas retiré). */
export type NatureAt = (x: number, y: number) => number;

function indexOfCoord(path: readonly TileCoord[], x: number, y: number): number {
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    if (p.x === x && p.y === y) return i;
  }
  return -1;
}

/**
 * Ajoute la case visée au tracé :
 * - tracé vide : la cible devient la première case si elle est posable, sinon
 *   elle est l'obstacle ;
 * - cible déjà dans le tracé : retour arrière, le tracé est tronqué après elle ;
 * - sinon on marche depuis la dernière case vers la cible, d'abord sur l'axe x
 *   puis sur l'axe y (les sauts diagonaux ou rapides sont comblés en L). Si la
 *   marche repasse sur une case du tracé, le tracé est tronqué à cette case et
 *   la marche continue (jamais de doublon). La marche s'arrête avant la
 *   première case non posable, renvoyée dans `blocked`.
 * Ne modifie pas `path` (renvoie un nouveau tableau, coordonnées copiées).
 */
export function extendBeltPath(
  path: readonly TileCoord[],
  target: TileCoord,
  world: Readonly<WorldState>,
  natureAt?: NatureAt,
  /** Cases acceptées (défaut : règle des tapis ; les câbles passent partout). */
  placeable: (x: number, y: number) => boolean = (x, y) => isBeltPlaceable(world, x, y, natureAt),
): { path: TileCoord[]; blocked: TileCoord | null } {
  const out: TileCoord[] = path.map((p) => ({ x: p.x, y: p.y }));
  const tx = target.x;
  const ty = target.y;

  if (out.length === 0) {
    if (placeable(tx, ty)) return { path: [{ x: tx, y: ty }], blocked: null };
    return { path: out, blocked: { x: tx, y: ty } };
  }

  const back = indexOfCoord(out, tx, ty);
  if (back >= 0) {
    out.length = back + 1;
    return { path: out, blocked: null };
  }

  const last = out[out.length - 1]!;
  let cx = last.x;
  let cy = last.y;
  // Garde-fou : une marche L ne dépasse jamais |dx| + |dy| pas.
  const maxSteps = Math.abs(tx - cx) + Math.abs(ty - cy);
  for (let s = 0; s < maxSteps; s++) {
    let nx = cx;
    let ny = cy;
    if (cx !== tx) nx += tx > cx ? 1 : -1;
    else if (cy !== ty) ny += ty > cy ? 1 : -1;
    else break;

    if (!placeable(nx, ny)) {
      return { path: out, blocked: { x: nx, y: ny } };
    }
    const again = indexOfCoord(out, nx, ny);
    if (again >= 0) out.length = again + 1;
    else out.push({ x: nx, y: ny });
    cx = nx;
    cy = ny;
  }
  return { path: out, blocked: null };
}

/** Sens de a vers b (cases voisines) ; axe dominant sinon ; null si a = b. */
function directionBetween(a: TileCoord, b: TileCoord): Direction | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/**
 * Sens de chaque case : vers la suivante ; la dernière continue tout droit
 * (même sens que l'avant-dernière) ; une case seule prend `fallbackDir`.
 * Tracé vide → [].
 */
export function beltCellsFromPath(path: readonly TileCoord[], fallbackDir: Direction): BeltCell[] {
  const n = path.length;
  const cells: BeltCell[] = new Array<BeltCell>(n);
  let prevDir: Direction = fallbackDir;
  for (let i = 0; i < n; i++) {
    const p = path[i]!;
    let dir: Direction = prevDir;
    if (i + 1 < n) dir = directionBetween(p, path[i + 1]!) ?? prevDir;
    cells[i] = { x: p.x, y: p.y, dir };
    prevDir = dir;
  }
  return cells;
}
