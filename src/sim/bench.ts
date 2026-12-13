/**
 * FORGE — générateur déterministe de commandes pour le banc d'essai.
 * Aucun hasard : damier (x + y pair) en ordre ligne par ligne, puis cases
 * impaires dans le même ordre si `count` dépasse le damier.
 */
import { DEPOSIT_NONE, TILE_EMPTY } from '../core/types';
import type {
  BeltCell,
  Command,
  GameData,
  GridSize,
  MachineDef,
  PlaceMachineCommand,
  PlaceTileCommand,
  ResourceId,
  WorldState,
} from '../core/types';
import { applyCommand } from './commands';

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
    case 'crafter':
    case 'lab':
      return false;
    default: {
      const unreachable: never = def.kind;
      return unreachable;
    }
  }
}

/**
 * Ticks à simuler (par commandes et `step`) avant la mesure de `?benchb=N`,
 * pour que les boucles soient chargées (≥ 4 000 objets pour 16 boucles sur la
 * grille 64×64 par défaut et data/ actuelles : ≈ 4 600 objets, ≈ 75 % de la
 * capacité) et la plupart des objets encore en mouvement.
 */
export const BENCH_BELT_PREWARM_TICKS = 2400;

/**
 * Commandes du banc d'essai des tapis (`?benchb=N`). Motif déterministe de
 * période 4 lignes, au plus floor(height / 4) boucles. Boucle j (y0 = 4j) :
 * ligne y0 vers l'est, (w−1, y0) et (w−1, y0+1) vers le sud, ligne y0+2 vers
 * l'ouest, (0, y0+2) et (0, y0+1) vers le nord ⇒ cycle de 2w + 2 cases, en UNE
 * commande placeBelts par boucle. Puis un extracteur (premier compatible de
 * data.machines) sur chaque case à gisement compatible et vide des lignes
 * y0+1 (1 ≤ x ≤ w−2) et y0+3, sortie au nord. Chaque commande est vérifiée
 * sur un clone : toutes sont acceptées sur le monde fourni (une boucle dont une
 * case est occupée est omise, ainsi que ses extracteurs).
 */
export function benchBeltCommands(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  rings: number,
): Command[] {
  const { width: w, height: h } = world.grid;
  const want = Number.isFinite(rings) ? Math.floor(Math.max(0, rings)) : 0;
  const count = Math.min(want, Math.floor(h / 4));
  const out: Command[] = [];
  if (count === 0 || w < 2) return out;
  const sim = JSON.parse(JSON.stringify(world)) as WorldState;
  const placed: number[] = [];
  for (let j = 0; j < count; j += 1) {
    const y0 = 4 * j;
    const cells: BeltCell[] = [];
    for (let x = 0; x < w - 1; x += 1) cells.push({ x, y: y0, dir: 1 });
    cells.push({ x: w - 1, y: y0, dir: 2 });
    cells.push({ x: w - 1, y: y0 + 1, dir: 2 });
    for (let x = w - 1; x > 0; x -= 1) cells.push({ x, y: y0 + 2, dir: 3 });
    cells.push({ x: 0, y: y0 + 2, dir: 0 });
    cells.push({ x: 0, y: y0 + 1, dir: 0 });
    const cmd: Command = { type: 'placeBelts', cells };
    if (applyCommand(sim, cmd, data).ok) {
      out.push(cmd);
      placed.push(y0);
    }
  }
  for (const y0 of placed) {
    for (const [y, x0, x1] of [
      [y0 + 1, 1, w - 2],
      [y0 + 3, 0, w - 1],
    ] as const) {
      if (y >= h) continue;
      for (let x = x0; x <= x1; x += 1) {
        const i = y * w + x;
        const k = sim.deposits[i] ?? DEPOSIT_NONE;
        if (k === DEPOSIT_NONE || (sim.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) continue;
        const res = sim.depositResources[k - 1];
        if (res === undefined) continue;
        const def = data.machines.find((m) => compatible(m, res));
        if (def === undefined) continue;
        const cmd: Command = { type: 'placeMachine', machine: def.id, x, y, dir: 0 };
        if (applyCommand(sim, cmd, data).ok) out.push(cmd);
      }
    }
  }
  return out;
}
