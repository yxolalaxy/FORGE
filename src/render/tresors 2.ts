/**
 * Marqueurs des cartes au trésor : caches révélées (losange doré) et silhouette
 * qui clignote après une rumeur ou un indice. Lit le monde sans jamais le modifier.
 */
import { Container, Graphics } from 'pixi.js';
import { TILE_SIZE } from '../core/types';
import type { WorldState } from '../core/types';
import { isoX, isoY } from './iso';

const BLINK_MS = 350;
const GOLD = 0xf2c14e;

export interface TresorsView {
  readonly layer: Container;
  sync(): void;
  destroy(): void;
}

export function createTresorsView(world: Readonly<WorldState>): TresorsView {
  const layer = new Container();
  const caches = new Map<string, Graphics>();
  const flash = new Graphics().circle(0, 0, TILE_SIZE * 1.6).stroke({ width: 5, color: GOLD });
  flash.scale.set(1, 0.5);
  flash.visible = false;
  layer.addChild(flash);

  const place = (g: Graphics, x: number, y: number): void => {
    const px = (x + 0.5) * TILE_SIZE;
    const py = (y + 0.5) * TILE_SIZE;
    g.position.set(isoX(px, py), isoY(px, py));
  };

  return {
    layer,
    sync(): void {
      const t = world.tresors;
      const live = t?.flash !== undefined && world.tick < t.flash.jusqua;
      flash.visible = live && Math.floor(performance.now() / BLINK_MS) % 2 === 0;
      if (live && t?.flash) place(flash, t.flash.x, t.flash.y);
      for (const [region, c] of Object.entries(t?.caches ?? {})) {
        let g = caches.get(region);
        if (g === undefined) {
          const r = TILE_SIZE * 0.7;
          g = new Graphics().poly([0, -r, r, 0, 0, r / 2, -r, 0]).fill(GOLD).stroke({ width: 3, color: 0x5a3b0a });
          caches.set(region, g);
          layer.addChild(g);
        }
        g.visible = c.prise !== 1;
        place(g, c.x, c.y);
      }
    },
    destroy(): void {
      layer.destroy({ children: true });
      caches.clear();
    },
  };
}
