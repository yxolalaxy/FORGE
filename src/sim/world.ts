/**
 * FORGE — état du monde et pas de simulation.
 *
 * Règles (voir docs/handoff/f0.1-socle.md) :
 * - N'importe que `../core/types` : aucun DOM, horloge, hasard, rendu ni UI.
 * - Pas fixe de TICK_RATE ticks/s ; `step` mute le monde en place.
 * - Déterministe : même séquence d'appels => même état.
 */
import type { WorldState } from '../core/types';

/** Crée un monde vierge, sérialisable en JSON pur. */
export function createWorld(): WorldState {
  return { tick: 0 };
}

/** Avance la simulation d'un tick (mutation en place). */
export function step(world: WorldState): void {
  world.tick += 1;
}
