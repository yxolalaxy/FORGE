/**
 * Domaine rendu : au large — l'îlot au trésor et le bateau du convoi à
 * quai, qui s'éloigne à son départ. Lit le monde, ne le modifie jamais.
 */
import { AlphaFilter, Container } from 'pixi.js';
import { TILE_SIZE, type IslandQuery, type WorldState } from '../core/types';
import { isoX, isoY } from './iso';
import { createIslet } from './islet';
import type { SpriteSet } from './sprites';

/** Durée du départ (ms) et distance parcourue (cases). */
const SAIL_MS = 3000;
const SAIL_TILES = 10;
/** Cases entre le bateau et la côte ouest. */
const DOCK_OFFSET = 2;
const PORT_ID = 'mini-port';
export interface OffshoreView {
  readonly layer: Container;
  sync(): void;
  destroy(): void;
}

/** Image d'emprise a × b agrandie, centrée sur le point (0, 0). */
function shape(sprites: SpriteSet, key: string, scale: number): Container {
  const image = sprites.make(key);
  const [a, b] = sprites.footprint(key);
  image.scale.set(image.scale.x * scale);
  image.position.set(((a - b) / 2) * TILE_SIZE * scale, ((a + b) / 4) * TILE_SIZE * scale);
  const out = new Container();
  out.addChild(image);
  return out;
}

/**
 * Quai du bateau près du port (coin relatif (rx, ry) de son bloc) et direction
 * du large. Grille : à l'ouest. Carte Tiled : la mer la plus proche du bloc.
 */
function dockOf(island: IslandQuery, rx: number, ry: number): { x: number; y: number; dx: number; dy: number } {
  const x = island.originX + rx;
  const y = island.originY + ry;
  if (island.layout.zones === undefined) return { x: x - rx % island.layout.tailleParcelle - DOCK_OFFSET, y: y + 1, dx: -1, dy: 0 };
  for (let d = 1; d <= 3 * SAIL_TILES; d += 1) {
    for (const [dx, dy] of [[-1, 0], [0, 1], [1, 0], [0, -1]] as const) {
      const sx = x + (dx > 0 ? 1 : 0) + dx * d;
      const sy = y + (dy > 0 ? 1 : 0) + dy * d;
      if (island.parcelAt(sx, sy) < 0) return { x: sx + dx * DOCK_OFFSET, y: sy + dy * DOCK_OFFSET, dx, dy };
    }
  }
  return { x: x - DOCK_OFFSET, y: y + 1, dx: -1, dy: 0 };
}

export function createOffshoreView(world: Readonly<WorldState>, island: IslandQuery, sprites: SpriteSet): OffshoreView {
  const { layout, originX: ox, originY: oy } = island;
  const t = layout.tailleParcelle;
  const layer = new Container();
  const place = (c: Container, x: number, y: number): void => {
    c.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE));
  };

  const at = layout.parcels.findIndex((p) => p.speciale === 'ilot');
  const islet = createIslet();
  // Îlot seulement repéré : voilé d'un bloc, sans voir les cubes à travers.
  const veil = new AlphaFilter({ alpha: 0.6 });
  const veiled = [veil];
  const clear: AlphaFilter[] = [];
  let shownState = '';
  const found = layout.parcels[at];
  // Carte Tiled : au centre de sa zone en mer.
  if (found?.centre) place(islet, ox + found.centre.x + 0.5, oy + found.centre.y + 0.5);
  else if (found) place(islet, ox + found.x * t + t / 2, oy + found.y * t + t / 2);
  layer.addChild(islet);

  const port = layout.parcels.find((p) => p.repere?.id === PORT_ID);
  const boat = shape(sprites, 'landmarks/boat', 1);
  layer.addChild(boat);
  const dock = port?.repere ? dockOf(island, port.x * t + port.repere.x, port.y * t + port.repere.y) : null;
  boat.visible = false;

  /** Départ en cours : instant du début. */
  let sailing: number | null = null;
  let docked = false;
  let first = true;
  return {
    layer,
    sync(): void {
      const state = at < 0 ? 'cachee' : island.stateOf(at);
      if (state !== shownState) {
        shownState = state;
        islet.visible = state !== 'cachee';
        islet.filters = state === 'reperee' ? veiled : clear;
      }
      if (dock === null) return;
      const here = world.convoi !== undefined && world.convoi.retour === undefined;
      if (here !== docked) {
        sailing = !here && !first ? performance.now() : null;
        docked = here;
      }
      first = false;
      const progress = sailing === null ? 0 : (performance.now() - sailing) / SAIL_MS;
      if (progress >= 1) sailing = null;
      boat.visible = docked || sailing !== null;
      if (!boat.visible) return;
      const run = sailing === null ? 0 : progress * SAIL_TILES;
      place(boat, dock.x + dock.dx * run, dock.y + dock.dy * run);
      boat.alpha = sailing === null ? 1 : 1 - progress;
    },
    destroy(): void {
      layer.destroy({ children: true });
      veil.destroy();
    },
  };
}
