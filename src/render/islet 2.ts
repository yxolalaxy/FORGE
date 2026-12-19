/**
 * Domaine rendu : l'îlot au trésor, bâti en cubes (sable, puis herbe), avec un
 * cocotier et un petit coffre. Dessiné une fois, centré sur le point (0, 0).
 */
import { Container, Graphics } from 'pixi.js';
import { TILE_SIZE } from '../core/types';
import { isoX, isoY } from './iso';
import { drawCube } from './tiles';

const SAND = 0xe6cf8f;
const GRASS = 0x6fae45;
const SAND_LIFT = 12;
const GRASS_LIFT = 24;
/** Rayons en cases : plage, puis butte d'herbe. */
const SAND_RADIUS = 3.1;
const GRASS_RADIUS = 1.8;

const TRUNK = 0x8a5f36;
const TRUNK_DARK = 0x6b4626;
const LEAF = 0x2f8f45;
const LEAF_LIGHT = 0x49b25a;
const COCONUT = 0x5a3a1c;
const CHEST = 0x9a6331;
const CHEST_LID = 0xb57a3f;
const GOLD = 0xf2c14e;

/** Cocotier : pied au point (0, 0). */
function palm(): Graphics {
  const t = TILE_SIZE;
  const g = new Graphics();
  const steps = 7;
  const height = 3.6 * t;
  /** Point du tronc, courbé vers la gauche, à la fraction f de la hauteur. */
  const at = (f: number): [number, number] => [-t * f * f, -height * f];
  for (let k = 0; k < steps; k += 1) {
    const [x0, y0] = at(k / steps);
    const [x1, y1] = at((k + 1) / steps);
    const w0 = t * (0.22 - 0.1 * (k / steps));
    g.poly([x0 - w0, y0, x0 + w0, y0, x1 + w0 * 0.75, y1, x1 - w0 * 0.75, y1]).fill(k % 2 ? TRUNK_DARK : TRUNK);
  }
  const [hx, hy] = at(1);
  // Palmes : pointe (dx, dy) en cases, retombante.
  const fronds = [[-1.7, -0.3], [1.7, -0.3], [-1.3, 0.8], [1.4, 0.8], [-0.6, -1.1], [0.8, -1]] as const;
  fronds.forEach(([dx, dy], k) => {
    const ex = hx + dx * t;
    const ey = hy + dy * t;
    const mx = hx + dx * t * 0.5;
    const my = hy + dy * t * 0.5 - t * 0.7;
    g.moveTo(hx, hy)
      .quadraticCurveTo(mx, my - t * 0.3, ex, ey)
      .quadraticCurveTo(mx, my + t * 0.45, hx, hy)
      .fill(k % 2 ? LEAF_LIGHT : LEAF);
  });
  for (const [x, y] of [[-0.22, 0.12], [0.2, 0.16], [0, 0.34]] as const) g.circle(hx + x * t, hy + y * t, t * 0.2).fill(COCONUT);
  return g;
}

/** Petit coffre cerclé d'or : centre de sa base au point (0, 0). */
function chest(): Graphics {
  const w = TILE_SIZE * 0.6;
  const g = new Graphics();
  const box = (bottom: number, top: number, color: number): void => {
    g.poly([-w, -bottom, 0, w / 2 - bottom, 0, w / 2 - top, -w, -top]).fill({ color }).stroke({ width: 1, color: TRUNK_DARK });
    g.poly([w, -bottom, 0, w / 2 - bottom, 0, w / 2 - top, w, -top]).fill({ color: TRUNK }).stroke({ width: 1, color: TRUNK_DARK });
    g.poly([0, -w / 2 - top, w, -top, 0, w / 2 - top, -w, -top]).fill({ color }).stroke({ width: 1, color: TRUNK_DARK });
  };
  const body = w * 0.7;
  const lid = w * 1.05;
  box(0, body, CHEST);
  box(body, lid, CHEST_LID);
  // Cerclage le long du couvercle et serrure sur la face avant gauche.
  g.moveTo(-w, -body).lineTo(0, w / 2 - body).lineTo(w, -body).stroke({ width: 3, color: GOLD });
  g.circle(-w / 2, w / 4 - body, w * 0.16).fill(GOLD);
  return g;
}

export function createIslet(): Container {
  const t = TILE_SIZE;
  const out = new Container();
  const n = Math.ceil(SAND_RADIUS);
  // Diagonale par diagonale : les cubes de devant recouvrent ceux de derrière.
  for (let sum = -2 * n; sum <= 2 * n - 2; sum += 1) {
    for (let x = -n; x < n; x += 1) {
      const y = sum - x;
      if (y < -n || y >= n) continue;
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d > SAND_RADIUS) continue;
      const grass = d <= GRASS_RADIUS;
      const cube = drawCube(new Graphics(), grass ? GRASS : SAND, grass ? GRASS_LIFT : SAND_LIFT);
      cube.position.set(isoX(x * t, y * t), isoY(x * t, y * t));
      out.addChild(cube);
    }
  }
  /** Pose un décor au centre du dessus de la case (x, y). */
  const put = (item: Graphics, x: number, y: number, lift: number): void => {
    item.position.set(isoX((x + 0.5) * t, (y + 0.5) * t), isoY((x + 0.5) * t, (y + 0.5) * t) - lift);
    out.addChild(item);
  };
  put(palm(), -1, -1, GRASS_LIFT);
  put(chest(), 0, 0, GRASS_LIFT);
  return out;
}
