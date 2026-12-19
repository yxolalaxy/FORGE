/**
 * Ambiance : mouettes qui traversent la carte, au-dessus de tout. Purement
 * visuel (horloge d'affichage), ne lit rien de la simulation.
 */
import { Container, Sprite, type Texture } from 'pixi.js';
import { TILE_SIZE } from '../core/types';
import { GULL_KEYS } from './terrainLook';
import { type SpriteSet } from './sprites';

const GULLS = 5;
const FRAME_MS = 130;
/** Vitesse de vol (px monde par seconde). */
const SPEED = 26;

export interface AmbientView {
  readonly layer: Container;
  sync(now: number): void;
}

export function createAmbientView(width: number, height: number, sprites: SpriteSet): AmbientView {
  const layer = new Container();
  const frames: Texture[] = GULL_KEYS.filter((k) => sprites.has(k)).map((k) => sprites.texture(k));
  if (frames.length === 0) return { layer, sync: () => undefined };
  // Écran iso de la carte : x de -hauteur à +largeur cases, y de 0 à (l + h) / 2 cases.
  const minX = -height * TILE_SIZE;
  const spanX = (width + height) * TILE_SIZE;
  const spanY = ((width + height) * TILE_SIZE) / 2;
  const gulls = Array.from({ length: GULLS }, (_, i) => {
    const sprite = new Sprite(frames[0]);
    sprite.anchor.set(0.5);
    sprite.scale.set(0.5);
    sprite.zIndex = 1e6;
    layer.addChild(sprite);
    const goingRight = i % 2 === 0;
    return { sprite, goingRight, phase: (i * 0.37) % 1, y: spanY * (0.15 + 0.7 * ((i * 0.618) % 1)), bob: i * 1.7 };
  });
  return {
    layer,
    sync(now) {
      const frame = Math.floor(now / FRAME_MS);
      for (const [i, g] of gulls.entries()) {
        const travel = (((now / 1000) * SPEED) / spanX + g.phase) % 1;
        g.sprite.x = minX + (g.goingRight ? travel : 1 - travel) * spanX;
        g.sprite.y = g.y + Math.sin(now / 900 + g.bob) * 10;
        g.sprite.scale.x = g.goingRight ? 0.5 : -0.5;
        g.sprite.texture = frames[(frame + i) % frames.length] as Texture;
      }
    },
  };
}
