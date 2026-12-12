/**
 * initInput testé en environnement node, sans jsdom ni happy-dom (non
 * installés) : canvas, document, window, requestAnimationFrame et WheelEvent
 * sont remplacés par des doublures minimales ; les événements sont des objets
 * simples transmis directement aux écouteurs enregistrés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  TILE_BLOCK,
  TILE_EMPTY,
  TILE_MACHINE,
  TILE_SIZE,
  type BuildTool,
  type Camera,
  type Command,
  type TileKind,
  type WorldState,
} from '../../src/core/types';
import { centerCamera, screenToTile, screenToWorld } from '../../src/input/camera';
import { commandForTap, initInput, type InputHandle } from '../../src/input/index';
import { handWorld } from '../fixtures/gameData';

type Listener = (e: unknown) => void;

class FakeTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }
  fire(type: string, e: object): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(e);
  }
  count(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }
}

class FakeCanvas extends FakeTarget {
  clientWidth = 800;
  clientHeight = 600;
  style = { touchAction: 'auto' };
  readonly captured = new Set<number>();
  /** Le canvas est décalé dans la page : les coordonnées doivent en tenir compte. */
  getBoundingClientRect() {
    return { left: 10, top: 20, right: 810, bottom: 620, width: 800, height: 600, x: 10, y: 20 };
  }
  setPointerCapture(id: number): void {
    this.captured.add(id);
  }
  hasPointerCapture(id: number): boolean {
    return this.captured.has(id);
  }
  releasePointerCapture(id: number): void {
    this.captured.delete(id);
  }
}

let rafQueue: Map<number, () => void>;
let rafNext: number;
function flushFrames(): void {
  const cbs = [...rafQueue.values()];
  rafQueue.clear();
  for (const cb of cbs) cb();
}

let canvas: FakeCanvas;
let doc: FakeTarget;
let win: FakeTarget;
let handle: InputHandle | null;

/** Faux monde (construit à la main, sans src/sim) : recréé à chaque test. */
function fakeWorld(): WorldState {
  return handWorld({ width: 64, height: 64 }, [{ x: 3, y: 60, k: 1 }]);
}
let world: WorldState;
let commands: Command[];
const VP = { width: 800, height: 600 };
const W = 64 * TILE_SIZE;

/** Position client (page) correspondant à un point écran (relatif au canvas). */
function client(sx: number, sy: number) {
  return { clientX: sx + 10, clientY: sy + 20 };
}

function pointer(type: string, id: number, sx: number, sy: number, extra: object = {}): void {
  canvas.fire(type, {
    pointerId: id,
    pointerType: 'touch',
    button: 0,
    ...client(sx, sy),
    preventDefault: () => {},
    ...extra,
  });
}

function wheel(sx: number, sy: number, deltaY: number, extra: object = {}): { prevented: boolean } {
  const state = { prevented: false };
  canvas.fire('wheel', {
    ...client(sx, sy),
    deltaY,
    deltaX: 0,
    deltaMode: 0,
    ctrlKey: false,
    preventDefault: () => {
      state.prevented = true;
    },
    ...extra,
  });
  return state;
}

function start(onChange: (c: Camera) => void = () => {}): InputHandle {
  handle = initInput(canvas as unknown as HTMLCanvasElement, world, onChange, (cmd) => commands.push(cmd));
  return handle;
}

beforeEach(() => {
  canvas = new FakeCanvas();
  doc = new FakeTarget();
  win = new FakeTarget();
  rafQueue = new Map();
  rafNext = 1;
  handle = null;
  world = fakeWorld();
  commands = [];
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    const id = rafNext++;
    rafQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue.delete(id);
  });
  vi.stubGlobal('WheelEvent', { DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 });
});

afterEach(() => {
  handle?.destroy();
  vi.unstubAllGlobals();
});

describe('input/index — initInput (doublures DOM)', () => {
  it('appelle onCameraChange une fois à l’init avec centerCamera', () => {
    const calls: Camera[] = [];
    const h = start((c) => calls.push(c));
    const expected = centerCamera(world.grid, { width: 800, height: 600 });
    expect(calls).toEqual([expected]);
    expect(h.getCamera()).toEqual(expected);
    expect(canvas.style.touchAction).toBe('none');
  });

  it('glisser à un doigt : le monde suit le doigt, notification regroupée par image', () => {
    const calls: Camera[] = [];
    const h = start((c) => calls.push(c));
    const c0 = h.getCamera();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointermove', 1, 420, 310);
    pointer('pointermove', 1, 440, 320);
    expect(calls).toHaveLength(1); // pas encore d'image
    flushFrames();
    expect(calls).toHaveLength(2);
    const c1 = h.getCamera();
    expect(c1.x).toBeCloseTo(c0.x - 40 / c0.zoom, 9);
    expect(c1.y).toBeCloseTo(c0.y - 20 / c0.zoom, 9);
    expect(calls[1]).toEqual(c1);
    pointer('pointerup', 1, 440, 320);
    expect(canvas.captured.size).toBe(0);
  });

  it('souris : bouton principal = pan, clic droit ignoré', () => {
    const h = start();
    const c0 = h.getCamera();
    pointer('pointerdown', 7, 400, 300, { pointerType: 'mouse', button: 2 });
    pointer('pointermove', 7, 500, 300, { pointerType: 'mouse', button: 2 });
    expect(h.getCamera()).toEqual(c0);
    pointer('pointerdown', 8, 400, 300, { pointerType: 'mouse', button: 0 });
    pointer('pointermove', 8, 410, 300, { pointerType: 'mouse', button: 0 });
    expect(h.getCamera().x).toBeCloseTo(c0.x - 10 / c0.zoom, 9);
  });

  it('pincement à deux doigts : zoom centré sur le milieu des doigts', () => {
    const h = start();
    // part d'un zoom 1 au milieu de la grille
    pointer('pointerdown', 1, 300, 300);
    pointer('pointerdown', 2, 500, 300);
    const before = h.getCamera();
    const mid = { x: 400, y: 300 };
    const anchor = screenToWorld(before, { width: 800, height: 600 }, mid);
    // écart 200 → 300 : facteur 1,5, milieu inchangé
    pointer('pointermove', 2, 550, 300);
    pointer('pointermove', 1, 250, 300);
    const after = h.getCamera();
    expect(after.zoom).toBeCloseTo(Math.min(before.zoom * 1.5, CAMERA_MAX_ZOOM), 9);
    const anchorAfter = screenToWorld(after, { width: 800, height: 600 }, mid);
    expect(anchorAfter.x).toBeCloseTo(anchor.x, 6);
    expect(anchorAfter.y).toBeCloseTo(anchor.y, 6);
  });

  it('passage 2 → 1 doigt : pas de saut', () => {
    const h = start();
    pointer('pointerdown', 1, 300, 300);
    pointer('pointerdown', 2, 500, 300);
    pointer('pointermove', 2, 520, 300);
    pointer('pointerup', 2, 520, 300);
    const c = h.getCamera();
    // le doigt restant bouge d'1 px : la caméra ne bouge que d'1/zoom
    pointer('pointermove', 1, 301, 300);
    const n = h.getCamera();
    expect(n.x).toBeCloseTo(c.x - 1 / c.zoom, 9);
    expect(n.y).toBeCloseTo(c.y, 9);
  });

  it('molette : zoom au curseur, preventDefault, borné', () => {
    const h = start();
    const vp = { width: 800, height: 600 };
    const cursor = { x: 250, y: 200 };
    const before = h.getCamera();
    const anchor = screenToWorld(before, vp, cursor);
    const ev = wheel(cursor.x, cursor.y, -100);
    expect(ev.prevented).toBe(true);
    const after = h.getCamera();
    expect(after.zoom).toBeGreaterThan(before.zoom);
    const a2 = screenToWorld(after, vp, cursor);
    expect(a2.x).toBeCloseTo(anchor.x, 6);
    expect(a2.y).toBeCloseTo(anchor.y, 6);
    for (let i = 0; i < 200; i += 1) wheel(400, 300, -500);
    expect(h.getCamera().zoom).toBe(CAMERA_MAX_ZOOM);
  });

  it('molette : deltaY = 0 ne change rien ; ctrl + molette zoome aussi', () => {
    const h = start();
    const c0 = h.getCamera();
    wheel(400, 300, 0);
    expect(h.getCamera()).toEqual(c0);
    wheel(400, 300, -10, { ctrlKey: true });
    expect(h.getCamera().zoom).toBeGreaterThan(c0.zoom);
  });

  it('molette en lignes : normalisée en pixels (plus fort qu’un delta pixel équivalent)', () => {
    const h = start();
    const z0 = h.getCamera().zoom;
    wheel(400, 300, -1, { deltaMode: 1 });
    const zLine = h.getCamera().zoom;
    expect(zLine).toBeGreaterThan(z0 * Math.exp(1 * 0.0015));
  });

  it('pan borné : le centre de l’écran reste sur la grille', () => {
    const h = start();
    pointer('pointerdown', 1, 0, 0);
    pointer('pointermove', 1, 100000, 100000);
    expect(h.getCamera()).toMatchObject({ x: 0, y: 0 });
    pointer('pointermove', 1, -100000, -100000);
    expect(h.getCamera()).toMatchObject({ x: W, y: W });
  });

  it('bloque gesturestart / gesturechange (iOS)', () => {
    start();
    let prevented = 0;
    doc.fire('gesturestart', { preventDefault: () => (prevented += 1) });
    doc.fire('gesturechange', { preventDefault: () => (prevented += 1) });
    expect(prevented).toBe(2);
  });

  it('ne modifie jamais le monde', () => {
    const snapshot = JSON.stringify(world);
    const h = start();
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 200, 250);
    wheel(300, 300, -300);
    flushFrames();
    h.destroy();
    handle = null;
    expect(JSON.stringify(world)).toBe(snapshot);
  });

  it('destroy retire tous les écouteurs et restaure touch-action', () => {
    const h = start();
    expect(canvas.count()).toBeGreaterThan(0);
    expect(doc.count()).toBeGreaterThan(0);
    expect(win.count()).toBeGreaterThan(0);
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 150, 100); // programme une image
    h.destroy();
    handle = null;
    expect(canvas.count()).toBe(0);
    expect(doc.count()).toBe(0);
    expect(win.count()).toBe(0);
    expect(rafQueue.size).toBe(0);
    expect(canvas.style.touchAction).toBe('auto');
  });

  it('redimensionnement sans action du joueur : recentre', () => {
    const calls: Camera[] = [];
    const h = start((c) => calls.push(c));
    canvas.clientWidth = 1600;
    canvas.clientHeight = 1200;
    win.fire('resize', {});
    flushFrames();
    expect(h.getCamera()).toEqual(centerCamera(world.grid, { width: 1600, height: 1200 }));
    expect(calls.at(-1)).toEqual(h.getCamera());
  });

  it('ne modifie jamais le monde, même avec des taps (pose et suppression)', () => {
    world.tiles[5] = TILE_BLOCK;
    world.revision = 7;
    const snapshot = JSON.stringify(world);
    start();
    for (const [sx, sy] of [[400, 300], [150, 150], [10, 10], [650, 550]] as const) {
      pointer('pointerdown', 1, sx, sy);
      pointer('pointerup', 1, sx, sy);
    }
    flushFrames();
    expect(commands.length).toBeGreaterThan(0);
    expect(JSON.stringify(world)).toBe(snapshot);
  });
});

describe('input/index — tap → commande (F0.3)', () => {
  function tap(sx: number, sy: number, id = 1): void {
    pointer('pointerdown', id, sx, sy);
    pointer('pointerup', id, sx, sy);
  }

  it('tap sur case vide → placeTile avec la bonne tuile', () => {
    const h = start();
    const tile = screenToTile(h.getCamera(), VP, { x: 400, y: 300 }, world.grid);
    expect(tile).not.toBeNull();
    tap(400, 300);
    expect(commands).toEqual([{ type: 'placeTile', x: tile?.x, y: tile?.y }]);
  });

  it('tap sur une autre case (coin de grille) → coordonnées correctes', () => {
    const h = start();
    const cam = h.getCamera();
    // centre de la tuile (3, 60) à l’écran
    const sx = (3.5 * TILE_SIZE - cam.x) * cam.zoom + VP.width / 2;
    const sy = (60.5 * TILE_SIZE - cam.y) * cam.zoom + VP.height / 2;
    tap(sx, sy);
    expect(commands).toEqual([{ type: 'placeTile', x: 3, y: 60 }]);
  });

  it('tap sur case occupée → removeTile (index y·width + x)', () => {
    const h = start();
    const cam = h.getCamera();
    const sx = (3.5 * TILE_SIZE - cam.x) * cam.zoom + VP.width / 2;
    const sy = (60.5 * TILE_SIZE - cam.y) * cam.zoom + VP.height / 2;
    world.tiles[60 * 64 + 3] = TILE_BLOCK;
    // la case transposée (60, 3) reste vide : détecte une erreur d’index
    tap(sx, sy);
    expect(commands).toEqual([{ type: 'removeTile', x: 3, y: 60 }]);
  });

  it('pas de prédiction : deux taps avant le tick lisent le même état', () => {
    start();
    tap(400, 300);
    tap(400, 300);
    expect(commands.map((c) => c.type)).toEqual(['placeTile', 'placeTile']);
  });

  it('tap hors grille → aucune commande', () => {
    const h = start();
    expect(screenToTile(h.getCamera(), VP, { x: 10, y: 10 }, world.grid)).toBeNull();
    tap(10, 10);
    tap(790, 590);
    expect(commands).toEqual([]);
  });

  it('glisser → aucune commande', () => {
    start();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointermove', 1, 430, 300);
    pointer('pointerup', 1, 430, 300);
    expect(commands).toEqual([]);
  });

  it('glisser puis revenir au point de départ → toujours pas un tap', () => {
    start();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointermove', 1, 440, 300);
    pointer('pointermove', 1, 400, 300);
    pointer('pointerup', 1, 400, 300);
    expect(commands).toEqual([]);
  });

  it('petit tremblement (≤ seuil) → reste un tap', () => {
    start();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointermove', 1, 403, 302);
    pointer('pointerup', 1, 403, 302);
    expect(commands).toHaveLength(1);
  });

  it('pincement → aucune commande (ni au relâchement du 2ᵉ ni du 1ᵉʳ doigt)', () => {
    start();
    pointer('pointerdown', 1, 300, 300);
    pointer('pointerdown', 2, 500, 300);
    pointer('pointermove', 2, 550, 300);
    pointer('pointerup', 2, 550, 300);
    pointer('pointerup', 1, 300, 300);
    expect(commands).toEqual([]);
  });

  it('deux doigts posés sans bouger → aucune commande', () => {
    start();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointerdown', 2, 420, 300);
    pointer('pointerup', 1, 400, 300);
    pointer('pointerup', 2, 420, 300);
    expect(commands).toEqual([]);
  });

  it('pointercancel → aucune commande', () => {
    start();
    pointer('pointerdown', 1, 400, 300);
    pointer('pointercancel', 1, 400, 300);
    expect(commands).toEqual([]);
  });

  it('clic droit → aucune commande', () => {
    start();
    pointer('pointerdown', 1, 400, 300, { pointerType: 'mouse', button: 2 });
    pointer('pointerup', 1, 400, 300, { pointerType: 'mouse', button: 2 });
    expect(commands).toEqual([]);
  });

  it('le tap ne modifie pas la caméra', () => {
    const calls: Camera[] = [];
    const h = start((c) => calls.push(c));
    const c0 = h.getCamera();
    tap(400, 300);
    flushFrames();
    expect(h.getCamera()).toEqual(c0);
    expect(calls).toHaveLength(1);
  });
});

describe('input/index — molette bornée (WHEEL_MAX_FACTOR = 2)', () => {
  it('deltaY énorme négatif : zoom ×2 au plus par événement', () => {
    const h = start();
    const z0 = h.getCamera().zoom;
    expect(z0 * 2).toBeLessThan(CAMERA_MAX_ZOOM);
    wheel(400, 300, -1e6);
    expect(h.getCamera().zoom).toBeCloseTo(z0 * 2, 9);
  });

  it('deltaY énorme positif : zoom ÷2 au plus par événement', () => {
    const h = start();
    wheel(400, 300, -1e6);
    wheel(400, 300, -1e6);
    const z = h.getCamera().zoom;
    expect(z / 2).toBeGreaterThan(CAMERA_MIN_ZOOM);
    wheel(400, 300, 1e6);
    expect(h.getCamera().zoom).toBeCloseTo(z / 2, 9);
  });

  it('ctrl + molette (pincement trackpad) : même borne', () => {
    const h = start();
    const z0 = h.getCamera().zoom;
    wheel(400, 300, -1e4, { ctrlKey: true });
    const z1 = h.getCamera().zoom;
    expect(z1).toBeCloseTo(z0 * 2, 9);
    wheel(400, 300, 1e4, { ctrlKey: true });
    expect(h.getCamera().zoom).toBeCloseTo(z1 / 2, 9);
  });

  it('molette en pages et en lignes : même borne', () => {
    const h = start();
    const z0 = h.getCamera().zoom;
    wheel(400, 300, -50, { deltaMode: 2 });
    const z1 = h.getCamera().zoom;
    expect(z1).toBeCloseTo(z0 * 2, 9);
    wheel(400, 300, 1000, { deltaMode: 1 });
    expect(h.getCamera().zoom).toBeCloseTo(z1 / 2, 9);
  });

  it('molette en pages avec une vue de hauteur nulle : pas de NaN', () => {
    canvas.clientHeight = 0;
    const h = start();
    wheel(400, 0, -1, { deltaMode: 2 });
    expect(Number.isFinite(h.getCamera().zoom)).toBe(true);
    expect(Number.isFinite(h.getCamera().x)).toBe(true);
  });

  it('la molette n’émet aucune commande', () => {
    start();
    wheel(400, 300, -100);
    wheel(400, 300, 100, { ctrlKey: true });
    expect(commands).toEqual([]);
  });
});

describe('input/index — commandForTap : matrice outil × case', () => {
  const BLOCK: BuildTool = { kind: 'block' };
  const DEMOLISH: BuildTool = { kind: 'demolish' };
  const machine = (dir: 0 | 1 | 2 | 3): BuildTool => ({ kind: 'machine', machine: 'foreuse', dir });

  it.each<[string, BuildTool, TileKind, Command | null]>([
    ['bloc / vide', BLOCK, TILE_EMPTY, { type: 'placeTile', x: 4, y: 7 }],
    ['bloc / bloc', BLOCK, TILE_BLOCK, { type: 'removeTile', x: 4, y: 7 }],
    ['bloc / machine', BLOCK, TILE_MACHINE, null],
    ['machine / vide', machine(2), TILE_EMPTY, { type: 'placeMachine', machine: 'foreuse', x: 4, y: 7, dir: 2 }],
    ['machine / bloc', machine(2), TILE_BLOCK, null],
    ['machine / machine', machine(2), TILE_MACHINE, null],
    ['démolir / vide', DEMOLISH, TILE_EMPTY, null],
    ['démolir / bloc', DEMOLISH, TILE_BLOCK, { type: 'removeTile', x: 4, y: 7 }],
    ['démolir / machine', DEMOLISH, TILE_MACHINE, { type: 'removeTile', x: 4, y: 7 }],
  ])('%s', (_label, tool, kind, expected) => {
    expect(commandForTap(tool, kind, 4, 7)).toEqual(expected);
  });

  it.each([0, 1, 2, 3] as const)('dir %s transmis tel quel', (dir) => {
    expect(commandForTap(machine(dir), TILE_EMPTY, 0, 0)).toEqual({
      type: 'placeMachine',
      machine: 'foreuse',
      x: 0,
      y: 0,
      dir,
    });
  });

  it('valeur de case occupée future (> 2) : bloc → rien, machine → rien, démolir → removeTile', () => {
    expect(commandForTap(BLOCK, 9, 1, 1)).toBeNull();
    expect(commandForTap(machine(1), 9, 1, 1)).toBeNull();
    expect(commandForTap(DEMOLISH, 9, 1, 1)).toEqual({ type: 'removeTile', x: 1, y: 1 });
  });
});

describe('input/index — setTool appliqué au tap', () => {
  function tapTile(h: InputHandle, tx: number, ty: number): void {
    const cam = h.getCamera();
    const sx = (tx + 0.5) * TILE_SIZE * cam.zoom - cam.x * cam.zoom + VP.width / 2;
    const sy = (ty + 0.5) * TILE_SIZE * cam.zoom - cam.y * cam.zoom + VP.height / 2;
    pointer('pointerdown', 1, sx, sy);
    pointer('pointerup', 1, sx, sy);
  }

  /** Tuile au centre de l'écran (toujours sur la grille). */
  function centerTile(h: InputHandle): { x: number; y: number } {
    const t = screenToTile(h.getCamera(), VP, { x: 400, y: 300 }, world.grid);
    if (!t) throw new Error('centre hors grille');
    return t;
  }

  it('outil par défaut = bloc (comportement F0.3)', () => {
    const h = start();
    const t = centerTile(h);
    tapTile(h, t.x, t.y);
    expect(commands).toEqual([{ type: 'placeTile', x: t.x, y: t.y }]);
  });

  it('outil machine : case vide → placeMachine avec dir ; case machine → rien', () => {
    const h = start();
    const t = centerTile(h);
    h.setTool({ kind: 'machine', machine: 'foreuse', dir: 3 });
    tapTile(h, t.x, t.y);
    expect(commands).toEqual([{ type: 'placeMachine', machine: 'foreuse', x: t.x, y: t.y, dir: 3 }]);
    world.tiles[t.y * 64 + t.x] = TILE_MACHINE;
    tapTile(h, t.x, t.y);
    expect(commands).toHaveLength(1);
  });

  it('outil bloc sur machine → rien ; démolir sur machine → removeTile ; démolir sur vide → rien', () => {
    const h = start();
    const t = centerTile(h);
    world.tiles[t.y * 64 + t.x] = TILE_MACHINE;
    tapTile(h, t.x, t.y);
    expect(commands).toEqual([]);
    h.setTool({ kind: 'demolish' });
    tapTile(h, t.x, t.y);
    expect(commands).toEqual([{ type: 'removeTile', x: t.x, y: t.y }]);
    tapTile(h, t.x + 1, t.y);
    expect(commands).toHaveLength(1);
  });

  it('setTool copie l’outil : muter l’objet passé après coup n’a pas d’effet', () => {
    const h = start();
    const t = centerTile(h);
    const tool: BuildTool = { kind: 'machine', machine: 'foreuse', dir: 0 };
    h.setTool(tool);
    (tool as { dir: number }).dir = 2;
    tapTile(h, t.x, t.y);
    expect(commands).toEqual([{ type: 'placeMachine', machine: 'foreuse', x: t.x, y: t.y, dir: 0 }]);
  });

  it('les taps avec outil ne modifient jamais le monde', () => {
    const h = start();
    const t = centerTile(h);
    const snapshot = JSON.stringify(world);
    for (const tool of [
      { kind: 'machine', machine: 'foreuse', dir: 1 },
      { kind: 'demolish' },
      { kind: 'block' },
    ] as BuildTool[]) {
      h.setTool(tool);
      tapTile(h, t.x, t.y);
    }
    expect(JSON.stringify(world)).toBe(snapshot);
  });
});
