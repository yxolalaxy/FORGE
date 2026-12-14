/**
 * Domaine rendu : splitters et bouches de souterrain, en formes simples posées
 * sur le tapis (le souterrain recouvre les objets qui y entrent ou en sortent).
 * Resynchronisé seulement quand `world.revision` change. Lit `world`, ne
 * l'écrit jamais.
 */
import { Container, Graphics } from 'pixi.js';
import { BELT_SPLITTER, BELT_TUNNEL_IN, TILE_SIZE, type WorldState } from '../core/types';
import { isoX, isoY } from './iso';

const BODY_COLOR = 0x8a5f36;
const SPLITTER_COLOR = 0xffc54d;
const MOUTH_COLOR = 0x14161b;
const EDGE_COLOR = 0x3d2a14;
const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

export interface BeltMarksView {
  sync(): void;
  destroy(): void;
}

/** Point à (u, v) cases du centre, relatif au coin nord de la case, à la hauteur `lift`. */
function at(u: number, v: number, lift: number): [number, number] {
  const x = (0.5 + u) * TILE_SIZE;
  const y = (0.5 + v) * TILE_SIZE;
  return [isoX(x, y), isoY(x, y) - lift];
}

/** Flèche à plat (pointe vers `dir`), centrée sur (u, v). */
function arrow(g: Graphics, u: number, v: number, dir: number, lift: number): void {
  const fx = DX[dir as 0];
  const fy = DY[dir as 0];
  g.poly([
    ...at(u + fx * 0.16, v + fy * 0.16, lift),
    ...at(u - fx * 0.08 - fy * 0.14, v - fy * 0.08 + fx * 0.14, lift),
    ...at(u - fx * 0.08 + fy * 0.14, v - fy * 0.08 - fx * 0.14, lift),
  ])
    .fill(EDGE_COLOR);
}

function draw(kind: number, dir: number): Graphics {
  const g = new Graphics();
  const lift = kind === BELT_SPLITTER ? 8 : 12;
  const half = kind === BELT_SPLITTER ? 0.3 : 0.42;
  const top = [...at(-half, -half, lift), ...at(half, -half, lift), ...at(half, half, lift), ...at(-half, half, lift)];
  const color = kind === BELT_SPLITTER ? SPLITTER_COLOR : BODY_COLOR;
  g.poly([...at(-half, half, 0), ...at(half, half, 0), ...at(half, half, lift), ...at(-half, half, lift)]).fill(color).stroke({ width: 1, color: EDGE_COLOR });
  g.poly([...at(half, -half, 0), ...at(half, half, 0), ...at(half, half, lift), ...at(half, -half, lift)]).fill(color).stroke({ width: 1, color: EDGE_COLOR });
  g.poly(top).fill(color).stroke({ width: 2, color: EDGE_COLOR });
  if (kind === BELT_SPLITTER) {
    // Une entrée, trois flèches : devant, droite, gauche.
    arrow(g, DX[dir as 0] * 0.14, DY[dir as 0] * 0.14, dir, lift);
    arrow(g, DX[((dir + 1) % 4) as 0] * 0.14, DY[((dir + 1) % 4) as 0] * 0.14, (dir + 1) % 4, lift);
    arrow(g, DX[((dir + 3) % 4) as 0] * 0.14, DY[((dir + 3) % 4) as 0] * 0.14, (dir + 3) % 4, lift);
  } else {
    // Bouche sombre sur l'entrée, flèche : on voit si elle avale ou recrache.
    const side = kind === BELT_TUNNEL_IN ? (dir + 2) % 4 : dir;
    g.circle(...at(DX[side as 0] * 0.22, DY[side as 0] * 0.22, lift), TILE_SIZE * 0.14).fill(MOUTH_COLOR);
    arrow(g, -DX[side as 0] * 0.16, -DY[side as 0] * 0.16, dir, lift);
  }
  return g;
}

export function createBeltMarksView(world: Readonly<WorldState>, objects: Container): BeltMarksView {
  const views: Graphics[] = [];
  let revision = -1;
  const clear = (): void => {
    for (const g of views) g.destroy();
    views.length = 0;
  };
  return {
    sync() {
      if (world.revision === revision) return;
      revision = world.revision;
      clear();
      const { width } = world.grid;
      for (const key in world.beltKinds) {
        const i = Number(key);
        const x = i % width;
        const y = (i - x) / width;
        const g = draw(world.beltKinds[i] as number, world.beltDirs[i] ?? 0);
        g.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE));
        g.zIndex = x + y + 2;
        objects.addChild(g);
        views.push(g);
      }
    },
    destroy: clear,
  };
}
