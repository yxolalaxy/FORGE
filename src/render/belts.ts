/**
 * Domaine rendu : cases de tapis.
 *
 * - Resynchronisation seulement quand `world.revision` change : côté d'entrée
 *   de chaque case tapis, boîte de chaque segment, et un sprite isométrique par
 *   case (créé à la demande, rendu quand le tapis disparaît). Coût
 *   proportionnel aux tapis posés, pas à la taille de la carte.
 * - Forme d'une case = côté d'entrée : pour tiles[k] (k ≥ 1) d'un segment, côté
 *   de tiles[k − 1] ; pour tiles[0], si exactement un segment le désigne par
 *   `next`, côté de la tête de ce segment ; sinon côté opposé à son sens. La
 *   même table `entrySides` sert aux objets (beltItems.ts).
 * - Animation : les sprites visibles changent d'image ensemble.
 *
 * Lit `world`, ne l'écrit jamais.
 */
import { Container, Sprite } from 'pixi.js';
import { TILE_BELT, TILE_SIZE, type WorldState } from '../core/types';
import { BELT_SHAPE_FROM_LEFT, BELT_SHAPE_FROM_RIGHT, BELT_SHAPE_STRAIGHT } from './beltTextures';
import { isoX, isoY } from './iso';
import { BELT_FRAMES, SPRITE_SCALE, type SpriteSet } from './sprites';

const DIRS = ['N', 'E', 'S', 'W'] as const;
/** Vitesse d'animation des images de tapis. */
const BELT_FPS = 15;
/** Ancre des images de tapis : px sous le coin sud de la case. */
const BELT_BELOW = 7;

/** Nom de l'image d'une case selon son côté d'entrée et son sens. */
export function beltPiece(entrySide: number, dir: number): string {
  const to = DIRS[dir & 3] as string;
  const from = DIRS[(entrySide + 2) & 3] as string;
  const turned = beltShapeFor(entrySide, dir) !== BELT_SHAPE_STRAIGHT;
  return turned ? `turn_${from}${to}` : `straight_${to}`;
}

/** Pose un sprite de tapis sur la case (x, y). */
export function placeBeltSprite(s: Sprite, x: number, y: number): void {
  s.scale.set(SPRITE_SCALE);
  s.position.set(isoX((x + 1) * TILE_SIZE, (y + 1) * TILE_SIZE), isoY((x + 1) * TILE_SIZE, (y + 1) * TILE_SIZE));
  s.zIndex = x + y;
}

export function setBeltAnchor(s: Sprite): void {
  if (s.texture.height > 1) s.anchor.set(0.5, (s.texture.height - BELT_BELOW) / s.texture.height);
}

/**
 * Forme d'une case selon son côté d'entrée et son sens (Direction 0..3).
 * Repère local « sortie au nord » : entrée à l'ouest local = coin gauche.
 */
export function beltShapeFor(entrySide: number, dir: number): number {
  const rel = (((entrySide - dir) % 4) + 4) % 4;
  if (rel === 3) return BELT_SHAPE_FROM_LEFT;
  if (rel === 1) return BELT_SHAPE_FROM_RIGHT;
  return BELT_SHAPE_STRAIGHT;
}

/** Côté (Direction) de la case voisine `to` vue depuis `from` ; −1 si non adjacentes. */
export function sideTowards(fromX: number, fromY: number, toX: number, toY: number): number {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (dx === 0 && dy === -1) return 0;
  if (dx === 1 && dy === 0) return 1;
  if (dx === 0 && dy === 1) return 2;
  if (dx === -1 && dy === 0) return 3;
  return -1;
}

export interface BeltsView {
  /** Conteneur des cases de tapis (entre sol et objets). */
  readonly layer: Container;
  /** Resynchronise si `world.revision` a changé. */
  sync(): void;
  /** Fait avancer les images des tapis (temps en ms). */
  animate(nowMs: number): void;
  /** Côté d'entrée (Direction) de chaque case tapis, valide après `sync()`. */
  readonly entrySides: Record<number, number>;
  /**
   * Boîte englobante en cases de chaque segment de `world.belts`, valide après
   * `sync()` : [minX, minY, maxX, maxY] × segmentCount().
   */
  segmentBounds(): Int32Array;
  segmentCount(): number;
  destroy(): void;
}

interface Cell {
  sprite: Sprite;
  piece: string;
  stamp: number;
}

export function createBeltsView(world: Readonly<WorldState>, sprites?: SpriteSet): BeltsView {
  const { width, height } = world.grid;

  const layer = new Container({ sortableChildren: true });
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  const entrySides: Record<number, number> = {};
  const cells = new Map<number, Cell>();
  let bounds = new Int32Array(64 * 4);
  /** Par segment : index de l'unique segment dont `next` le désigne (−1 aucun, −2 plusieurs). */
  let sources = new Int32Array(64);
  let segCount = 0;
  let lastRevision = -1;
  let frame = 0;
  let stamp = 0;

  const sync = (): void => {
    const revision = world.revision;
    if (revision === lastRevision) return;
    lastRevision = revision;
    stamp += 1;

    const tiles = world.tiles;
    const dirs = world.beltDirs;
    for (const key in entrySides) delete entrySides[key];

    // 1. Cases intérieures des segments : entrée = côté de la case précédente.
    const belts = world.belts;
    segCount = belts.length;
    if (bounds.length < segCount * 4) bounds = new Int32Array(Math.max(segCount * 4, bounds.length * 2));
    if (sources.length < segCount) sources = new Int32Array(Math.max(segCount, sources.length * 2));
    sources.fill(-1, 0, segCount);
    for (let s = 0; s < segCount; s++) {
      const nx = belts[s]?.next ?? -1;
      if (nx < 0 || nx >= segCount) continue;
      sources[nx] = sources[nx] === -1 ? s : -2;
    }
    for (let s = 0; s < segCount; s++) {
      const segTiles = belts[s]?.tiles ?? [];
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      let prevX = 0;
      let prevY = 0;
      for (let k = 0; k < segTiles.length; k++) {
        const t = segTiles[k] ?? 0;
        const x = t % width;
        const y = (t - x) / width;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        // Par défaut : entrée opposée au sens (début de segment).
        const side = k > 0 ? sideTowards(x, y, prevX, prevY) : -1;
        entrySides[t] = side >= 0 ? side : (((dirs[t] ?? 0) + 2) & 3);
        prevX = x;
        prevY = y;
      }
      // Début désigné par le `next` d'exactement un segment (coin en tête de
      // segment, boucle) : entrée = côté de la tête de cette source.
      const src = sources[s] ?? -1;
      const first = segTiles[0];
      if (src >= 0 && first !== undefined) {
        const srcTiles = belts[src]?.tiles;
        const head = srcTiles?.[srcTiles.length - 1];
        if (head !== undefined) {
          const fx = first % width;
          const hx = head % width;
          const side = sideTowards(fx, (first - fx) / width, hx, (head - hx) / width);
          if (side >= 0) entrySides[first] = side;
        }
      }
      const b = s * 4;
      bounds[b] = minX;
      bounds[b + 1] = minY;
      bounds[b + 2] = maxX;
      bounds[b + 3] = maxY;
    }

    // 2. Sprites des cases tapis.
    for (const key in tiles) {
      if (tiles[key] !== TILE_BELT) continue;
      const i = Number(key);
      const d = (dirs[i] ?? 0) & 3;
      const entry = entrySides[i] ?? ((d + 2) & 3);
      entrySides[i] = entry;
      let cell = cells.get(i);
      if (!cell) {
        cell = { sprite: new Sprite(), piece: '', stamp };
        const x = i % width;
        placeBeltSprite(cell.sprite, x, (i - x) / width);
        layer.addChild(cell.sprite);
        cells.set(i, cell);
      }
      cell.stamp = stamp;
      cell.piece = beltPiece(entry, d);
      const texture = sprites?.belt(cell.piece)[frame];
      if (texture) {
        cell.sprite.texture = texture;
        setBeltAnchor(cell.sprite);
      }
    }
    for (const [i, cell] of cells) {
      if (cell.stamp === stamp) continue;
      cell.sprite.destroy();
      cells.delete(i);
    }
  };

  const animate = (nowMs: number): void => {
    // Images jouées à rebours : ainsi la bande avance dans le sens des objets.
    const next = BELT_FRAMES - 1 - (Math.floor((nowMs * BELT_FPS) / 1000) % BELT_FRAMES);
    if (next === frame || !sprites) return;
    frame = next;
    for (const cell of cells.values()) {
      const texture = sprites.belt(cell.piece)[frame];
      if (texture) cell.sprite.texture = texture;
    }
  };

  return {
    layer,
    sync,
    animate,
    entrySides,
    segmentBounds: () => bounds,
    segmentCount: () => segCount,
    destroy(): void {
      layer.destroy({ children: true });
      cells.clear();
    },
  };
}
