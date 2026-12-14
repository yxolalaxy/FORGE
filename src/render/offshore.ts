/**
 * Domaine rendu : au large — la silhouette de l'îlot et le bateau du convoi à
 * quai, qui s'éloigne à son départ. Lit le monde, ne le modifie jamais.
 */
import { Container, Graphics, Text } from 'pixi.js';
import { TILE_SIZE, type IslandQuery, type WorldState } from '../core/types';
import { isoX, isoY } from './iso';

/** Durée du départ (ms) et distance parcourue (cases). */
const SAIL_MS = 3000;
const SAIL_TILES = 10;
/** Cases entre le bateau et la côte ouest. */
const DOCK_OFFSET = 2;
const PORT_ID = 'mini-port';
const FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

export interface OffshoreView {
  readonly layer: Container;
  sync(): void;
  destroy(): void;
}

function shape(icon: string, color: number, rx: number): Container {
  const s = TILE_SIZE;
  const out = new Container();
  const base = new Graphics().ellipse(0, 0, rx * s, (rx * s) / 2).fill(color);
  const text = new Text({ text: icon, style: { fontSize: s * 1.6, fontFamily: FONT } });
  text.anchor.set(0.5, 0.85);
  out.addChild(base, text);
  return out;
}

export function createOffshoreView(world: Readonly<WorldState>, island: IslandQuery): OffshoreView {
  const { layout, originX: ox, originY: oy } = island;
  const t = layout.tailleParcelle;
  const layer = new Container();
  const place = (c: Container, x: number, y: number): void => {
    c.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE));
  };

  const at = layout.parcels.findIndex((p) => p.speciale === 'ilot');
  const islet = shape('🏝️', 0x6b7a5a, 3);
  const found = layout.parcels[at];
  if (found) place(islet, ox + found.x * t + t / 2, oy + found.y * t + t / 2);
  layer.addChild(islet);

  const port = layout.parcels.find((p) => p.repere?.id === PORT_ID);
  const boat = shape('⛵', 0x8a5a36, 1.2);
  layer.addChild(boat);
  const dock = port?.repere ? { x: ox + port.x * t - DOCK_OFFSET, y: oy + port.y * t + port.repere.y + 1 } : null;
  boat.visible = false;

  /** Départ en cours : instant du début. */
  let sailing: number | null = null;
  let docked = false;
  let first = true;
  return {
    layer,
    sync(): void {
      const state = at < 0 ? 'cachee' : island.stateOf(at);
      islet.visible = state !== 'cachee';
      islet.alpha = state === 'reperee' ? 0.6 : 1;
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
      place(boat, dock.x - (sailing === null ? 0 : progress * SAIL_TILES), dock.y);
      boat.alpha = sailing === null ? 1 : 1 - progress;
    },
    destroy(): void {
      layer.destroy({ children: true });
    },
  };
}
