/**
 * Contrôleur d'entrée (F0.2, F0.3, F1.1, F1.2) : gestes DOM (Pointer Events) →
 * caméra, tap → commande (placeTile / removeTile / placeMachine / placeBelts)
 * selon l'outil courant (`BuildTool`), émise par `onCommand`.
 *
 * Gestes :
 * - 1 doigt / bouton gauche : pan (outils Bloc, machine, Démolir) ou tracé de
 *   tapis (outil Tapis, si l'appui commence sur une case vide ou un tapis ;
 *   sinon le glissé ne fait rien). Tap court = règle de `BuildTool`.
 *   Au relâcher d'un tracé : UNE commande placeBelts (tracé tronqué avant le
 *   premier obstacle), aperçu envoyé par `onPreview` à chaque changement.
 * - 2 doigts : pincement pan/zoom ; annule un tracé en cours (aucune commande).
 * - Souris bouton milieu / droit glissé : pan dans tous les outils ; menu
 *   contextuel bloqué sur le canvas. Molette : zoom.
 *
 * N'importe ni pixi.js, ni src/render/, ni src/sim/. Ne modifie jamais `world`
 * (lecture seule de `world.grid`, `world.tiles` et `world.beltDirs`).
 * Caméra, outil et aperçu de tracé sont des états de vue locaux, jamais des
 * commandes.
 */
import { TILE_BELT, TILE_BLOCK, TILE_EMPTY, TILE_SIZE } from '../core/types';
import type {
  BeltPreview,
  BuildTool,
  Camera,
  Command,
  Direction,
  TileCoord,
  TileKind,
  Vec2,
  Viewport,
  WorldState,
} from '../core/types';
import { beltCellsFromPath, extendBeltPath, isBeltPlaceable } from './beltPath';
import {
  centerCamera,
  clampCamera,
  panCamera,
  screenToTile,
  screenToWorld,
  zoomCameraAt,
} from './camera';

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
 * - belt     : vide → placeBelts([{x, y, tool.dir}]) ; TILE_BELT →
 *              placeBelts([{x, y, (beltDir + 1) % 4}]) (rotation horaire d'un
 *              quart ; beltDir absent ou invalide → 0) ; autre → rien ;
 * - demolish : occupée (bloc, machine ou tapis) → removeTile ; vide → rien.
 * Pure : renvoie la commande à émettre, ou null.
 */
export function commandForTap(
  tool: Readonly<BuildTool>,
  kind: TileKind,
  x: number,
  y: number,
  beltDir?: number,
): Command | null {
  switch (tool.kind) {
    case 'block':
      if (kind === TILE_EMPTY) return { type: 'placeTile', x, y };
      if (kind === TILE_BLOCK) return { type: 'removeTile', x, y };
      return null;
    case 'machine':
      if (kind !== TILE_EMPTY) return null;
      return { type: 'placeMachine', machine: tool.machine, x, y, dir: tool.dir };
    case 'belt': {
      if (kind === TILE_EMPTY) return { type: 'placeBelts', cells: [{ x, y, dir: tool.dir }] };
      if (kind !== TILE_BELT) return null;
      const current = toDirection(beltDir);
      return { type: 'placeBelts', cells: [{ x, y, dir: ((current + 1) % 4) as Direction }] };
    }
    case 'demolish':
      return kind !== TILE_EMPTY ? { type: 'removeTile', x, y } : null;
    default: {
      const never: never = tool;
      return never;
    }
  }
}

/** Sens valide (0..3) ou 0 par défaut. */
function toDirection(v: number | undefined): Direction {
  return v === 0 || v === 1 || v === 2 || v === 3 ? v : 0;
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
  onPreview?: (preview: BeltPreview | null) => void,
  /** Caméra restaurée d'une sauvegarde (F1.5), bornée à la grille ; sinon vue centrée. */
  initialCamera: Readonly<Camera> | null = null,
): InputHandle {
  const grid = world.grid;

  const readViewport = (): Viewport => ({
    width: canvas.clientWidth,
    height: canvas.clientHeight,
  });

  let viewport = readViewport();
  let camera = initialCamera ? clampCamera(initialCamera, grid) : centerCamera(grid, viewport);
  /** Tant que le joueur n'a pas bougé la caméra, un redimensionnement recentre. */
  let userMoved = initialCamera !== null;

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

  /**
   * Geste en cours, fixé au premier appui et conservé jusqu'au dernier relâcher :
   * - idle  : aucun pointeur ;
   * - pan   : glissé à un doigt = pan (outils hors Tapis, souris milieu/droit) ;
   * - trace : outil Tapis, appui sur une case posable : glissé = tracé ;
   * - none  : outil Tapis, appui sur un obstacle (ou tracé abandonné) : le
   *           glissé ne fait rien ;
   * - pinch : deux pointeurs ou plus vus pendant le geste : pan/zoom, et le
   *           doigt restant pane jusqu'au relâcher.
   */
  let mode: 'idle' | 'pan' | 'trace' | 'none' | 'pinch' = 'idle';
  /** Tracé de tapis en cours (mode trace) et son état d'aperçu. */
  let tracePath: TileCoord[] = [];
  let traceBlocked: TileCoord | null = null;
  /** Vrai une fois le seuil de glissé franchi en mode trace. */
  let tracing = false;
  /** Vrai si un aperçu non nul a été envoyé (pour n'envoyer null qu'une fois). */
  let previewShown = false;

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

  const tileKindAt = (x: number, y: number): TileKind =>
    world.tiles[y * grid.width + x] ?? TILE_EMPTY;

  /**
   * Tap court sans glissé : applique l'outil courant (`commandForTap`) ;
   * hors grille → rien. Lit `world.tiles` / `world.beltDirs` sans les modifier
   * (pas de prédiction : l'effet arrive au tick suivant). Ne touche pas la caméra.
   */
  const tapCommand = (tile: TileCoord): Command | null => {
    const kind = tileKindAt(tile.x, tile.y);
    const dir = kind === TILE_BELT ? world.beltDirs[tile.y * grid.width + tile.x] : undefined;
    return commandForTap(tool, kind, tile.x, tile.y, dir);
  };
  const tapTile = (tile: TileCoord): void => {
    const cmd = tapCommand(tile);
    if (cmd) onCommand(cmd);
  };
  const handleTap = (screen: Vec2): void => {
    const tile = screenToTile(camera, viewport, screen, grid);
    if (tile) tapTile(tile);
  };

  /** Case sous le doigt, ramenée au bord de la grille si le doigt en sort. */
  const clampedTileAt = (screen: Vec2): TileCoord => {
    const w = screenToWorld(camera, viewport, screen);
    const x = Math.floor(w.x / TILE_SIZE);
    const y = Math.floor(w.y / TILE_SIZE);
    return {
      x: Math.min(grid.width - 1, Math.max(0, x)),
      y: Math.min(grid.height - 1, Math.max(0, y)),
    };
  };

  const beltDir = (): Direction => (tool.kind === 'belt' ? tool.dir : 0);

  /**
   * Commande qu'émettrait le relâcher MAINTENANT : source unique pour l'aperçu
   * et pour le relâcher (l'aperçu montre exactement ce qui sera posé).
   * ≥ 2 cases → placeBelts du tracé ; 1 case → même effet qu'un tap
   * (case vide : sens de l'outil ; tapis existant : rotation d'un quart).
   */
  const traceCommand = (): Command | null => {
    if (tracePath.length >= 2) {
      return { type: 'placeBelts', cells: beltCellsFromPath(tracePath, beltDir()) };
    }
    const only = tracePath[0];
    return only ? tapCommand(only) : null;
  };

  const sendPreview = (): void => {
    if (!onPreview) return;
    previewShown = true;
    const cmd = traceCommand();
    const cells = cmd && cmd.type === 'placeBelts' ? cmd.cells : [];
    onPreview({ cells, blocked: traceBlocked });
  };

  const clearPreview = (): void => {
    if (previewShown && onPreview) onPreview(null);
    previewShown = false;
  };

  /** Abandonne le tracé en cours : aucun envoi de commande, aperçu effacé. */
  const cancelTrace = (): void => {
    tracePath = [];
    traceBlocked = null;
    tracing = false;
    clearPreview();
  };

  const samePath = (a: readonly TileCoord[], b: readonly TileCoord[]): boolean => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i]!.x !== b[i]!.x || a[i]!.y !== b[i]!.y) return false;
    }
    return true;
  };
  const sameCoord = (a: TileCoord | null, b: TileCoord | null): boolean =>
    a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);

  /** Prolonge le tracé vers la case sous le doigt ; aperçu seulement s'il change. */
  const updateTrace = (screen: Vec2): void => {
    const next = extendBeltPath(tracePath, clampedTileAt(screen), world);
    const changed = !samePath(next.path, tracePath) || !sameCoord(next.blocked, traceBlocked);
    tracePath = next.path;
    traceBlocked = next.blocked;
    if (changed || !previewShown) sendPreview();
  };

  /** Relâcher en fin de tracé : la commande de `traceCommand` (celle de l'aperçu). */
  const commitTrace = (): void => {
    const cmd = traceCommand();
    if (cmd) onCommand(cmd);
    cancelTrace();
  };

  const onPointerDown = (e: PointerEvent): void => {
    const isMouse = e.pointerType === 'mouse';
    // Souris : gauche = outil, milieu/droit = pan ; autres boutons ignorés.
    if (isMouse && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // pointeur déjà relâché : sans conséquence
    }
    const p = toScreen(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      if (isMouse && e.button !== 0) {
        mode = 'pan';
        tapStart = null;
        tapCandidate = false;
      } else {
        tapStart = p;
        tapCandidate = true;
        mode = 'pan';
        if (tool.kind === 'belt') {
          const tile = screenToTile(camera, viewport, p, grid);
          if (tile && isBeltPlaceable(world, tile.x, tile.y)) {
            mode = 'trace';
            tracePath = [{ x: tile.x, y: tile.y }];
            traceBlocked = null;
            tracing = false;
          } else {
            mode = 'none';
          }
        }
      }
    } else {
      tapCandidate = false; // plusieurs doigts : jamais un tap
      if (mode === 'trace') cancelTrace();
      mode = 'pinch';
    }
    resetPinch();
  };

  const onPointerMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = toScreen(e);
    pointers.set(e.pointerId, p);

    if (pointers.size === 1) {
      const slipped =
        tapStart !== null && Math.hypot(p.x - tapStart.x, p.y - tapStart.y) > TAP_SLOP_PX;
      if (tapCandidate && slipped) tapCandidate = false;

      if (mode === 'trace') {
        if (!tracing && slipped) tracing = true;
        if (tracing) updateTrace(p);
        return;
      }
      if (mode === 'none') return;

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
    if (mode === 'trace') {
      if (cancelled) cancelTrace();
      else if (tracing) commitTrace();
      else if (wasSingle && tapCandidate) {
        cancelTrace();
        handleTap(toScreen(e));
      } else cancelTrace();
    } else if (wasSingle && tapCandidate && !cancelled && mode !== 'pinch') {
      handleTap(toScreen(e));
    }
    if (pointers.size === 0) {
      tapStart = null;
      tapCandidate = false;
      mode = 'idle';
    }
    // 2 → 1 doigt : le doigt restant garde sa dernière position connue,
    // le prochain pointermove part de là (pas de saut).
    resetPinch();
  };

  const onPointerUp = (e: PointerEvent): void => endPointer(e, false);
  const onPointerCancel = (e: PointerEvent): void => endPointer(e, true);

  /** Bouton du milieu : empêche le défilement automatique du navigateur. */
  const onMouseDown = (e: MouseEvent): void => {
    if (e.button === 1) e.preventDefault();
  };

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
      !userMoved || (wasEmpty && !initialCamera) ? centerCamera(grid, viewport) : clampCamera(camera, grid),
    );
    resetPinch();
  };
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;

  const onBlur = (): void => {
    cancelTrace();
    pointers.clear();
    mode = 'idle';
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
  canvas.addEventListener('contextmenu', blockGesture);
  canvas.addEventListener('mousedown', onMouseDown);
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
      // Changer d'outil pendant un tracé l'abandonne (le glissé restant ne fait rien).
      if (mode === 'trace') {
        cancelTrace();
        mode = 'none';
      }
      tool = { ...next };
    },
    destroy: () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('lostpointercapture', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', blockGesture);
      canvas.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      resizeObserver?.disconnect();
      if (rafId !== 0) cancelAnimationFrame(rafId);
      rafId = 0;
      cancelTrace();
      pointers.clear();
      mode = 'idle';
      canvas.style.touchAction = previousTouchAction;
    },
  };
}
