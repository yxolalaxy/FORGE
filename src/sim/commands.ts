/**
 * FORGE — application des commandes (seul point d'écriture des tuiles).
 *
 * Ordre de validation (docs/handoff/f0.3-tuiles.md) :
 *   1. coordonnées entières, sinon 'invalidCoord' ;
 *   2. dans la grille, sinon 'outOfBounds' ;
 *   3. 'occupied' (pose) / 'empty' (suppression).
 * Une commande refusée n'a aucun effet. `applyCommand` ne touche jamais `tick`.
 */
import { TILE_BLOCK, TILE_EMPTY } from '../core/types';
import type { CommandResult, Command, CommandRejectReason, WorldState } from '../core/types';

/** Résultat de succès partagé, gelé pour qu'aucun appelant ne puisse le muter. */
const OK: CommandResult = Object.freeze({ ok: true } as const);

function reject(reason: CommandRejectReason): CommandResult {
  return { ok: false, reason };
}

/** Index de la case (x, y) si valide, sinon la raison du refus. */
export function tileIndex(
  world: Readonly<WorldState>,
  x: number,
  y: number,
): number | CommandRejectReason {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'invalidCoord';
  const { width, height } = world.grid;
  if (x < 0 || y < 0 || x >= width || y >= height) return 'outOfBounds';
  return y * width + x;
}

/** Applique une commande au monde (mutation en place) et renvoie un résultat explicite. */
export function applyCommand(world: WorldState, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'noop':
      return OK;
    case 'placeTile': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      if ((world.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) return reject('occupied');
      world.tiles[i] = TILE_BLOCK;
      world.revision += 1;
      return OK;
    }
    case 'removeTile': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      if ((world.tiles[i] ?? TILE_EMPTY) === TILE_EMPTY) return reject('empty');
      world.tiles[i] = TILE_EMPTY;
      world.revision += 1;
      return OK;
    }
    default: {
      const unreachable: never = cmd;
      return unreachable;
    }
  }
}
