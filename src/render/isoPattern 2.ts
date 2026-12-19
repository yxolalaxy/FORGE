/** Motif rectangulaire répétable de tuiles losanges (fond d'herbe, mer). */
import { Container, Graphics, Rectangle, Sprite, type Renderer, type Texture } from 'pixi.js';
import { TILE_SIZE } from '../core/types';

/** Débord d'une tuile sur ses voisines : sans lui, les bords adoucis laissent des stries. */
export const TILE_BLEED = 1 + 2 / TILE_SIZE;

/**
 * Motif de `k` × `k` rectangles d'une case (2·TILE_SIZE × TILE_SIZE) : `tile`
 * donne l'image du losange centré en (u·TILE_SIZE, v·TILE_SIZE / 2), u + v
 * pair. Le losange (0, 0) tombe sur le coin du motif.
 */
export function isoPattern(renderer: Renderer, k: number, background: number, tile: (u: number, v: number) => Texture): Texture {
  const w = 2 * TILE_SIZE * k;
  const h = TILE_SIZE * k;
  const period = 2 * k;
  const pattern = new Container();
  // Fond uni sous le motif : masque les jointures.
  pattern.addChild(new Graphics().rect(0, 0, w, h).fill(background));
  for (let v = 0; v <= period; v += 1) {
    for (let u = v % 2; u <= period; u += 2) {
      const s = new Sprite(tile(u % period, v % period));
      s.anchor.set(0.5);
      s.width = 2 * TILE_SIZE * TILE_BLEED;
      s.height = TILE_SIZE * TILE_BLEED;
      s.position.set(u * TILE_SIZE, (v * TILE_SIZE) / 2);
      pattern.addChild(s);
    }
  }
  // `repeat` dès la création : réglé après coup, il n'atteint pas le GPU (bandes étirées).
  const texture = renderer.generateTexture({ target: pattern, frame: new Rectangle(0, 0, w, h), resolution: 2, textureSourceOptions: { addressMode: 'repeat' } });
  pattern.destroy({ children: true });
  return texture;
}
