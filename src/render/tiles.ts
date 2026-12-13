/**
 * Domaine rendu : blocs posés (TILE_BLOCK), petits cubes isométriques dans la
 * couche des objets. Coût proportionnel aux blocs posés ; rien tant que
 * `world.revision` ne change pas.
 */
import { Container, Graphics } from 'pixi.js';
import { TILE_BLOCK, TILE_SIZE, type WorldState } from '../core/types';
import { isoX, isoY } from './iso';

/** Cube posé sur la case d'origine (0, 0), coins en coordonnées projetées. */
export function drawCube(g: Graphics, color: number, lift: number): Graphics {
  const t = TILE_SIZE;
  const shade = (f: number): number =>
    (Math.round(((color >> 16) & 255) * f) << 16) |
    (Math.round(((color >> 8) & 255) * f) << 8) |
    Math.round((color & 255) * f);
  g.poly([-t, t / 2, 0, t, 0, t - lift, -t, t / 2 - lift]).fill(shade(0.6));
  g.poly([t, t / 2, 0, t, 0, t - lift, t, t / 2 - lift]).fill(shade(0.8));
  g.poly([0, -lift, t, t / 2 - lift, 0, t - lift, -t, t / 2 - lift]).fill(color);
  return g;
}

const BLOCK_COLOR = 0xd99a4e;
const BLOCK_LIFT = 14;

export interface TilesView {
  sync(): void;
  destroy(): void;
}

export function createTilesView(world: Readonly<WorldState>, objects: Container): TilesView {
  const { width } = world.grid;
  const cubes = new Map<number, Graphics>();
  let lastRevision = -1;

  const sync = (): void => {
    if (world.revision === lastRevision) return;
    lastRevision = world.revision;
    const tiles = world.tiles;
    for (const [i, cube] of cubes) {
      if (tiles[i] === TILE_BLOCK) continue;
      cube.destroy();
      cubes.delete(i);
    }
    for (const key in tiles) {
      const i = Number(key);
      if (tiles[i] !== TILE_BLOCK || cubes.has(i)) continue;
      const x = i % width;
      const y = (i - x) / width;
      const cube = drawCube(new Graphics(), BLOCK_COLOR, BLOCK_LIFT);
      cube.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE));
      cube.zIndex = x + y;
      objects.addChild(cube);
      cubes.set(i, cube);
    }
  };

  return {
    sync,
    destroy(): void {
      for (const cube of cubes.values()) cube.destroy();
      cubes.clear();
    },
  };
}
