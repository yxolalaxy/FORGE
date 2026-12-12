/**
 * FORGE — générateur déterministe de commandes pour le banc d'essai.
 * Aucun hasard : damier (x + y pair) en ordre ligne par ligne, puis cases
 * impaires dans le même ordre si `count` dépasse le damier.
 */
import type { GridSize, PlaceTileCommand } from '../core/types';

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
