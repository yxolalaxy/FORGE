/**
 * Formes de case d'un tapis et texture de pastille des objets sans image.
 * N'importe que pixi.js.
 */
import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';

export const BELT_SHAPE_STRAIGHT = 0;
export const BELT_SHAPE_FROM_LEFT = 1;
export const BELT_SHAPE_FROM_RIGHT = 2;

/** Côté de la texture de pastille avant mise à l'échelle. */
export const ITEM_TEXTURE_SIZE = 16;

export interface BeltTextures {
  /** Disque blanc cerclé de noir, teinté par objet. */
  readonly item: Texture;
  destroy(): void;
}

export function createBeltTextures(renderer: Renderer): BeltTextures {
  const r = ITEM_TEXTURE_SIZE / 2;
  const g = new Graphics();
  g.circle(r, r, r).fill(0x000000);
  g.circle(r, r, r - 2).fill(0xffffff);
  const item = renderer.generateTexture({
    target: g,
    frame: new Rectangle(0, 0, ITEM_TEXTURE_SIZE, ITEM_TEXTURE_SIZE),
    resolution: 8,
    antialias: true,
  });
  g.destroy();
  return { item, destroy: () => item.destroy(true) };
}
