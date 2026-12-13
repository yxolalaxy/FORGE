import { describe, expect, it } from 'vitest';
import {
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  TILE_SIZE,
  type Camera,
  type GridSize,
  type Vec2,
  type Viewport,
} from '../../src/core/types';
import {
  centerCamera,
  clampCamera,
  panCamera,
  screenToTile,
  screenToWorld,
  worldToScreen,
  worldToTile,
  zoomCameraAt,
  ISO_PROJECTION,
} from '../../src/input/camera';

const GRID: GridSize = { width: 64, height: 64 };
const W = GRID.width * TILE_SIZE;
const H = GRID.height * TILE_SIZE;
const VP: Viewport = { width: 800, height: 600 };

function expectVecClose(actual: Vec2, expected: Vec2, digits = 9): void {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
}

function freeze<T extends object>(o: T): T {
  return Object.freeze({ ...o });
}

const cameras: Camera[] = [
  { x: W / 2, y: H / 2, zoom: 1 },
  { x: 100, y: 1500, zoom: 0.35 },
  { x: 1999.5, y: 3, zoom: 3.7 },
  { x: 0, y: H, zoom: CAMERA_MIN_ZOOM },
  { x: W, y: 0, zoom: CAMERA_MAX_ZOOM },
];
const viewports: Viewport[] = [VP, { width: 390, height: 844 }, { width: 1920, height: 1080 }, { width: 1, height: 1 }];
const points: Vec2[] = [
  { x: 0, y: 0 },
  { x: 123.25, y: 456.75 },
  { x: -50, y: 2000 },
  { x: 389, y: 843 },
];

describe('input/camera — conversions écran ↔ monde', () => {
  it('aller-retour worldToScreen(screenToWorld(p)) ≈ p', () => {
    for (const c of cameras) {
      for (const vp of viewports) {
        for (const p of points) {
          expectVecClose(worldToScreen(c, vp, screenToWorld(c, vp, p)), p, 6);
        }
      }
    }
  });

  it('aller-retour screenToWorld(worldToScreen(w)) ≈ w', () => {
    for (const c of cameras) {
      for (const vp of viewports) {
        for (const w of points) {
          expectVecClose(screenToWorld(c, vp, worldToScreen(c, vp, w)), w, 6);
        }
      }
    }
  });

  it('le centre du viewport correspond à (camera.x, camera.y)', () => {
    for (const c of cameras) {
      for (const vp of viewports) {
        expectVecClose(screenToWorld(c, vp, { x: vp.width / 2, y: vp.height / 2 }), { x: c.x, y: c.y });
        expectVecClose(worldToScreen(c, vp, { x: c.x, y: c.y }), { x: vp.width / 2, y: vp.height / 2 });
      }
    }
  });

  it('respecte les formules de référence de types.ts', () => {
    const c: Camera = { x: 300, y: 200, zoom: 2 };
    // sx = (wx − cx)·z + vw/2
    expect(worldToScreen(c, VP, { x: 310, y: 190 })).toEqual({ x: 420, y: 280 });
    // wx = cx + (sx − vw/2)/z
    expect(screenToWorld(c, VP, { x: 420, y: 280 })).toEqual({ x: 310, y: 190 });
  });

  it('un pixel écran vaut 1/zoom pixel monde', () => {
    const c: Camera = { x: 500, y: 500, zoom: 4 };
    const a = screenToWorld(c, VP, { x: 10, y: 10 });
    const b = screenToWorld(c, VP, { x: 11, y: 12 });
    expectVecClose({ x: b.x - a.x, y: b.y - a.y }, { x: 0.25, y: 0.5 });
  });
});

describe('input/camera — tuile sous le doigt', () => {
  const c: Camera = { x: W / 2, y: H / 2, zoom: 1 };

  it('tuile au centre de l’écran à zoom 1', () => {
    expect(screenToTile(c, VP, { x: VP.width / 2, y: VP.height / 2 }, GRID)).toEqual({ x: 32, y: 32 });
  });

  it('bords d’une tuile : bord gauche/haut inclus, bord droit/bas exclu', () => {
    expect(worldToTile({ x: 0, y: 0 }, GRID)).toEqual({ x: 0, y: 0 });
    expect(worldToTile({ x: TILE_SIZE - 0.001, y: TILE_SIZE - 0.001 }, GRID)).toEqual({ x: 0, y: 0 });
    expect(worldToTile({ x: TILE_SIZE, y: TILE_SIZE }, GRID)).toEqual({ x: 1, y: 1 });
    expect(worldToTile({ x: 5 * TILE_SIZE + TILE_SIZE / 2, y: 7 * TILE_SIZE }, GRID)).toEqual({ x: 5, y: 7 });
    expect(worldToTile({ x: W - 0.001, y: H - 0.001 }, GRID)).toEqual({ x: 63, y: 63 });
  });

  it('null hors grille (x ou y < 0, ≥ width/height)', () => {
    expect(worldToTile({ x: -0.001, y: 10 }, GRID)).toBeNull();
    expect(worldToTile({ x: 10, y: -0.001 }, GRID)).toBeNull();
    expect(worldToTile({ x: W, y: 10 }, GRID)).toBeNull();
    expect(worldToTile({ x: 10, y: H }, GRID)).toBeNull();
    expect(worldToTile({ x: -1e9, y: 1e9 }, GRID)).toBeNull();
  });

  it('null pour des coordonnées non finies', () => {
    expect(worldToTile({ x: Number.NaN, y: 0 }, GRID)).toBeNull();
    expect(worldToTile({ x: 0, y: Number.POSITIVE_INFINITY }, GRID)).toBeNull();
  });

  it('screenToTile renvoie null quand le doigt est hors de la grille', () => {
    const corner: Camera = { x: 0, y: 0, zoom: 1 };
    // haut-gauche de l'écran = monde (−400, −300)
    expect(screenToTile(corner, VP, { x: 0, y: 0 }, GRID)).toBeNull();
    expect(screenToTile(corner, VP, { x: VP.width / 2, y: VP.height / 2 }, GRID)).toEqual({ x: 0, y: 0 });
  });

  it('respecte une grille non carrée', () => {
    const g: GridSize = { width: 8, height: 4 };
    expect(worldToTile({ x: 7 * TILE_SIZE, y: 3 * TILE_SIZE }, g)).toEqual({ x: 7, y: 3 });
    expect(worldToTile({ x: 7 * TILE_SIZE, y: 4 * TILE_SIZE }, g)).toBeNull();
  });

  it('screenToTile = worldToTile ∘ screenToWorld à zoom quelconque', () => {
    const z: Camera = { x: 700, y: 900, zoom: 2.5 };
    for (const p of points) {
      expect(screenToTile(z, VP, p, GRID)).toEqual(worldToTile(screenToWorld(z, VP, p), GRID));
    }
  });
});

describe('input/camera — clampCamera', () => {
  it('borne le zoom aux deux extrémités', () => {
    expect(clampCamera({ x: 10, y: 10, zoom: 0.01 }, GRID).zoom).toBe(CAMERA_MIN_ZOOM);
    expect(clampCamera({ x: 10, y: 10, zoom: 100 }, GRID).zoom).toBe(CAMERA_MAX_ZOOM);
    expect(clampCamera({ x: 10, y: 10, zoom: 1.5 }, GRID).zoom).toBe(1.5);
  });

  it('borne la position à [0, width·TILE_SIZE] × [0, height·TILE_SIZE]', () => {
    expect(clampCamera({ x: -10, y: -20, zoom: 1 }, GRID)).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(clampCamera({ x: W + 1, y: H + 50, zoom: 1 }, GRID)).toEqual({ x: W, y: H, zoom: 1 });
    expect(clampCamera({ x: W, y: 0, zoom: 1 }, GRID)).toEqual({ x: W, y: 0, zoom: 1 });
    const g: GridSize = { width: 8, height: 4 };
    expect(clampCamera({ x: 1e6, y: 1e6, zoom: 1 }, g)).toEqual({ x: 8 * TILE_SIZE, y: 4 * TILE_SIZE, zoom: 1 });
  });

  it('ne touche pas une caméra déjà valide', () => {
    const c: Camera = { x: 123.5, y: 456.25, zoom: 0.75 };
    expect(clampCamera(c, GRID)).toEqual(c);
  });

  it('est idempotent', () => {
    const inputs: Camera[] = [
      { x: -1, y: 9999, zoom: 0 },
      { x: 500, y: 500, zoom: 7 },
      { x: Number.NaN, y: Number.NaN, zoom: Number.NaN },
      ...cameras,
    ];
    for (const c of inputs) {
      const once = clampCamera(c, GRID);
      expect(clampCamera(once, GRID)).toEqual(once);
    }
  });

  it('remplace les valeurs NaN / infinies par des valeurs valides', () => {
    const c = clampCamera({ x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: Number.NaN }, GRID);
    expect(Number.isFinite(c.x)).toBe(true);
    expect(Number.isFinite(c.y)).toBe(true);
    expect(c.zoom).toBeGreaterThanOrEqual(CAMERA_MIN_ZOOM);
    expect(c.zoom).toBeLessThanOrEqual(CAMERA_MAX_ZOOM);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x).toBeLessThanOrEqual(W);
    expect(c.y).toBeGreaterThanOrEqual(0);
    expect(c.y).toBeLessThanOrEqual(H);
  });
});

describe('input/camera — centerCamera', () => {
  it('centre la grille et choisit le plus grand zoom qui la montre entière', () => {
    const c = centerCamera(GRID, VP);
    expect(c.x).toBe(W / 2);
    expect(c.y).toBe(H / 2);
    expect(c.zoom).toBeCloseTo(Math.max(CAMERA_MIN_ZOOM, Math.min(VP.width / W, VP.height / H)), 12);
    // la grille entière tient à l'écran
    const tl = worldToScreen(c, VP, { x: 0, y: 0 });
    const br = worldToScreen(c, VP, { x: W, y: H });
    expect(tl.x).toBeGreaterThanOrEqual(-1e-9);
    expect(tl.y).toBeGreaterThanOrEqual(-1e-9);
    expect(br.x).toBeLessThanOrEqual(VP.width + 1e-9);
    expect(br.y).toBeLessThanOrEqual(VP.height + 1e-9);
  });

  it('borne le zoom (viewport minuscule ou géant)', () => {
    expect(centerCamera(GRID, { width: 10, height: 10 }).zoom).toBe(CAMERA_MIN_ZOOM);
    expect(centerCamera(GRID, { width: 100000, height: 100000 }).zoom).toBe(CAMERA_MAX_ZOOM);
  });

  it('viewport nul : caméra finie et bornée', () => {
    const c = centerCamera(GRID, { width: 0, height: 0 });
    expect(c).toEqual({ x: W / 2, y: H / 2, zoom: CAMERA_MIN_ZOOM });
  });

  it('suit la taille de la grille fournie', () => {
    const g: GridSize = { width: 8, height: 4 };
    const c = centerCamera(g, VP);
    expect(c.x).toBe(4 * TILE_SIZE);
    expect(c.y).toBe(2 * TILE_SIZE);
  });
});

describe('input/camera — panCamera', () => {
  it('décale la caméra de (−dx/zoom, −dy/zoom)', () => {
    for (const zoom of [0.5, 1, 2, 4]) {
      const c: Camera = { x: 1000, y: 1000, zoom };
      const n = panCamera(c, { x: 40, y: -20 }, GRID);
      expect(n.x).toBeCloseTo(1000 - 40 / zoom, 12);
      expect(n.y).toBeCloseTo(1000 + 20 / zoom, 12);
      expect(n.zoom).toBe(zoom);
    }
  });

  it('le monde suit le doigt : le point sous le doigt reste sous le doigt', () => {
    const c: Camera = { x: 1000, y: 900, zoom: 1.7 };
    const from: Vec2 = { x: 300, y: 250 };
    const delta: Vec2 = { x: 35, y: -12 };
    const grabbed = screenToWorld(c, VP, from);
    const n = panCamera(c, delta, GRID);
    expectVecClose(worldToScreen(n, VP, grabbed), { x: from.x + delta.x, y: from.y + delta.y });
  });

  it('delta nul : caméra inchangée', () => {
    const c: Camera = { x: 321, y: 654, zoom: 1.25 };
    expect(panCamera(c, { x: 0, y: 0 }, GRID)).toEqual(c);
  });

  it('borné aux bords de la grille', () => {
    expect(panCamera({ x: 10, y: 10, zoom: 1 }, { x: 1e6, y: 1e6 }, GRID)).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(panCamera({ x: 10, y: 10, zoom: 1 }, { x: -1e6, y: -1e6 }, GRID)).toEqual({ x: W, y: H, zoom: 1 });
  });
});

describe('input/camera — zoomCameraAt', () => {
  const c: Camera = { x: 1000, y: 1000, zoom: 1 };

  it('le point monde sous le curseur reste fixe (sans bornage de position)', () => {
    const cursors: Vec2[] = [
      { x: 100, y: 100 },
      { x: 400, y: 300 },
      { x: 799, y: 1 },
      { x: 650.5, y: 420.25 },
    ];
    for (const s of cursors) {
      for (const f of [0.5, 0.9, 1.1, 2, 3.5]) {
        const before = screenToWorld(c, VP, s);
        const n = zoomCameraAt(c, VP, s, f, GRID);
        expect(n.zoom).toBeCloseTo(f, 12);
        expectVecClose(screenToWorld(n, VP, s), before, 9);
        expectVecClose(worldToScreen(n, VP, before), s, 9);
      }
    }
  });

  it('le point reste fixe aussi quand le zoom est borné (sans bornage de position)', () => {
    const s: Vec2 = { x: 200, y: 150 };
    const before = screenToWorld(c, VP, s);
    const n = zoomCameraAt(c, VP, s, 100, GRID);
    expect(n.zoom).toBe(CAMERA_MAX_ZOOM);
    expectVecClose(screenToWorld(n, VP, s), before, 9);
  });

  it('zoom borné aux deux extrémités', () => {
    expect(zoomCameraAt(c, VP, { x: 400, y: 300 }, 1e6, GRID).zoom).toBe(CAMERA_MAX_ZOOM);
    expect(zoomCameraAt(c, VP, { x: 400, y: 300 }, 1e-6, GRID).zoom).toBe(CAMERA_MIN_ZOOM);
    const atMax: Camera = { x: 1000, y: 1000, zoom: CAMERA_MAX_ZOOM };
    expect(zoomCameraAt(atMax, VP, { x: 10, y: 10 }, 2, GRID)).toEqual(atMax);
  });

  it('factor = 1 ne change rien', () => {
    const cam: Camera = { x: 777.5, y: 1234.25, zoom: 1.3 };
    const n = zoomCameraAt(cam, VP, { x: 12, y: 590 }, 1, GRID);
    expect(n.zoom).toBe(cam.zoom);
    expect(n.x).toBeCloseTo(cam.x, 9);
    expect(n.y).toBeCloseTo(cam.y, 9);
  });

  it('zoom au centre de l’écran : la position ne bouge pas', () => {
    const n = zoomCameraAt(c, VP, { x: VP.width / 2, y: VP.height / 2 }, 2, GRID);
    expect(n).toEqual({ x: 1000, y: 1000, zoom: 2 });
  });

  it('la position reste bornée à la grille après zoom près d’un bord', () => {
    const edge: Camera = { x: 0, y: 0, zoom: 1 };
    const n = zoomCameraAt(edge, VP, { x: 0, y: 0 }, 0.25, GRID);
    expect(n.x).toBeGreaterThanOrEqual(0);
    expect(n.y).toBeGreaterThanOrEqual(0);
    expect(n.x).toBeLessThanOrEqual(W);
    expect(n.y).toBeLessThanOrEqual(H);
  });

  it('factor invalide (NaN, Infinity, 0, négatif) : caméra bornée inchangée', () => {
    for (const f of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -2]) {
      const n = zoomCameraAt(c, VP, { x: 100, y: 100 }, f, GRID);
      expect(n).toEqual(c);
    }
  });

  it('factor invalide sur une caméra hors bornes : renvoie la caméra bornée', () => {
    const bad: Camera = { x: -50, y: 1e9, zoom: 99 };
    expect(zoomCameraAt(bad, VP, { x: 0, y: 0 }, Number.NaN, GRID)).toEqual(clampCamera(bad, GRID));
  });
});

describe('input/camera — pureté (aucune mutation, nouvelle valeur)', () => {
  it('aucune fonction ne mute ses arguments (objets gelés)', () => {
    const cam = freeze<Camera>({ x: 1000, y: 1000, zoom: 1 });
    const vp = freeze<Viewport>(VP);
    const grid = freeze<GridSize>(GRID);
    const s = freeze<Vec2>({ x: 10, y: 20 });
    const d = freeze<Vec2>({ x: 5, y: -5 });
    // en mode strict (ESM), écrire dans un objet gelé lève une TypeError
    expect(() => {
      clampCamera(cam, grid);
      centerCamera(grid, vp);
      screenToWorld(cam, vp, s);
      worldToScreen(cam, vp, s);
      worldToTile(s, grid);
      screenToTile(cam, vp, s, grid);
      panCamera(cam, d, grid);
      zoomCameraAt(cam, vp, s, 2, grid);
      zoomCameraAt(cam, vp, s, Number.NaN, grid);
    }).not.toThrow();
  });

  it('les arguments sont inchangés en valeur', () => {
    const cam: Camera = { x: -5, y: 99999, zoom: 50 };
    const vp: Viewport = { width: 800, height: 600 };
    const grid: GridSize = { width: 64, height: 64 };
    const s: Vec2 = { x: 10, y: 20 };
    const snapshot = JSON.stringify([cam, vp, grid, s]);
    clampCamera(cam, grid);
    centerCamera(grid, vp);
    screenToWorld(cam, vp, s);
    worldToScreen(cam, vp, s);
    screenToTile(cam, vp, s, grid);
    panCamera(cam, s, grid);
    zoomCameraAt(cam, vp, s, 0.5, grid);
    expect(JSON.stringify([cam, vp, grid, s])).toBe(snapshot);
  });

  it('renvoie toujours un nouvel objet', () => {
    const cam: Camera = { x: 1000, y: 1000, zoom: 1 };
    expect(clampCamera(cam, GRID)).not.toBe(cam);
    expect(panCamera(cam, { x: 0, y: 0 }, GRID)).not.toBe(cam);
    expect(zoomCameraAt(cam, VP, { x: 0, y: 0 }, 1, GRID)).not.toBe(cam);
    expect(zoomCameraAt(cam, VP, { x: 0, y: 0 }, Number.NaN, GRID)).not.toBe(cam);
  });
});

describe('projection isométrique', () => {
  const grid = { width: 64, height: 64 };
  const viewport = { width: 390, height: 844 };
  const camera = { x: 500, y: 700, zoom: 1.5 };

  it('écran → monde est l’inverse de monde → écran', () => {
    const world = { x: 640, y: 320 };
    const screen = worldToScreen(camera, viewport, world, ISO_PROJECTION);
    const back = screenToWorld(camera, viewport, screen, ISO_PROJECTION);
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it('le monde suit le doigt', () => {
    const before = worldToScreen(camera, viewport, { x: 500, y: 700 }, ISO_PROJECTION);
    const moved = panCamera(camera, { x: 30, y: -20 }, grid, ISO_PROJECTION);
    const after = worldToScreen(moved, viewport, { x: 500, y: 700 }, ISO_PROJECTION);
    expect(after.x - before.x).toBeCloseTo(30);
    expect(after.y - before.y).toBeCloseTo(-20);
  });

  it('grande carte : la vue de départ est au zoom 1, au centre', () => {
    const c = centerCamera({ width: 5000, height: 5000 }, viewport, ISO_PROJECTION);
    expect(c).toEqual({ x: 80000, y: 80000, zoom: 1 });
  });
});
