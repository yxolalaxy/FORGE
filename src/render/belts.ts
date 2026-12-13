/**
 * Domaine rendu : cases de tapis (F1.2).
 *
 * - Une vue par case tapis : un Sprite (texture partagée « droit / coin gauche /
 *   coin droit », cf. beltTextures.ts) tourné de dir · 90°. Les sprites sont
 *   créés à la première pose sur une case puis gardés pour cette case (cachés
 *   quand le tapis disparaît, jamais détruits en partie) : pool indexé par case.
 * - Resynchronisation seulement quand `world.revision` change : on recalcule le
 *   code de forme de chaque case (sens + forme) dans un tableau préalloué, on le
 *   compare à une copie fantôme et on ne touche qu'aux cases différentes.
 * - Forme d'une case = côté d'entrée (doc handoff, « Géométrie d'un objet ») :
 *   pour tiles[k] (k ≥ 1) d'un segment, côté de tiles[k − 1] ; pour tiles[0],
 *   si exactement un segment le désigne par `next`, côté de la tête de ce
 *   segment (coin en début de segment, ex. case coupée par une machine
 *   latérale ; boucle fermée ou coupée) ; sinon côté opposé à son sens.
 *   Sans cela le coin serait dessiné droit et les objets sauteraient d'un bord
 *   à l'autre (écart purement visuel, sans effet sur la sim). La même table
 *   `entrySides` sert aux objets (beltItems.ts) : cases et objets concordent. Une case tapis absente de `world.belts` (monde
 *   transitoire) est dessinée droite.
 * - Les sprites sont rangés par blocs de CHUNK × CHUNK cases ; le culling
 *   (changement de caméra seulement) masque des blocs entiers.
 * - Expose aussi, pour la couche d'objets, le côté d'entrée par case et la
 *   boîte englobante (en cases) de chaque segment, calculés à la même synchro.
 *
 * Lit `world`, ne l'écrit jamais. N'importe que ../core/types et pixi.js.
 */
import { Container, Sprite } from 'pixi.js';
import { TILE_BELT, TILE_SIZE, type WorldState } from '../core/types';
import {
  BELT_SHAPE_FROM_LEFT,
  BELT_SHAPE_FROM_RIGHT,
  BELT_SHAPE_STRAIGHT,
  type BeltTextures,
} from './beltTextures';

/** Côté d'un bloc de culling, en cases. */
const CHUNK = 16;
const HALF_TILE = TILE_SIZE / 2;
const QUARTER_TURN = Math.PI / 2;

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
  /** Conteneur des cases de tapis (entre tuiles et machines). */
  readonly layer: Container;
  /** Resynchronise si `world.revision` a changé. */
  sync(): void;
  /** Rectangle visible en cases (bornes incluses), appelé au changement de caméra. */
  setVisibleTiles(minX: number, minY: number, maxX: number, maxY: number): void;
  /** Côté d'entrée (Direction) de chaque case tapis, valide après `sync()`. */
  readonly entrySides: Int8Array;
  /**
   * Boîte englobante en cases de chaque segment de `world.belts`, valide après
   * `sync()` : [minX, minY, maxX, maxY] × segmentCount().
   */
  segmentBounds(): Int32Array;
  segmentCount(): number;
  destroy(): void;
}

export function createBeltsView(world: Readonly<WorldState>, textures: BeltTextures): BeltsView {
  const { width, height } = world.grid;
  const count = width * height;

  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  const chunksX = Math.ceil(width / CHUNK);
  const chunksY = Math.ceil(height / CHUNK);
  const chunks: Container[] = [];
  for (let i = 0; i < chunksX * chunksY; i++) {
    const c = new Container();
    c.eventMode = 'none';
    c.interactiveChildren = false;
    chunks.push(c);
    layer.addChild(c);
  }

  /** Code affiché par case : 0 = rien, sinon 1 + dir · 3 + forme. */
  const shadow = new Int8Array(count);
  const entrySides = new Int8Array(count);
  const sprites: (Sprite | null)[] = new Array<Sprite | null>(count).fill(null);
  let bounds = new Int32Array(64 * 4);
  /** Par segment : index de l'unique segment dont `next` le désigne (−1 aucun, −2 plusieurs). */
  let sources = new Int32Array(64);
  let segCount = 0;
  let lastRevision = -1;

  const acquire = (i: number): Sprite => {
    const existing = sprites[i];
    if (existing) return existing;
    const s = new Sprite(textures.shapes[BELT_SHAPE_STRAIGHT]);
    s.anchor.set(0.5);
    const x = i % width;
    const y = (i - x) / width;
    s.position.set(x * TILE_SIZE + HALF_TILE, y * TILE_SIZE + HALF_TILE);
    const chunk = chunks[Math.floor(y / CHUNK) * chunksX + Math.floor(x / CHUNK)];
    chunk?.addChild(s);
    sprites[i] = s;
    return s;
  };

  const sync = (): void => {
    const revision = world.revision;
    if (revision === lastRevision) return;
    lastRevision = revision;

    const tiles = world.tiles;
    const dirs = world.beltDirs;

    // 1. Par défaut : entrée opposée au sens (case droite ou début de segment).
    for (let i = 0; i < count; i++) {
      if (tiles[i] === TILE_BELT) {
        const d = (dirs[i] ?? 0) & 3;
        entrySides[i] = (d + 2) & 3;
      } else {
        entrySides[i] = 0;
      }
    }

    // 2. Cases intérieures des segments : entrée = côté de la case précédente.
    const belts = world.belts;
    segCount = belts.length;
    if (bounds.length < segCount * 4) bounds = new Int32Array(Math.max(segCount * 4, bounds.length * 2));
    if (sources.length < segCount) sources = new Int32Array(Math.max(segCount, sources.length * 2));
    // Source unique de chaque segment : −1 = aucune, −2 = plusieurs, sinon index.
    sources.fill(-1, 0, segCount);
    for (let s = 0; s < segCount; s++) {
      const nx = belts[s]?.next ?? -1;
      if (nx < 0 || nx >= segCount) continue;
      sources[nx] = sources[nx] === -1 ? s : -2;
    }
    for (let s = 0; s < segCount; s++) {
      const seg = belts[s];
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      if (seg) {
        const segTiles = seg.tiles;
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
          if (k > 0) {
            const side = sideTowards(x, y, prevX, prevY);
            if (side >= 0) entrySides[t] = side;
          }
          prevX = x;
          prevY = y;
        }
      }
      // Début désigné par le `next` d'exactement un segment (coin en tête de
      // segment, boucle fermée, boucle coupée) : entrée = côté de la tête de
      // cette source. Sinon (aucune source, ou plusieurs) : opposé au sens.
      const src = sources[s] ?? -1;
      const first = seg?.tiles[0];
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

    // 3. Codes voulus → sprites (seulement les cases qui changent).
    for (let i = 0; i < count; i++) {
      let code = 0;
      if (tiles[i] === TILE_BELT) {
        const d = (dirs[i] ?? 0) & 3;
        code = 1 + d * 3 + beltShapeFor(entrySides[i] ?? 0, d);
      }
      if (code === shadow[i]) continue;
      shadow[i] = code;
      if (code === 0) {
        const s = sprites[i];
        if (s) s.visible = false;
        continue;
      }
      const s = acquire(i);
      const d = Math.floor((code - 1) / 3);
      const shape = (code - 1) % 3;
      s.texture = textures.shapes[shape as 0 | 1 | 2];
      s.rotation = d * QUARTER_TURN;
      s.visible = true;
    }
  };

  const setVisibleTiles = (minX: number, minY: number, maxX: number, maxY: number): void => {
    for (let cy = 0; cy < chunksY; cy++) {
      for (let cx = 0; cx < chunksX; cx++) {
        const chunk = chunks[cy * chunksX + cx];
        if (!chunk) continue;
        const x0 = cx * CHUNK;
        const y0 = cy * CHUNK;
        const visible = x0 + CHUNK - 1 >= minX && x0 <= maxX && y0 + CHUNK - 1 >= minY && y0 <= maxY;
        if (chunk.visible !== visible) chunk.visible = visible;
      }
    }
  };

  return {
    layer,
    sync,
    setVisibleTiles,
    entrySides,
    segmentBounds: () => bounds,
    segmentCount: () => segCount,
    destroy(): void {
      layer.destroy({ children: true });
      sprites.fill(null);
    },
  };
}
