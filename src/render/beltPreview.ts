/**
 * Domaine rendu : aperçu du tracé de tapis en cours (F1.2).
 *
 * Couche au-dessus de tout (y compris les lignes de grille). Mise à jour
 * UNIQUEMENT quand `set()` est appelé (via RendererHandle.setBeltPreview) :
 * aucun coût par image. Pool de Sprites (mêmes textures que les tapis posés,
 * translucides et éclaircis) ; la case `blocked` est un carré rouge
 * translucide. On copie ce qui est utile, sans garder la référence reçue.
 *
 * Forme de chaque case : même règle que les tapis posés — entrée du côté de la
 * case précédente du tracé si elle est adjacente, sinon côté opposé au sens.
 *
 * N'importe que ../core/types et pixi.js.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE, type BeltPreview, type GridSize } from '../core/types';
import { BELT_SHAPE_STRAIGHT, type BeltTextures } from './beltTextures';
import { beltShapeFor, sideTowards } from './belts';

const PREVIEW_ALPHA = 0.6;
/** Teinte claire pour distinguer l'aperçu des tapis posés. */
const PREVIEW_TINT = 0xd6ecff;
const BLOCKED_COLOR = 0xe5484d;
const BLOCKED_ALPHA = 0.55;
const HALF_TILE = TILE_SIZE / 2;
const QUARTER_TURN = Math.PI / 2;

export interface BeltPreviewView {
  readonly layer: Container;
  set(preview: Readonly<BeltPreview> | null): void;
  destroy(): void;
}

export function createBeltPreviewView(grid: Readonly<GridSize>, textures: BeltTextures): BeltPreviewView {
  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;
  layer.visible = false;

  /** Chevrons du tracé, sous la case rouge. */
  const cellsLayer = new Container();
  layer.addChild(cellsLayer);
  const pool: Sprite[] = [];
  let shown = 0;

  const blocked = new Sprite(Texture.WHITE);
  blocked.tint = BLOCKED_COLOR;
  blocked.alpha = BLOCKED_ALPHA;
  blocked.width = TILE_SIZE;
  blocked.height = TILE_SIZE;
  blocked.visible = false;
  layer.addChild(blocked);

  const inGrid = (x: number, y: number): boolean =>
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < grid.width && y < grid.height;

  const acquire = (index: number): Sprite => {
    let s = pool[index];
    if (!s) {
      s = new Sprite(textures.shapes[BELT_SHAPE_STRAIGHT]);
      s.anchor.set(0.5);
      s.alpha = PREVIEW_ALPHA;
      s.tint = PREVIEW_TINT;
      pool.push(s);
      cellsLayer.addChild(s);
    }
    return s;
  };

  const set = (preview: Readonly<BeltPreview> | null): void => {
    let used = 0;
    if (preview) {
      const cells = preview.cells;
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
        const s = acquire(used);
        used++;
        s.texture = textures.shapes[beltShapeFor(entry, dir) as 0 | 1 | 2];
        s.rotation = dir * QUARTER_TURN;
        s.position.set(cell.x * TILE_SIZE + HALF_TILE, cell.y * TILE_SIZE + HALF_TILE);
        s.visible = true;
      }
    }
    for (let i = used; i < shown; i++) {
      const s = pool[i];
      if (s) s.visible = false;
    }
    shown = used;

    const b = preview?.blocked ?? null;
    if (b && inGrid(b.x, b.y)) {
      blocked.position.set(b.x * TILE_SIZE, b.y * TILE_SIZE);
      blocked.visible = true;
    } else {
      blocked.visible = false;
    }
    layer.visible = used > 0 || blocked.visible;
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
