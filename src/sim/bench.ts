/**
 * FORGE — générateur déterministe de commandes pour le banc d'essai.
 * Aucun hasard : damier (x + y pair) en ordre ligne par ligne, puis cases
 * impaires dans le même ordre si `count` dépasse le damier.
 */
import { DEPOSIT_NONE, TILE_EMPTY } from '../core/types';
import type {
  GameData,
  GridSize,
  MachineDef,
  PlaceMachineCommand,
  PlaceTileCommand,
  ResourceId,
  WorldState,
} from '../core/types';

export function benchPlaceCommands(grid: Readonly<GridSize>, count: number): PlaceTileCommand[] {
  const { width, height } = grid;
  const n = Number.isFinite(count) ? Math.floor(Math.max(0, count)) : 0;
  const target = Math.min(n, width * height);
  const out: PlaceTileCommand[] = [];
  for (const parity of [0, 1]) {
    for (let y = 0; y < height && out.length < target; y++) {
      for (let x = 0; x < width && out.length < target; x++) {
        if ((x + y) % 2 === parity) out.push({ type: 'placeTile', x, y });
      }
    }
  }
  return out;
}

/**
 * Commandes de pose d'extracteurs pour le banc d'essai (`?benchx=N`).
 * Parcourt les cases ligne par ligne, garde celles qui portent un gisement et
 * sont vides, et pour chacune le premier extracteur (ordre de data.machines)
 * compatible ; sortie vers l'est. Au plus `count` commandes, toutes valides
 * sur le monde fourni.
 */
export function benchExtractorCommands(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  count: number,
): PlaceMachineCommand[] {
  const n = Number.isFinite(count) ? Math.floor(Math.max(0, count)) : 0;
  const out: PlaceMachineCommand[] = [];
  const { width, height } = world.grid;
  for (let y = 0; y < height && out.length < n; y++) {
    for (let x = 0; x < width && out.length < n; x++) {
      const i = y * width + x;
      const k = world.deposits[i] ?? DEPOSIT_NONE;
      if (k === DEPOSIT_NONE || (world.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) continue;
      const res = world.depositResources[k - 1];
      if (res === undefined) continue;
      const def = data.machines.find((m) => compatible(m, res));
      if (def !== undefined) out.push({ type: 'placeMachine', machine: def.id, x, y, dir: 1 });
    }
  }
  return out;
}

function compatible(def: Readonly<MachineDef>, res: ResourceId): boolean {
  switch (def.kind) {
    case 'extractor':
      return (def.extracts ?? []).includes(res);
    default: {
      const unreachable: never = def.kind;
      return unreachable;
    }
  }
}
