/**
 * Icônes des événements régionaux sur la carte : épave à ramasser, amas du
 * filon. Lit le monde sans jamais le modifier.
 */
import { Container, Text } from 'pixi.js';
import { TILE_SIZE } from '../core/types';
import type { GameData, WorldState } from '../core/types';
import { isoX, isoY } from './iso';

export interface EvenementsView {
  readonly layer: Container;
  sync(): void;
  destroy(): void;
}

export function createEvenementsView(world: Readonly<WorldState>, data: Readonly<GameData>): EvenementsView {
  const layer = new Container();
  const icons = new Map<string, Text>();
  return {
    layer,
    sync(): void {
      const live = new Set<string>();
      for (const def of data.evenements?.evenements ?? []) {
        const a = world.evenements?.regions[def.region]?.actif;
        if (a === undefined || (def.effet === 'epave' && a.prise === 1)) continue;
        live.add(def.region);
        let t = icons.get(def.region);
        if (t === undefined) {
          t = new Text({ text: def.icone, style: { fontSize: 44 } });
          t.anchor.set(0.5, 1);
          icons.set(def.region, t);
          layer.addChild(t);
        }
        const side = def.effet === 'filon' ? (def.filon?.cote ?? 1) : 1;
        const px = (a.x + side / 2) * TILE_SIZE;
        const py = (a.y + side / 2) * TILE_SIZE;
        t.position.set(isoX(px, py), isoY(px, py));
      }
      for (const [region, t] of icons) t.visible = live.has(region);
    },
    destroy(): void {
      layer.destroy({ children: true });
      icons.clear();
    },
  };
}
