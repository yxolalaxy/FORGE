/**
 * FORGE — état du monde et pas de simulation.
 *
 * Règles (voir docs/handoff/f0.1-socle.md) :
 * - N'importe que `../core/types` : aucun DOM, horloge, hasard, rendu ni UI.
 * - Pas fixe de TICK_RATE ticks/s ; `step` mute le monde en place.
 * - Déterministe : même séquence d'appels => même état.
 */
import { DEFAULT_GRID_SIZE } from '../core/types';
import type { GridSize, WorldState } from '../core/types';

/**
 * Crée un monde vierge, sérialisable en JSON pur.
 * `grid` est toujours une copie de `size` (jamais la référence de la constante).
 */
export function createWorld(size: Readonly<GridSize> = DEFAULT_GRID_SIZE): WorldState {
  return { tick: 0, grid: { width: size.width, height: size.height } };
}

/** Avance la simulation d'un tick (mutation en place). */
export function step(world: WorldState): void {
  world.tick += 1;
}
