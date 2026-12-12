/**
 * FORGE — application des commandes (seul point d'écriture du monde hors `step`).
 *
 * Ordre de validation : voir les commentaires des commandes dans
 * src/core/types.ts. Une commande refusée n'a aucun effet (validation complète
 * avant toute écriture). `applyCommand` ne touche jamais `tick`.
 */
import { DEPOSIT_NONE, TILE_BLOCK, TILE_EMPTY, TILE_MACHINE } from '../core/types';
import type {
  Command,
  CommandRejectReason,
  CommandResult,
  GameData,
  PlaceMachineCommand,
  WorldState,
} from '../core/types';
import { findMachineDef } from './data';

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

/** Vrai si `dir` est une Direction valide (0..3), y compris pour une entrée non typée. */
function isDirection(dir: unknown): boolean {
  return dir === 0 || dir === 1 || dir === 2 || dir === 3;
}

/**
 * Valide une pose de machine sans rien modifier ; renvoie l'index de la case
 * ou la raison du refus (ordre de types.ts).
 */
export function validatePlaceMachine(
  world: Readonly<WorldState>,
  cmd: Readonly<PlaceMachineCommand>,
  data: Readonly<GameData>,
): number | CommandRejectReason {
  const def = typeof cmd.machine === 'string' ? findMachineDef(data, cmd.machine) : undefined;
  if (def === undefined) return 'unknownMachine';
  if (!isDirection(cmd.dir)) return 'invalidDirection';
  const i = tileIndex(world, cmd.x, cmd.y);
  if (typeof i === 'string') return i;
  if ((world.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) return 'occupied';
  switch (def.kind) {
    case 'extractor': {
      const k = world.deposits[i] ?? DEPOSIT_NONE;
      if (k === DEPOSIT_NONE) return 'noDeposit';
      const res = world.depositResources[k - 1];
      if (res === undefined || !(def.extracts ?? []).includes(res)) return 'wrongDeposit';
      return i;
    }
    default: {
      const unreachable: never = def.kind;
      return unreachable;
    }
  }
}

/** Applique une commande au monde (mutation en place) et renvoie un résultat explicite. */
export function applyCommand(world: WorldState, cmd: Command, data: Readonly<GameData>): CommandResult {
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
      const t = world.tiles[i] ?? TILE_EMPTY;
      if (t === TILE_EMPTY) return reject('empty');
      if (t === TILE_MACHINE) {
        const ms = world.machines;
        for (let j = 0; j < ms.length; j += 1) {
          const m = ms[j];
          if (m !== undefined && m.x === cmd.x && m.y === cmd.y) {
            ms.splice(j, 1);
            break;
          }
        }
      }
      world.tiles[i] = TILE_EMPTY;
      world.revision += 1;
      return OK;
    }
    case 'placeMachine': {
      const i = validatePlaceMachine(world, cmd, data);
      if (typeof i === 'string') return reject(i);
      world.tiles[i] = TILE_MACHINE;
      world.machines.push({
        id: world.nextEntityId,
        machine: cmd.machine,
        x: cmd.x,
        y: cmd.y,
        dir: cmd.dir,
        progress: 0,
        buffer: [],
      });
      world.nextEntityId += 1;
      world.revision += 1;
      return OK;
    }
    default: {
      const unreachable: never = cmd;
      return unreachable;
    }
  }
}
