/**
 * Domaine rendu : textures partagées des tapis (F1.2), générées UNE fois à l'init.
 *
 * - 3 formes de case, dessinées dans un repère local « sortie au nord »
 *   (la vue tourne le sprite de dir · 90°) :
 *     BELT_SHAPE_STRAIGHT   : entrée au sud (côté opposé à la sortie) ;
 *     BELT_SHAPE_FROM_LEFT  : entrée par le côté gauche (ouest local) ;
 *     BELT_SHAPE_FROM_RIGHT : entrée par le côté droit (est local).
 *   4 orientations × 3 formes = 3 textures + rotation : tout reste des Sprites,
 *   regroupés par Pixi en très peu d'appels de dessin.
 * - 1 texture d'objet : disque blanc cerclé de noir, teinté par objet
 *   (le cerne noir reste noir : lisible sur le tapis quelle que soit la couleur).
 *
 * Les textures sont rendues à haute résolution pour rester nettes au zoom max
 * (4 × densité 2 = 8 pixels physiques par pixel monde).
 *
 * N'importe que ../core/types et pixi.js.
 */
import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { TILE_SIZE } from '../core/types';

/** Couleur du tapis : gris-bleu moyen, distinct du fond (#1c1f26), des gisements
 *  (vert, gris clair, orange) et du bloc (#c8873a). */
export const BELT_COLOR = 0x4a5566;
/** Bords (rails) du tapis, plus sombres. */
export const BELT_RAIL_COLOR = 0x2b313b;
/** Chevrons de sens. */
export const BELT_CHEVRON_COLOR = 0x9fb0c6;

export const BELT_SHAPE_STRAIGHT = 0;
export const BELT_SHAPE_FROM_LEFT = 1;
export const BELT_SHAPE_FROM_RIGHT = 2;

/** Côté (en pixels monde) de la texture d'objet avant mise à l'échelle. */
export const ITEM_TEXTURE_SIZE = 16;

/** Résolution des textures générées (zoom max 4 × densité max 2). */
const TEXTURE_RESOLUTION = 8;

/** Bande du tapis : de BAND_MIN à BAND_MAX sur l'axe transverse. */
const BAND_MIN = 3;
const BAND_MAX = TILE_SIZE - 3;
const RAIL_W = 2;
const CHEVRON_W = 3;
const H = TILE_SIZE / 2;

export interface BeltTextures {
  /** Index = BELT_SHAPE_* */
  readonly shapes: readonly [Texture, Texture, Texture];
  readonly item: Texture;
  destroy(): void;
}

function drawStraight(g: Graphics): void {
  g.rect(BAND_MIN, 0, BAND_MAX - BAND_MIN, TILE_SIZE).fill(BELT_COLOR);
  g.rect(BAND_MIN, 0, RAIL_W, TILE_SIZE).fill(BELT_RAIL_COLOR);
  g.rect(BAND_MAX - RAIL_W, 0, RAIL_W, TILE_SIZE).fill(BELT_RAIL_COLOR);
  g.moveTo(H - 7, H + 4)
    .lineTo(H, H - 3)
    .lineTo(H + 7, H + 4)
    .stroke({ width: CHEVRON_W, color: BELT_CHEVRON_COLOR, cap: 'round', join: 'round' });
}

/** Coin, entrée par l'ouest local, sortie au nord. `mirror` : entrée par l'est. */
function drawCorner(g: Graphics, mirror: boolean): void {
  // x local → x dessiné (miroir vertical autour du centre si entrée à droite).
  const mx = (x: number): number => (mirror ? TILE_SIZE - x : x);
  // Union de la demi-bande d'entrée (horizontale) et de la demi-bande de sortie (verticale).
  g.poly([
    mx(0), BAND_MIN,
    mx(BAND_MIN), BAND_MIN,
    mx(BAND_MIN), 0,
    mx(BAND_MAX), 0,
    mx(BAND_MAX), BAND_MAX,
    mx(0), BAND_MAX,
  ]).fill(BELT_COLOR);
  // Rails extérieurs (côté opposé à l'entrée et côté opposé à la sortie).
  const outerX = mirror ? BAND_MIN : BAND_MAX - RAIL_W;
  g.rect(outerX, 0, RAIL_W, BAND_MAX).fill(BELT_RAIL_COLOR);
  const bottomX = mirror ? BAND_MIN : 0;
  g.rect(bottomX, BAND_MAX - RAIL_W, TILE_SIZE - BAND_MIN, RAIL_W).fill(BELT_RAIL_COLOR);
  // Rails intérieurs (petit angle rentrant).
  const innerX = mirror ? BAND_MAX - RAIL_W : BAND_MIN;
  g.rect(innerX, 0, RAIL_W, BAND_MIN + RAIL_W).fill(BELT_RAIL_COLOR);
  const innerHX = mirror ? BAND_MAX - RAIL_W : 0;
  g.rect(innerHX, BAND_MIN, BAND_MIN + RAIL_W, RAIL_W).fill(BELT_RAIL_COLOR);
  // Chevron dans la demi-case de sortie, vers le nord.
  g.moveTo(H - 6, 13)
    .lineTo(H, 7)
    .lineTo(H + 6, 13)
    .stroke({ width: CHEVRON_W, color: BELT_CHEVRON_COLOR, cap: 'round', join: 'round' });
  // Amorce de virage depuis l'entrée.
  g.moveTo(mx(5), H + 5)
    .lineTo(mx(H - 2), H + 5)
    .stroke({ width: CHEVRON_W - 1, color: BELT_CHEVRON_COLOR, cap: 'round', alpha: 0.6 });
}

export function createBeltTextures(renderer: Renderer): BeltTextures {
  const tileFrame = new Rectangle(0, 0, TILE_SIZE, TILE_SIZE);
  const bake = (draw: (g: Graphics) => void, frame: Rectangle): Texture => {
    const g = new Graphics();
    draw(g);
    const tex = renderer.generateTexture({
      target: g,
      frame,
      resolution: TEXTURE_RESOLUTION,
      antialias: true,
    });
    g.destroy();
    return tex;
  };

  const shapes: [Texture, Texture, Texture] = [
    bake(drawStraight, tileFrame),
    bake((g) => drawCorner(g, false), tileFrame),
    bake((g) => drawCorner(g, true), tileFrame),
  ];

  const r = ITEM_TEXTURE_SIZE / 2;
  const item = bake(
    (g) => {
      g.circle(r, r, r).fill(0x000000);
      g.circle(r, r, r - 2).fill(0xffffff);
    },
    new Rectangle(0, 0, ITEM_TEXTURE_SIZE, ITEM_TEXTURE_SIZE),
  );

  return {
    shapes,
    item,
    destroy(): void {
      for (const t of shapes) t.destroy(true);
      item.destroy(true);
    },
  };
}
