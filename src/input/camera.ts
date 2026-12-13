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
  type TileCoord,
  type Vec2,
  type Viewport,
} from '../core/types';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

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

/** Centre de la grille, plus grand zoom montrant toute la grille, puis bornage. */
export function centerCamera(grid: GridSize, viewport: Viewport): Camera {
  const fit = Math.min(
    viewport.width / (grid.width * TILE_SIZE),
    viewport.height / (grid.height * TILE_SIZE),
  );
  return clampCamera(
    {
      x: (grid.width * TILE_SIZE) / 2,
      y: (grid.height * TILE_SIZE) / 2,
      zoom: Number.isFinite(fit) && fit > 0 ? fit : CAMERA_MIN_ZOOM,
    },
    grid,
  );
}

export function screenToWorld(camera: Camera, viewport: Viewport, screen: Vec2): Vec2 {
  return {
    x: camera.x + (screen.x - viewport.width / 2) / camera.zoom,
    y: camera.y + (screen.y - viewport.height / 2) / camera.zoom,
  };
}

export function worldToScreen(camera: Camera, viewport: Viewport, world: Vec2): Vec2 {
  return {
    x: (world.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (world.y - camera.y) * camera.zoom + viewport.height / 2,
  };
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
): TileCoord | null {
  return worldToTile(screenToWorld(camera, viewport, screen), grid);
}

/** Le monde suit le doigt : x −= dx/zoom, y −= dy/zoom, puis bornage. */
export function panCamera(camera: Camera, deltaScreen: Vec2, grid: GridSize): Camera {
  return clampCamera(
    {
      x: camera.x - deltaScreen.x / camera.zoom,
      y: camera.y - deltaScreen.y / camera.zoom,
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
): Camera {
  if (!Number.isFinite(factor) || factor <= 0) return clampCamera(camera, grid);
  const anchor = screenToWorld(camera, viewport, screen);
  const zoom = clamp(camera.zoom * factor, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM);
  return clampCamera(
    {
      x: anchor.x - (screen.x - viewport.width / 2) / zoom,
      y: anchor.y - (screen.y - viewport.height / 2) / zoom,
      zoom,
    },
    grid,
  );
}
