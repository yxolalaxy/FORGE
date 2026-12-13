/**
 * Domaine rendu : aperçu du tracé de tapis en cours. Mis à jour seulement quand
 * `set()` est appelé. Sprites de tapis translucides ; case refusée en rouge.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { TILE_SIZE, type BeltPreview, type GridSize } from '../core/types';
import { beltPiece, placeBeltSprite, setBeltAnchor, sideTowards } from './belts';
import { isoX, isoY } from './iso';
import type { SpriteSet } from './sprites';

const PREVIEW_ALPHA = 0.65;
const PREVIEW_TINT = 0xd6ecff;
const BLOCKED_COLOR = 0xe5484d;
const BLOCKED_ALPHA = 0.55;
const COPY_COLOR = 0x5aa9e6;

export interface BeltPreviewView {
  readonly layer: Container;
  set(preview: Readonly<BeltPreview> | null): void;
  destroy(): void;
}

export function createBeltPreviewView(grid: Readonly<GridSize>, sprites: SpriteSet): BeltPreviewView {
  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;
  layer.visible = false;

  const cellsLayer = new Container({ sortableChildren: true });
  layer.addChild(cellsLayer);
  const pool: Sprite[] = [];
  let shown = 0;

  const t = TILE_SIZE;
  const blocked = new Graphics().poly([0, 0, t, t / 2, 0, t, -t, t / 2]).fill(BLOCKED_COLOR);
  blocked.alpha = BLOCKED_ALPHA;
  blocked.visible = false;
  layer.addChild(blocked);
  const zone = new Graphics();
  layer.addChild(zone);

  const inGrid = (x: number, y: number): boolean =>
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < grid.width && y < grid.height;

  const set = (preview: Readonly<BeltPreview> | null): void => {
    let used = 0;
    const cells = preview?.cells ?? [];
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell || !inGrid(cell.x, cell.y)) continue;
      const dir = cell.dir & 3;
      let entry = (dir + 2) & 3;
      const prev = i > 0 ? cells[i - 1] : undefined;
      if (prev) {
        const side = sideTowards(cell.x, cell.y, prev.x, prev.y);
        if (side >= 0) entry = side;
      }
      let s = pool[used];
      if (!s) {
        s = new Sprite();
        s.alpha = PREVIEW_ALPHA;
        s.tint = PREVIEW_TINT;
        pool.push(s);
        cellsLayer.addChild(s);
      }
      used++;
      const texture = sprites.belt(beltPiece(entry, dir))[0];
      if (texture) s.texture = texture;
      setBeltAnchor(s);
      placeBeltSprite(s, cell.x, cell.y);
      s.visible = true;
    }
    for (let i = used; i < shown; i++) {
      const s = pool[i];
      if (s) s.visible = false;
    }
    shown = used;

    const b = preview?.blocked ?? null;
    blocked.visible = b !== null && inGrid(b.x, b.y);
    if (b) blocked.position.set(isoX(b.x * t, b.y * t), isoY(b.x * t, b.y * t));
    zone.clear();
    const area = preview?.area;
    if (area && inGrid(area.from.x, area.from.y) && inGrid(area.to.x, area.to.y)) {
      const x0 = Math.min(area.from.x, area.to.x) * t;
      const y0 = Math.min(area.from.y, area.to.y) * t;
      const x1 = (Math.max(area.from.x, area.to.x) + 1) * t;
      const y1 = (Math.max(area.from.y, area.to.y) + 1) * t;
      zone
        .poly([isoX(x0, y0), isoY(x0, y0), isoX(x1, y0), isoY(x1, y0), isoX(x1, y1), isoY(x1, y1), isoX(x0, y1), isoY(x0, y1)])
        .fill({ color: preview.copy ? COPY_COLOR : BLOCKED_COLOR, alpha: 0.3 })
        .stroke({ width: 2, color: preview.copy ? COPY_COLOR : BLOCKED_COLOR });
    }
    layer.visible = used > 0 || blocked.visible || area !== undefined;
  };

  return {
    layer,
    set,
    destroy(): void {
      layer.destroy({ children: true });
      pool.length = 0;
    },
  };
}
