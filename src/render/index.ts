/**
 * Domaine rendu : affichage PixiJS isométrique. Lit l'état du monde, ne le
 * modifie jamais.
 *
 * Ordre des couches : herbe (motif répété) → sol (eau, terre, minerai, grille)
 * → mer de l'île → tapis → objets sur tapis → décor, blocs et machines (triés
 * en profondeur) → brouillard et pas de tir → aperçu → vue énergie (grisé, câbles, réseaux ; masquée en temps normal) ; puis la mine de gemmes et le port de pêche (plein écran, à la place de l'île quand l'un d'eux est ouvert). La caméra est en pixels de grille ; la projection est appliquée
 * ici (./iso.ts).
 *
 * N'importe que des types/constantes de ../core/types (ni src/input, ni src/sim).
 */
import { Application, Container, TilingSprite, UPDATE_PRIORITY } from 'pixi.js';
import {
  TILE_SIZE,
  type BeltPreview,
  type Camera,
  type GameData,
  type IslandQuery,
  type PowerQuery,
  type SiteId,
  type TerrainQuery,
  type WorldState,
} from '../core/types';
import { createBeltItemsView } from './beltItems';
import { createBeltMarksView } from './beltMarks';
import { createBeltPreviewView } from './beltPreview';
import { createAmbientView } from './ambient';
import { createBeltsView } from './belts';
import { createBeltTextures } from './beltTextures';
import { createEnergyView, type EnergyMode } from './energy';
import { gridX, gridY, isoX, isoY } from './iso';
import { createIslandView } from './island';
import { createTresorsView } from './tresors';
import { createEvenementsView } from './evenements';
import { createMachinesView } from './machines';
import { createMineView } from './mine';
import { createRouletteView } from './roulette';
import type { RouletteSpin } from './rouletteMath';
import { createPortView } from './port';
import { createOffshoreView } from './offshore';
import { createSceneryView } from './scenery';
import { loadSprites, type SpriteLooks } from './sprites';
import { isoPattern } from './isoPattern';
import { grassKey } from './terrainLook';
import { createTilesView } from './tiles';

/** Couleur de fond : identique au CSS de index.html. */
/** Côté du motif d'herbe répété, en cases écran. */
const GRASS_PERIOD = 8;
const GRASS_COLOR = 0x5d8c3a;
const BACKGROUND = 0x2f4a2a;
/** Au-delà de 2, coût GPU élevé sur mobile pour un gain invisible. */
const MAX_RESOLUTION = 2;
/** Plus grand alpha accepté (strictement < 1). */
const ALPHA_MAX = 1 - Number.EPSILON;

export interface RendererHandle {
  /** Canvas du rendu, pour brancher l'entrée (Pointer Events DOM). */
  readonly canvas: HTMLCanvasElement;
  setCamera(camera: Camera): void;
  /** Fraction du tick en cours [0, 1). */
  setAlpha(alpha: number): void;
  /** Aperçu du tracé en cours (null = aucun). Copié, la référence n'est pas gardée. */
  setBeltPreview(preview: Readonly<BeltPreview> | null): void;
  /** Ouvre (et choisit le mode) ou ferme (null) la vue énergie. */
  setEnergyView(mode: EnergyMode): void;
  /** Site à part (mine de gemmes, port de pêche) qui remplace l'île ; null : l'île. */
  setSiteView(site: SiteId | null): void;
  /** Roulette d'ouverture d'une boîte (plein écran) ; renvoie la fonction « Passer ». `done` n'est appelé qu'une fois. */
  playRoulette(spins: readonly RouletteSpin[], done: () => void): () => void;
  destroy(): void;
}

export async function initRenderer(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  terrain: TerrainQuery,
  looks: Readonly<SpriteLooks>,
  power: PowerQuery,
  /** Île en parcelles (mer, brouillard) ; null : carte sans île. */
  island: IslandQuery | null = null,
): Promise<RendererHandle> {
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: BACKGROUND,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, MAX_RESOLUTION),
  });
  host.appendChild(app.canvas);

  // L'entrée passe par le DOM, pas par le système d'événements de Pixi.
  app.stage.eventMode = 'none';
  app.stage.interactiveChildren = false;

  const map = island ? data.map : undefined;
  const mapKeys = map ? [...map.terrains.flatMap((t) => [t.tuile, t.objet]), ...map.silhouettes.map((s) => s.image), map.recif] : [];
  const sprites = await loadSprites(looks, mapKeys.filter((k): k is string => k !== undefined));

  // Herbe : un motif de variantes répété.
  const grass = new TilingSprite({
    // Carte Tiled : chaque case de terre a son sol, le fond est le large.
    texture: isoPattern(app.renderer, GRASS_PERIOD, map ? BACKGROUND : GRASS_COLOR, (u, v) => sprites.texture(map ? 'tiles/water_deep' : grassKey(u, v))),
  });

  const worldLayer = new Container({ isRenderGroup: true });
  const objects = new Container({ sortableChildren: true });
  const beltTextures = createBeltTextures(app.renderer);
  const ambient = createAmbientView(world.grid.width, world.grid.height, sprites);
  const scenery = createSceneryView(world, data, terrain, sprites, looks, objects, island);
  const islandView = island ? createIslandView(world, island, app.renderer, data, sprites) : null;
  const tresorsView = createTresorsView(world);
  const evenementsView = createEvenementsView(world, data);
  const offshore = island ? createOffshoreView(world, island, sprites) : null;
  const tiles = createTilesView(world, objects, data, sprites, looks);
  const machines = createMachinesView(world, data, sprites, looks, objects);
  const belts = createBeltsView(world, sprites);
  const beltMarks = createBeltMarksView(world, objects);
  const beltItems = createBeltItemsView(world, data, belts, beltTextures, sprites);
  const beltPreview = createBeltPreviewView(world.grid, sprites);
  const energy = createEnergyView(world, data, power);
  worldLayer.addChild(scenery.ground);
  if (islandView) worldLayer.addChild(islandView.sea);
  if (offshore) worldLayer.addChild(offshore.layer);
  worldLayer.addChild(belts.layer, beltItems.layer, objects);
  if (islandView) worldLayer.addChild(islandView.fog);
  worldLayer.addChild(tresorsView.layer, evenementsView.layer);
  worldLayer.addChild(beltPreview.layer, energy.layer, ambient.layer);
  // Mine de gemmes : monde à part, plein écran, masqué en temps normal.
  const mine = createMineView(world, data);
  const port = createPortView(world, data);
  const roulette = createRouletteView((emoji) => sprites.symbol(emoji));
  app.stage.addChild(grass, worldLayer, mine.layer, port.layer, roulette.layer);

  let camera: Camera | null = null;
  let alpha = 0;

  const applyCamera = (): void => {
    mine.resize(app.screen.width, app.screen.height);
    port.resize(app.screen.width, app.screen.height);
    roulette.resize(app.screen.width, app.screen.height);
    if (!camera) return;
    const { zoom } = camera;
    const cx = isoX(camera.x, camera.y);
    const cy = isoY(camera.x, camera.y);
    const { width, height } = app.screen;
    worldLayer.scale.set(zoom);
    worldLayer.position.set(width / 2 - cx * zoom, height / 2 - cy * zoom);
    grass.width = width;
    grass.height = height;
    grass.tileScale.set(zoom);
    // Le motif a ses losanges centrés une demi-case à côté des cases.
    grass.tilePosition.set(worldLayer.position.x, worldLayer.position.y + (TILE_SIZE / 2) * zoom);

    const halfW = width / 2 / zoom;
    const halfH = height / 2 / zoom;
    scenery.setView(cx - halfW, cy - halfH, cx + halfW, cy + halfH);
    islandView?.setView(cx - halfW, cy - halfH, cx + halfW, cy + halfH);
    energy.setView(cx - halfW, cy - halfH, cx + halfW, cy + halfH);
    // Objets sur tapis : rectangle de grille englobant l'écran.
    const corners = [
      [cx - halfW, cy - halfH],
      [cx + halfW, cy - halfH],
      [cx - halfW, cy + halfH],
      [cx + halfW, cy + halfH],
    ] as const;
    const xs = corners.map(([x, y]) => gridX(x, y));
    const ys = corners.map(([x, y]) => gridY(x, y));
    beltItems.setView(Math.min(...xs), Math.min(...ys), Math.max(...xs) + TILE_SIZE, Math.max(...ys) + TILE_SIZE, zoom);
  };
  app.renderer.on('resize', applyCamera);

  // Synchro avant le rendu (le rendu de l'Application est en LOW).
  // belts.sync() précède beltItems.update() : segments et côtés d'entrée concordent.
  const syncView = (): void => {
    scenery.sync();
    scenery.animate(performance.now());
    ambient.sync(performance.now());
    islandView?.sync();
    tresorsView.sync();
    evenementsView.sync();
    offshore?.sync();
    tiles.sync();
    belts.sync();
    beltMarks.sync();
    belts.animate(performance.now());
    machines.syncStructure();
    machines.update();
    beltItems.update(alpha);
    energy.sync();
    mine.sync(performance.now());
    port.sync(performance.now());
    roulette.sync(performance.now());
  };
  syncView();
  app.ticker.add(syncView, undefined, UPDATE_PRIORITY.HIGH);

  let destroyed = false;
  return {
    canvas: app.canvas,
    setCamera(next: Camera): void {
      camera = next;
      applyCamera();
    },
    setAlpha(next: number): void {
      // NaN ou négatif → 0 ; ≥ 1 → juste sous 1.
      alpha = next >= 0 ? (next < 1 ? next : ALPHA_MAX) : 0;
    },
    setBeltPreview(preview: Readonly<BeltPreview> | null): void {
      if (energy.active()) energy.setPreview(preview?.cells ?? null);
      else beltPreview.set(preview);
    },
    setEnergyView(mode: EnergyMode): void {
      beltPreview.set(null);
      energy.setMode(mode);
    },
    setSiteView(site: SiteId | null): void {
      mine.setVisible(site === 'mine');
      port.setVisible(site === 'port');
      grass.visible = site === null;
      worldLayer.visible = site === null;
      mine.resize(app.screen.width, app.screen.height);
      port.resize(app.screen.width, app.screen.height);
    },
    playRoulette(spins: readonly RouletteSpin[], done: () => void): () => void {
      roulette.resize(app.screen.width, app.screen.height);
      roulette.play(spins, done);
      return () => roulette.skip();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      app.renderer.off('resize', applyCamera);
      app.ticker.remove(syncView);
      machines.destroy();
      tiles.destroy();
      scenery.destroy();
      islandView?.destroy();
      tresorsView.destroy();
      evenementsView.destroy();
      offshore?.destroy();
      beltItems.destroy();
      beltMarks.destroy();
      belts.destroy();
      beltPreview.destroy();
      energy.destroy();
      mine.destroy();
      port.destroy();
      roulette.destroy();
      app.destroy({ removeView: true }, { children: true });
      beltTextures.destroy();
    },
  };
}
