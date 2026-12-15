/**
 * Gestes (F0.2, F0.3, F1.1, F1.2) : Pointer Events DOM → caméra, taps et
 * tracés. La commande correspondante vient de ./commands, émise par `onCommand`.
 *
 * Gestes :
 * - 1 doigt / bouton gauche : zone à démolir (outil Démolir), pan (outils Bloc,
 *   machine) ou tracé de
 *   tapis (outil Tapis, si l'appui commence sur une case vide ou un tapis ;
 *   sinon le glissé ne fait rien). Tap court = règle de `BuildTool`.
 *   Au relâcher d'un tracé : UNE commande placeBelts (tracé tronqué avant le
 *   premier obstacle), aperçu envoyé par `onPreview` à chaque changement.
 * - 2 doigts : déplacement OU zoom, choisi au début du geste et gardé jusqu'à
 *   ce qu'un doigt se lève ; annule un tracé en cours (aucune commande). Après
 *   un zoom, le doigt restant ne déplace pas la vue.
 * - Souris bouton milieu / droit glissé : pan dans tous les outils ; menu
 *   contextuel bloqué sur le canvas. Molette : zoom.
 *
 * N'importe ni pixi.js, ni src/render/, ni src/sim/. Ne modifie jamais `world`
 * (lecture seule de `world.grid`, `world.tiles` et `world.beltDirs`).
 * Caméra, outil et aperçu de tracé sont des états de vue locaux, jamais des
 * commandes.
 */
import { NATURE_NONE, TILE_SIZE } from '../core/types';
import type {
  BeltPreview,
  BuildTool,
  Camera,
  Command,
  Projection,
  TileCoord,
  Vec2,
  Viewport,
  WorldState,
} from '../core/types';
import { extendBeltPath, isBeltPlaceable, type NatureAt } from './beltPath';
import {
  centerCamera,
  clampCamera,
  FLAT_PROJECTION,
  panCamera,
  screenToTile,
  screenToWorld,
  zoomCameraAt,
} from './camera';
import { commandForTile, commandForTrace } from './commands';

export interface InputHandle {
  getCamera(): Camera;
  /** Change l'outil appliqué au prochain tap (défaut : `{ kind: 'block' }`). */
  setTool(tool: BuildTool): void;
  /** Recentre la vue sur un point de la grille (pixels monde). */
  centerOn(point: { x: number; y: number }): void;
  /** Retire tous les écouteurs. */
  destroy(): void;
}

/** Au-delà de ce déplacement (px CSS) un appui devient un glissé, pas un tap. */
const TAP_SLOP_PX = 8;
/** À deux doigts : écart (px CSS) à dépasser avant que le geste soit un zoom. */
const PINCH_ZOOM_SLOP_PX = 24;
/** À deux doigts : course du milieu (px CSS) avant que le geste soit un déplacement. */
const PINCH_PAN_SLOP_PX = 16;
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
  /** Projection de l'écran et décor du terrain (défaut : vue de dessus, aucun décor). */
  {
    projection = FLAT_PROJECTION,
    natureAt,
    onTap,
    onArea,
    repereAt,
    keepsDirection,
    buildable,
    bounds,
  }: {
    projection?: Projection;
    natureAt?: NatureAt;
    /** Cases où l'on peut construire (île : parcelles défrichées) ; défaut : partout. */
    buildable?: (x: number, y: number) => boolean;
    /** Rectangle (en cases) où reste le centre de la vue (île) ; défaut : la grille. */
    bounds?: { x: number; y: number; width: number; height: number };
    /** Chaque tap sur une case, après la commande éventuelle (fiches de l'interface). */
    onTap?: (tile: TileCoord, tool: BuildTool) => void;
    /** Zone encadrée avec l'outil Copier. */
    onArea?: (from: TileCoord, to: TileCoord) => void;
    /** Vrai si la case porte un repère : un tap le visite. */
    repereAt?: (x: number, y: number) => boolean;
    /** Constructions qu'un tap ne doit pas tourner (stockage : on l'ouvre). */
    keepsDirection?: (tile: TileCoord) => boolean;
  } = {},
): InputHandle {
  const grid = world.grid;

  const readViewport = (): Viewport => ({
    width: canvas.clientWidth,
    height: canvas.clientHeight,
  });

  let viewport = readViewport();
  /** Centre de la vue ramené dans `bounds`. */
  const bound = (c: Camera): Camera => {
    if (!bounds) return c;
    const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
    const x = clamp(c.x, bounds.x * TILE_SIZE, (bounds.x + bounds.width) * TILE_SIZE);
    const y = clamp(c.y, bounds.y * TILE_SIZE, (bounds.y + bounds.height) * TILE_SIZE);
    return x === c.x && y === c.y ? c : { x, y, zoom: c.zoom };
  };
  let camera = bound(initialCamera ? clampCamera(initialCamera, grid) : centerCamera(grid, viewport, projection));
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
    camera = bound(next);
    scheduleNotify();
  };

  // --- Pointeurs -----------------------------------------------------------
  const pointers = new Map<number, Vec2>();
  /** Référence du pincement (milieu et écart des deux premiers pointeurs). */
  let pinchMid: Vec2 | null = null;
  let pinchDist = 0;
  /** Geste à deux doigts, indécis tant qu'aucun seuil n'est franchi. */
  let pinchKind: 'undecided' | 'pan' | 'zoom' = 'undecided';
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
    pinchKind = 'undecided';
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
   * Décor vu par un tap : hors des parcelles défrichées (brouillard, mer), un
   * tap ne cherche pas à retirer le décor ; l'outil s'applique et la
   * simulation refuse avec un message clair.
   */
  const tapNature: NatureAt | undefined = natureAt && buildable
    ? (x, y) => (buildable(x, y) ? natureAt(x, y) : NATURE_NONE)
    : natureAt;

  const tapTile = (tile: TileCoord): void => {
    const cmd: Command | null = repereAt?.(tile.x, tile.y) ? { type: 'visitRepere', ...tile } : commandForTile(tool, world, tile, tapNature);
    if (cmd && !(cmd.type === 'rotate' && keepsDirection?.(tile))) onCommand(cmd);
    onTap?.(tile, tool);
  };
  const handleTap = (screen: Vec2): void => {
    const tile = screenToTile(camera, viewport, screen, grid, projection);
    if (tile) tapTile(tile);
  };

  /** Case sous le doigt, ramenée au bord de la grille si le doigt en sort. */
  const clampedTileAt = (screen: Vec2): TileCoord => {
    const w = screenToWorld(camera, viewport, screen, projection);
    const x = Math.floor(w.x / TILE_SIZE);
    const y = Math.floor(w.y / TILE_SIZE);
    return {
      x: Math.min(grid.width - 1, Math.max(0, x)),
      y: Math.min(grid.height - 1, Math.max(0, y)),
    };
  };

  const isCableTool = (): boolean => tool.kind === 'cable' || tool.kind === 'cableErase';
  /** Cases où un tracé peut passer : partout pour un câble, sinon la règle des tapis. */
  const traceable = (x: number, y: number): boolean =>
    tool.kind === 'cableErase' || (tool.kind === 'cable' ? (buildable?.(x, y) ?? true) : isBeltPlaceable(world, x, y, natureAt, buildable));

  /** Sens du souterrain en cours de tracé, de l'entrée vers la sortie. */
  const tunnelDir = (): 0 | 1 | 2 | 3 => {
    const a = tracePath[0]!;
    const b = tracePath[tracePath.length - 1]!;
    return b.x > a.x ? 1 : b.x < a.x ? 3 : b.y > a.y ? 2 : 0;
  };

  const sendPreview = (): void => {
    if (!onPreview) return;
    previewShown = true;
    if (tool.kind === 'demolish' || tool.kind === 'copy') {
      onPreview({ cells: [], blocked: null, area: { from: tracePath[0]!, to: tracePath[tracePath.length - 1]! }, ...(tool.kind === 'copy' ? { copy: true } : {}) });
      return;
    }
    const cmd = commandForTrace(tool, world, tracePath, tapNature);
    const cells = isCableTool() || tool.kind === 'tunnel'
      ? tracePath.map((p) => ({ x: p.x, y: p.y, dir: tool.kind === 'tunnel' ? tunnelDir() : (0 as const) }))
      : cmd && cmd.type === 'placeBelts'
        ? cmd.cells
        : [];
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

  /** Souterrain : entrée et sortie seulement, sur l'axe dominant du glissé. */
  const straightTo = (to: TileCoord): { path: TileCoord[]; blocked: TileCoord | null } => {
    const from = tracePath[0]!;
    const flat = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
    const end = flat ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
    if (end.x === from.x && end.y === from.y) return { path: [from], blocked: null };
    // Sortie hors des parcelles défrichées : montrée en rouge (la pose sera refusée).
    return { path: [from, end], blocked: buildable && !buildable(end.x, end.y) ? end : null };
  };

  /** Démolition : les deux coins de la zone. */
  const cornerTo = (to: TileCoord): { path: TileCoord[]; blocked: TileCoord | null } => {
    const from = tracePath[0]!;
    return { path: to.x === from.x && to.y === from.y ? [from] : [from, to], blocked: null };
  };

  /** Prolonge le tracé vers la case sous le doigt ; aperçu seulement s'il change. */
  const updateTrace = (screen: Vec2): void => {
    const next = tool.kind === 'demolish' || tool.kind === 'copy' ? cornerTo(clampedTileAt(screen)) : tool.kind === 'tunnel' ? straightTo(clampedTileAt(screen)) : extendBeltPath(tracePath, clampedTileAt(screen), world, natureAt, traceable);
    const changed = !samePath(next.path, tracePath) || !sameCoord(next.blocked, traceBlocked);
    tracePath = next.path;
    traceBlocked = next.blocked;
    if (changed || !previewShown) sendPreview();
  };

  /** Relâcher en fin de tracé : la commande de `commandForTrace` (celle de l'aperçu). */
  const commitTrace = (): void => {
    if (tool.kind === 'copy') {
      const from = tracePath[0]!;
      const to = tracePath[tracePath.length - 1]!;
      cancelTrace();
      onArea?.(from, to);
      return;
    }
    const cmd = commandForTrace(tool, world, tracePath, tapNature);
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
        if (tool.kind === 'belt' || tool.kind === 'tunnel' || tool.kind === 'demolish' || tool.kind === 'copy' || isCableTool()) {
          const tile = screenToTile(camera, viewport, p, grid, projection);
          if (tile && (tool.kind === 'demolish' || tool.kind === 'copy' || traceable(tile.x, tile.y))) {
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
        setCamera(panCamera(camera, { x: dx, y: dy }, grid, projection));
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
    // Indécis : la référence reste celle du début, rien n'est perdu au choix.
    if (pinchKind === 'undecided') {
      const spread = Math.abs(dist - pinchDist);
      const travel = Math.hypot(mid.x - pinchMid.x, mid.y - pinchMid.y);
      if (spread > PINCH_ZOOM_SLOP_PX && spread >= travel) pinchKind = 'zoom';
      else if (travel > PINCH_PAN_SLOP_PX && travel > spread) pinchKind = 'pan';
      else return;
    }
    userMoved = true;
    if (pinchKind === 'pan') {
      setCamera(panCamera(camera, { x: mid.x - pinchMid.x, y: mid.y - pinchMid.y }, grid, projection));
      pinchMid = mid;
    } else if (pinchDist > 0 && dist > 0) {
      // Zoom seul, autour du milieu de départ.
      setCamera(zoomCameraAt(camera, viewport, pinchMid, dist / pinchDist, grid, projection));
      pinchDist = dist;
    }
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
        const only = tracePath[0]!;
        cancelTrace();
        if (tool.kind === 'copy') onArea?.(only, only);
        else handleTap(toScreen(e));
      } else cancelTrace();
    } else if (wasSingle && tapCandidate && !cancelled && mode !== 'pinch') {
      handleTap(toScreen(e));
    }
    if (pointers.size === 0) {
      tapStart = null;
      tapCandidate = false;
      mode = 'idle';
    }
    if (pinchKind === 'zoom' && pointers.size === 1) mode = 'none';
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
    setCamera(zoomCameraAt(camera, viewport, toScreen(e), factor, grid, projection));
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
      !userMoved || (wasEmpty && !initialCamera) ? centerCamera(grid, viewport, projection) : clampCamera(camera, grid),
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
    centerOn: (point) => setCamera({ ...camera, x: point.x, y: point.y }),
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
