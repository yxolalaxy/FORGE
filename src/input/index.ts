/**
 * Contrôleur d'entrée (F0.2, F0.3, F1.1) : gestes DOM (Pointer Events) →
 * caméra, tap → commande (placeTile / removeTile / placeMachine) selon l'outil
 * courant (`BuildTool`), émise par `onCommand`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/. Ne modifie jamais `world`
 * (lecture seule de `world.grid` et `world.tiles`).
 * La caméra et l'outil courant sont des états de vue locaux, jamais des commandes.
 */
import { TILE_BLOCK, TILE_EMPTY } from '../core/types';
import type {
  BuildTool,
  Camera,
  Command,
  TileKind,
  Vec2,
  Viewport,
  WorldState,
} from '../core/types';
import { centerCamera, clampCamera, panCamera, screenToTile, zoomCameraAt } from './camera';

export interface InputHandle {
  getCamera(): Camera;
  /** Change l'outil appliqué au prochain tap (défaut : `{ kind: 'block' }`). */
  setTool(tool: BuildTool): void;
  /** Retire tous les écouteurs. */
  destroy(): void;
}

/**
 * Matrice outil × case (règle de `BuildTool`, src/core/types.ts) :
 * - block    : vide → placeTile ; TILE_BLOCK → removeTile ; autre (machine) → rien ;
 * - machine  : vide → placeMachine(machine, dir) ; occupée → rien ;
 * - demolish : occupée (bloc ou machine) → removeTile ; vide → rien.
 * Pure : renvoie la commande à émettre, ou null.
 */
export function commandForTap(
  tool: Readonly<BuildTool>,
  kind: TileKind,
  x: number,
  y: number,
): Command | null {
  switch (tool.kind) {
    case 'block':
      if (kind === TILE_EMPTY) return { type: 'placeTile', x, y };
      if (kind === TILE_BLOCK) return { type: 'removeTile', x, y };
      return null;
    case 'machine':
      if (kind !== TILE_EMPTY) return null;
      return { type: 'placeMachine', machine: tool.machine, x, y, dir: tool.dir };
    case 'demolish':
      return kind !== TILE_EMPTY ? { type: 'removeTile', x, y } : null;
    default: {
      const never: never = tool;
      return never;
    }
  }
}

/** Au-delà de ce déplacement (px CSS) un appui devient un glissé, pas un tap. */
const TAP_SLOP_PX = 8;
/** Sensibilité de la molette : factor = exp(−deltaY · k). */
const WHEEL_ZOOM_K = 0.0015;
/** Pincement trackpad (ctrl + molette) : deltas plus petits, sensibilité plus forte. */
const TRACKPAD_PINCH_ZOOM_K = 0.01;
/** Hauteur d'une ligne en px CSS pour `DOM_DELTA_LINE` (Firefox). */
const WHEEL_LINE_PX = 16;
/** Hauteur d'une page en px CSS pour `DOM_DELTA_PAGE` si la vue a une hauteur nulle. */
const WHEEL_PAGE_FALLBACK_PX = 800;
/** Facteur de zoom maximal par événement molette (borné à [1/x, x]). */
const WHEEL_MAX_FACTOR = 2;

export function initInput(
  canvas: HTMLCanvasElement,
  world: Readonly<WorldState>,
  onCameraChange: (camera: Camera) => void,
  onCommand: (cmd: Command) => void,
): InputHandle {
  const grid = world.grid;

  const readViewport = (): Viewport => ({
    width: canvas.clientWidth,
    height: canvas.clientHeight,
  });

  let viewport = readViewport();
  let camera = centerCamera(grid, viewport);
  /** Tant que le joueur n'a pas bougé la caméra, un redimensionnement recentre. */
  let userMoved = false;

  // --- Notification regroupée par image -----------------------------------
  let rafId = 0;
  let lastSent: Camera | null = null;
  const flush = (): void => {
    rafId = 0;
    if (
      lastSent &&
      lastSent.x === camera.x &&
      lastSent.y === camera.y &&
      lastSent.zoom === camera.zoom
    ) {
      return;
    }
    lastSent = camera;
    onCameraChange(camera);
  };
  const scheduleNotify = (): void => {
    if (rafId === 0) rafId = requestAnimationFrame(flush);
  };
  const setCamera = (next: Camera): void => {
    camera = next;
    scheduleNotify();
  };

  // --- Pointeurs -----------------------------------------------------------
  const pointers = new Map<number, Vec2>();
  /** Référence du pincement (milieu et écart des deux premiers pointeurs). */
  let pinchMid: Vec2 | null = null;
  let pinchDist = 0;
  /** Appui courant : candidat au tap tant qu'il ne glisse pas et reste à un doigt. */
  let tapStart: Vec2 | null = null;
  let tapCandidate = false;
  /** Outil courant (état de vue, copié pour ne pas dépendre de l'appelant). */
  let tool: BuildTool = { kind: 'block' };

  const toScreen = (e: PointerEvent | WheelEvent): Vec2 => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const firstTwo = (): [Vec2, Vec2] | null => {
    const it = pointers.values();
    const a = it.next();
    const b = it.next();
    if (a.done || b.done) return null;
    return [a.value, b.value];
  };

  /** Recalcule la référence du pincement quand l'ensemble des pointeurs change. */
  const resetPinch = (): void => {
    const pair = firstTwo();
    if (!pair) {
      pinchMid = null;
      pinchDist = 0;
      return;
    }
    const [a, b] = pair;
    pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pinchDist = Math.hypot(b.x - a.x, b.y - a.y);
  };

  /**
   * Tap court sans glissé : applique l'outil courant (`commandForTap`) ;
   * hors grille → rien. Lit `world.tiles` sans le modifier (pas de prédiction :
   * l'effet arrive au tick suivant). Ne touche pas la caméra.
   */
  const handleTap = (screen: Vec2): void => {
    const tile = screenToTile(camera, viewport, screen, grid);
    if (!tile) return;
    const kind = world.tiles[tile.y * grid.width + tile.x] ?? TILE_EMPTY;
    const cmd = commandForTap(tool, kind, tile.x, tile.y);
    if (cmd) onCommand(cmd);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return; // clic droit / milieu ignorés
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // pointeur déjà relâché : sans conséquence
    }
    const p = toScreen(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      tapStart = p;
      tapCandidate = true;
    } else {
      tapCandidate = false; // plusieurs doigts : jamais un tap
    }
    resetPinch();
  };

  const onPointerMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = toScreen(e);
    pointers.set(e.pointerId, p);

    if (pointers.size === 1) {
      if (tapCandidate && tapStart) {
        if (Math.hypot(p.x - tapStart.x, p.y - tapStart.y) > TAP_SLOP_PX) {
          tapCandidate = false;
        }
      }
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      if (dx !== 0 || dy !== 0) {
        userMoved = true;
        setCamera(panCamera(camera, { x: dx, y: dy }, grid));
      }
      return;
    }

    const pair = firstTwo();
    if (!pair || !pinchMid) {
      resetPinch();
      return;
    }
    const [a, b] = pair;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    let next = panCamera(camera, { x: mid.x - pinchMid.x, y: mid.y - pinchMid.y }, grid);
    if (pinchDist > 0 && dist > 0) {
      next = zoomCameraAt(next, viewport, mid, dist / pinchDist, grid);
    }
    pinchMid = mid;
    pinchDist = dist;
    userMoved = true;
    setCamera(next);
  };

  const endPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (!pointers.has(e.pointerId)) return;
    const wasSingle = pointers.size === 1;
    pointers.delete(e.pointerId);
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (wasSingle && tapCandidate && !cancelled) {
      handleTap(toScreen(e));
    }
    if (pointers.size === 0) {
      tapStart = null;
      tapCandidate = false;
    }
    // 2 → 1 doigt : le doigt restant garde sa dernière position connue,
    // le prochain pointermove part de là (pas de saut).
    resetPinch();
  };

  const onPointerUp = (e: PointerEvent): void => endPointer(e, false);
  const onPointerCancel = (e: PointerEvent): void => endPointer(e, true);

  // --- Molette / pincement trackpad --------------------------------------
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) dy *= WHEEL_LINE_PX;
    else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      dy *= viewport.height > 0 ? viewport.height : WHEEL_PAGE_FALLBACK_PX;
    }
    if (dy === 0 || !Number.isFinite(dy)) return;
    const k = e.ctrlKey ? TRACKPAD_PINCH_ZOOM_K : WHEEL_ZOOM_K;
    const factor = Math.min(
      WHEEL_MAX_FACTOR,
      Math.max(1 / WHEEL_MAX_FACTOR, Math.exp(-dy * k)),
    );
    userMoved = true;
    setCamera(zoomCameraAt(camera, viewport, toScreen(e), factor, grid));
  };

  // --- iOS Safari : bloque le zoom de page natif --------------------------
  const blockGesture = (e: Event): void => {
    e.preventDefault();
  };

  // --- Redimensionnement ---------------------------------------------------
  const onResize = (): void => {
    const next = readViewport();
    if (next.width === viewport.width && next.height === viewport.height) return;
    const wasEmpty = viewport.width <= 0 || viewport.height <= 0;
    viewport = next;
    // Le point monde au centre reste au centre ; on recentre si le joueur
    // n'a encore rien bougé ou si la taille initiale était nulle.
    setCamera(
      !userMoved || wasEmpty ? centerCamera(grid, viewport) : clampCamera(camera, grid),
    );
    resetPinch();
  };
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;

  const onBlur = (): void => {
    pointers.clear();
    tapStart = null;
    tapCandidate = false;
    resetPinch();
  };

  // --- Branchement ---------------------------------------------------------
  const previousTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('lostpointercapture', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('gesturestart', blockGesture, { passive: false });
  document.addEventListener('gesturechange', blockGesture, { passive: false });
  window.addEventListener('resize', onResize);
  window.addEventListener('blur', onBlur);
  resizeObserver?.observe(canvas);

  lastSent = camera;
  onCameraChange(camera);

  return {
    getCamera: () => camera,
    setTool: (next) => {
      tool = { ...next };
    },
    destroy: () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('lostpointercapture', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      resizeObserver?.disconnect();
      if (rafId !== 0) cancelAnimationFrame(rafId);
      rafId = 0;
      pointers.clear();
      canvas.style.touchAction = previousTouchAction;
    },
  };
}
