/**
 * Domaine rendu : blocs posés (TILE_BLOCK), petits cubes isométriques dans la
 * couche des objets. Coût proportionnel aux blocs posés ; rien tant que
 * `world.revision` ne change pas.
 */
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { TILE_BLOCK, TILE_SIZE, type GameData, type WorldState } from '../core/types';
import { isoX, isoY } from './iso';
import type { SpriteLooks, SpriteSet } from './sprites';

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

const STAND_COLOR = 0xb9b2a3;
const STAND_LIFT = 10;

/** Socle d'exposition : petit piédestal portant l'image (ou le symbole) de la trouvaille. */
function standShape(icon: string, image?: Texture): Container {
  const out = new Container();
  const base = drawCube(new Graphics(), STAND_COLOR, STAND_LIFT);
  const symbol = image
    ? new Sprite(image)
    : new Text({ text: icon, style: { fontSize: TILE_SIZE * 0.8, fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' } });
  if (image) symbol.scale.set(TILE_SIZE / Math.max(image.width, image.height));
  symbol.anchor.set(0.5, 1);
  symbol.position.set(0, TILE_SIZE / 2 - STAND_LIFT + 4);
  out.addChild(base, symbol);
  return out;
}

export function createTilesView(
  world: Readonly<WorldState>,
  objects: Container,
  data?: Readonly<GameData>,
  sprites?: SpriteSet,
  looks?: Readonly<SpriteLooks>,
): TilesView {
  const standImage = (stand: string): Texture | undefined => {
    const key = looks?.collection[stand];
    return sprites?.has(key) ? sprites.texture(key) : undefined;
  };
  const { width } = world.grid;
  const cubes = new Map<number, { view: Container; stand: string }>();
  let lastRevision = -1;

  const sync = (): void => {
    if (world.revision === lastRevision) return;
    lastRevision = world.revision;
    const tiles = world.tiles;
    for (const [i, cube] of cubes) {
      if (tiles[i] === TILE_BLOCK && (world.socles?.[i] ?? '') === cube.stand) continue;
      cube.view.destroy({ children: true });
      cubes.delete(i);
    }
    for (const key in tiles) {
      const i = Number(key);
      if (tiles[i] !== TILE_BLOCK || cubes.has(i)) continue;
      const x = i % width;
      const y = (i - x) / width;
      const stand = world.socles?.[i] ?? '';
      const cube = stand
        ? standShape(data?.trouvailles?.find((t) => t.id === stand)?.icone ?? '?', standImage(stand))
        : drawCube(new Graphics(), BLOCK_COLOR, BLOCK_LIFT);
      cube.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE));
      cube.zIndex = x + y + 2;
      objects.addChild(cube);
      cubes.set(i, { view: cube, stand });
    }
  };

  return {
    sync,
    destroy(): void {
      for (const cube of cubes.values()) cube.view.destroy({ children: true });
      cubes.clear();
    },
  };
}
