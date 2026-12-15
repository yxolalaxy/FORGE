/**
 * Domaine rendu : l'île en zones (archipel ou carte Tiled), dessinée par
 * ./zones.ts.
 * - `sea` : au-dessus du sol et sous les constructions (teinte des îles) ;
 * - `fog` : brouillard par zone, icônes d'indice et ombres, au-dessus de tout.
 * Lit le monde, ne le modifie jamais.
 */
import type { Container, Renderer } from 'pixi.js';
import type { GameData, IslandQuery, WorldState } from '../core/types';
import type { SpriteSet } from './sprites';
import { createZoneIslandView } from './zones';

export interface IslandView {
  /** Mer : entre le sol et les tapis. */
  readonly sea: Container;
  /** Brouillard : au-dessus des constructions et du décor. */
  readonly fog: Container;
  /** Rectangle visible en pixels écran monde (projetés). */
  setView(minX: number, minY: number, maxX: number, maxY: number): void;
  sync(): void;
  destroy(): void;
}

export function createIslandView(
  world: Readonly<WorldState>,
  island: IslandQuery,
  renderer: Renderer,
  data: Readonly<GameData>,
  sprites: SpriteSet,
): IslandView {
  return createZoneIslandView(world, island, renderer, data, sprites);
}
