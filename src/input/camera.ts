/**
 * Logique pure de caméra (F0.2). Aucun DOM, aucun Pixi, aucune horloge.
 * Chaque fonction renvoie une NOUVELLE valeur et ne mute jamais ses arguments.
 * Formules de référence : section « Vue » de src/core/types/view.ts.
 */
import {
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  TILE_SIZE,
  type Camera,
  type GridSize,
  type Projection,
  type TileCoord,
  type Vec2,
  type Viewport,
} from '../core/types';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Vue de dessus : écran = monde. */
export const FLAT_PROJECTION: Projection = { toScreen: (v) => v, toWorld: (v) => v };

/** Isométrique 2:1 : une case devient un losange deux fois plus large que haut. */
export const ISO_PROJECTION: Projection = {
  toScreen: (v) => ({ x: v.x - v.y, y: (v.x + v.y) / 2 }),
  toWorld: (v) => ({ x: v.y + v.x / 2, y: v.y - v.x / 2 }),
};

/** Au-delà de ce côté (en cases), la vue de départ n'essaie plus de montrer toute la carte. */
const FIT_MAX_SIDE = 256;

/** Borne le zoom à [MIN, MAX] puis le centre de l'écran à la grille. */
export function clampCamera(camera: Camera, grid: GridSize): Camera {
  const zoom = Number.isFinite(camera.zoom)
    ? clamp(camera.zoom, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM)
    : 1;
  const maxX = grid.width * TILE_SIZE;
  const maxY = grid.height * TILE_SIZE;
  const x = Number.isFinite(camera.x) ? clamp(camera.x, 0, maxX) : maxX / 2;
  const y = Number.isFinite(camera.y) ? clamp(camera.y, 0, maxY) : maxY / 2;
  return { x, y, zoom };
}

/**
 * Centre de la grille, plus grand zoom montrant toute la grille (zoom 1 sur
 * une grande carte), puis bornage.
 */
export function centerCamera(grid: GridSize, viewport: Viewport, projection: Projection = FLAT_PROJECTION): Camera {
  const w = grid.width * TILE_SIZE;
  const h = grid.height * TILE_SIZE;
  const a = projection.toScreen({ x: w, y: 0 });
  const b = projection.toScreen({ x: 0, y: h });
  const c = projection.toScreen({ x: w, y: h });
  const spanX = Math.max(0, a.x, b.x, c.x) - Math.min(0, a.x, b.x, c.x);
  const spanY = Math.max(0, a.y, b.y, c.y) - Math.min(0, a.y, b.y, c.y);
  const fit = Math.max(grid.width, grid.height) > FIT_MAX_SIDE
    ? 1
    : Math.min(viewport.width / spanX, viewport.height / spanY);
  return clampCamera(
    { x: w / 2, y: h / 2, zoom: Number.isFinite(fit) && fit > 0 ? fit : CAMERA_MIN_ZOOM },
    grid,
  );
}

export function screenToWorld(
  camera: Camera,
  viewport: Viewport,
  screen: Vec2,
  projection: Projection = FLAT_PROJECTION,
): Vec2 {
  const d = projection.toWorld({
    x: (screen.x - viewport.width / 2) / camera.zoom,
    y: (screen.y - viewport.height / 2) / camera.zoom,
  });
  return { x: camera.x + d.x, y: camera.y + d.y };
}

export function worldToScreen(
  camera: Camera,
  viewport: Viewport,
  world: Vec2,
  projection: Projection = FLAT_PROJECTION,
): Vec2 {
  const d = projection.toScreen({ x: world.x - camera.x, y: world.y - camera.y });
  return { x: d.x * camera.zoom + viewport.width / 2, y: d.y * camera.zoom + viewport.height / 2 };
}

/** Tuile contenant le point monde, ou null hors grille. */
export function worldToTile(world: Vec2, grid: GridSize): TileCoord | null {
  const x = Math.floor(world.x / TILE_SIZE);
  const y = Math.floor(world.y / TILE_SIZE);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return null;
  return { x, y };
}

export function screenToTile(
  camera: Camera,
  viewport: Viewport,
  screen: Vec2,
  grid: GridSize,
  projection: Projection = FLAT_PROJECTION,
): TileCoord | null {
  return worldToTile(screenToWorld(camera, viewport, screen, projection), grid);
}

/** Le monde suit le doigt : x −= dx/zoom, y −= dy/zoom, puis bornage. */
export function panCamera(
  camera: Camera,
  deltaScreen: Vec2,
  grid: GridSize,
  projection: Projection = FLAT_PROJECTION,
): Camera {
  const d = projection.toWorld(deltaScreen);
  return clampCamera(
    {
      x: camera.x - d.x / camera.zoom,
      y: camera.y - d.y / camera.zoom,
      zoom: camera.zoom,
    },
    grid,
  );
}

/**
 * Zoom multiplié par `factor` (borné) ; le point monde sous `screen` reste
 * sous `screen` (avant bornage de position), puis bornage.
 */
export function zoomCameraAt(
  camera: Camera,
  viewport: Viewport,
  screen: Vec2,
  factor: number,
  grid: GridSize,
  projection: Projection = FLAT_PROJECTION,
): Camera {
  if (!Number.isFinite(factor) || factor <= 0) return clampCamera(camera, grid);
  const anchor = screenToWorld(camera, viewport, screen, projection);
  const zoom = clamp(camera.zoom * factor, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM);
  const d = projection.toWorld({ x: screen.x - viewport.width / 2, y: screen.y - viewport.height / 2 });
  return clampCamera(
    {
      x: anchor.x - d.x / zoom,
      y: anchor.y - d.y / zoom,
      zoom,
    },
    grid,
  );
}
