/**
 * Domaine rendu : objets sur les tapis.
 *
 * - Pool de Sprites (image de l'objet, sinon pastille teintée) : on n'en crée
 *   que lorsque le nombre d'objets visibles dépasse le maximum déjà atteint.
 * - À chaque image, pour chaque segment dont la boîte touche l'écran : position
 *   de chaque objet, extrapolée de min(alpha · speed, marge du premier objet
 *   mobile), puis projetée en isométrique.
 * - Niveau de détail : zoom < ITEMS_MIN_ZOOM → couche masquée.
 *
 * Lit `world` et `data`, ne les écrit jamais.
 */
import { Container, Sprite } from 'pixi.js';
import {
  BELT_UNITS_PER_TILE,
  segmentLength,
  TILE_SIZE,
  type GameData,
  type ItemId,
  type WorldState,
} from '../core/types';
import { ITEM_TEXTURE_SIZE, type BeltTextures } from './beltTextures';
import type { BeltsView } from './belts';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import type { SpriteSet } from './sprites';

/** Couleur d'un objet sans couleur dans les données (magenta, voyant exprès). */
export const ITEM_FALLBACK_COLOR = 0xe040fb;
/** Sous ce zoom (≈ 8 px CSS par case), les objets ne sont pas dessinés. */
export const ITEMS_MIN_ZOOM = 0.25;
/** Diamètre d'un objet en pixels monde (borné ; sinon = espacement minimal). */
const ITEM_MIN_SIZE = 10;
const ITEM_MAX_SIZE = 20;
/** Taille utilisée si l'équilibrage des tapis est absent (monde transitoire). */
const ITEM_DEFAULT_SIZE = 14;
/** Hauteur de la bande au-dessus du sol (px monde). */
const LIFT = 4;

const U = BELT_UNITS_PER_TILE;
const HALF_U = U / 2;
const HALF_TILE = TILE_SIZE / 2;
const DX = Int8Array.of(0, 1, 0, -1);
const DY = Int8Array.of(-1, 0, 1, 0);

export interface BeltItemsView {
  readonly layer: Container;
  /** Place les objets pour l'image courante. Appeler après `belts.sync()`. */
  update(alpha: number): void;
  /** Rectangle visible en pixels monde + zoom (changement de caméra seulement). */
  setView(minX: number, minY: number, maxX: number, maxY: number, zoom: number): void;
  destroy(): void;
}

export function createBeltItemsView(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  belts: BeltsView,
  textures: BeltTextures,
  sprites: SpriteSet,
): BeltItemsView {
  const width = world.grid.width;

  // Équilibrage lu dans les données (jamais en dur). Absent → pas d'extrapolation.
  const balance = data.balance.belts as GameData['balance']['belts'] | undefined;
  const speed = balance?.speed ?? 0;
  const spacing = balance?.spacing ?? 0;
  const itemSize =
    spacing > 0
      ? Math.min(ITEM_MAX_SIZE, Math.max(ITEM_MIN_SIZE, (spacing / U) * TILE_SIZE))
      : ITEM_DEFAULT_SIZE;
  const margin = itemSize / 2;

  // Table ItemId → couleur, précalculée (GameData ne change pas en partie).
  const colors = new Map<ItemId, number>();
  for (const def of data.items) colors.set(def.id, parseColor(def.color, ITEM_FALLBACK_COLOR));

  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  const pool: Sprite[] = [];
  let prevUsed = 0;

  // Vue : infinie tant que la caméra n'est pas connue.
  let vMinX = -Infinity;
  let vMinY = -Infinity;
  let vMaxX = Infinity;
  let vMaxY = Infinity;
  let tMinX = -Infinity;
  let tMinY = -Infinity;
  let tMaxX = Infinity;
  let tMaxY = Infinity;
  let detailed = true;

  const grow = (): Sprite => {
    const p = new Sprite();
    p.anchor.set(0.5);
    pool.push(p);
    layer.addChild(p);
    return p;
  };

  const update = (alpha: number): void => {
    if (!detailed) return;

    const segs = world.belts;
    const dirs = world.beltDirs;
    const entrySides = belts.entrySides;
    const bounds = belts.segmentBounds();
    const boundsCount = belts.segmentCount();
    const advance = alpha * speed;
    let used = 0;

    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      if (!seg) continue;
      const items = seg.items;
      const n = items.length;
      if (n === 0) continue;
      if (s < boundsCount) {
        const b = s * 4;
        if (
          (bounds[b + 2] ?? 0) < tMinX ||
          (bounds[b] ?? 0) > tMaxX ||
          (bounds[b + 3] ?? 0) < tMinY ||
          (bounds[b + 1] ?? 0) > tMaxY
        ) {
          continue;
        }
      }

      const segTiles = seg.tiles;
      const gaps = seg.gaps;
      const hidden = seg.hidden ?? 0;
      const lastTile = segTiles.length + hidden - 1;
      let p = segmentLength(seg);
      let moving = false;
      let ext = 0;

      for (let k = 0; k < n; k++) {
        const g = gaps[k] ?? 0;
        p -= g;
        if (!moving) {
          const slack = g - (k === 0 ? 0 : spacing);
          if (slack > 0) {
            moving = true;
            ext = advance < slack ? advance : slack;
          }
        }
        const pp = moving ? p + ext : p;

        let c = Math.floor(pp / U);
        if (c > lastTile) c = lastTile;
        else if (c < 0) c = 0;
        const o = pp - c * U;
        // Souterrain : entrée, cases cachées (non dessinées), sortie.
        if (hidden > 0 && c > 0 && c < lastTile) continue;
        const tile = segTiles[hidden > 0 && c > 0 ? 1 : c] ?? 0;
        const tx = tile % width;
        const ty = (tile - tx) / width;
        let x = tx * TILE_SIZE + HALF_TILE;
        let y = ty * TILE_SIZE + HALF_TILE;
        if (o < HALF_U) {
          // Du milieu du bord d'entrée vers le centre.
          const side = entrySides[tile] ?? 0;
          const f = ((HALF_U - o) / HALF_U) * HALF_TILE;
          x += (DX[side] ?? 0) * f;
          y += (DY[side] ?? 0) * f;
        } else {
          // Du centre vers le milieu du bord de sortie.
          const d = (dirs[tile] ?? 0) & 3;
          const f = ((o - HALF_U) / HALF_U) * HALF_TILE;
          x += (DX[d] ?? 0) * f;
          y += (DY[d] ?? 0) * f;
        }
        if (x < vMinX || x > vMaxX || y < vMinY || y > vMaxY) continue;

        const sprite = used < pool.length ? (pool[used] as Sprite) : grow();
        used++;
        const item = items[k] ?? '';
        const image = sprites.item(item);
        const texture = image ?? textures.item;
        if (sprite.texture !== texture) {
          sprite.texture = texture;
          sprite.width = itemSize;
          sprite.scale.y = sprite.scale.x;
        }
        sprite.tint = image ? 0xffffff : (colors.get(item) ?? ITEM_FALLBACK_COLOR);
        sprite.position.set(isoX(x, y), isoY(x, y) - LIFT);
        sprite.visible = true;
      }
    }

    for (let i = used; i < prevUsed; i++) {
      const sprite = pool[i];
      if (sprite) sprite.visible = false;
    }
    prevUsed = used;
  };

  const setView = (minX: number, minY: number, maxX: number, maxY: number, zoom: number): void => {
    vMinX = minX - margin;
    vMinY = minY - margin;
    vMaxX = maxX + margin;
    vMaxY = maxY + margin;
    tMinX = Math.floor(vMinX / TILE_SIZE);
    tMinY = Math.floor(vMinY / TILE_SIZE);
    tMaxX = Math.floor(vMaxX / TILE_SIZE);
    tMaxY = Math.floor(vMaxY / TILE_SIZE);
    const next = zoom >= ITEMS_MIN_ZOOM;
    if (next !== detailed) {
      detailed = next;
      layer.visible = next;
    }
  };

  return {
    layer,
    update,
    setView,
    destroy(): void {
      layer.destroy();
      pool.length = 0;
    },
  };
}
