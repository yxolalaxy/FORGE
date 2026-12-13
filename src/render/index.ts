/**
 * Domaine rendu : affichage PixiJS. Lit l'état du monde, ne le modifie jamais.
 * F0.2 : grille du monde (construite une fois) + application de la caméra.
 * F0.3 : tuiles posées, mises à jour seulement quand world.revision change.
 * F1.1 : gisements (statiques, depuis les données) et machines (corps, flèche
 *        de sortie, jauge de tampon relue à chaque image sans allocation).
 *        Ordre des couches : fond → gisements → tuiles → machines → lignes.
 *        Rien ne bouge entre deux ticks en F1.1 : pas d'interpolation.
 * F1.2 : tapis (cases en pool, formes droite/coin, resynchro sur revision),
 *        objets (ParticleContainer, extrapolés avec `alpha`, masqués sous
 *        zoom 0,25), aperçu de tracé. TILE_BELT n'est pas dessiné par tiles.ts.
 *        Ordre des couches : fond → gisements → tuiles → tapis → machines →
 *        objets → lignes → aperçu.
 *
 * N'importe que des types/constantes de ../core/types (ni src/input, ni src/sim).
 */
import { Application, Container, Graphics, UPDATE_PRIORITY } from 'pixi.js';
import {
  TILE_SIZE,
  type BeltPreview,
  type Camera,
  type GameData,
  type WorldState,
} from '../core/types';
import { createBeltItemsView } from './beltItems';
import { createBeltPreviewView } from './beltPreview';
import { createBeltsView } from './belts';
import { createBeltTextures } from './beltTextures';
import { createDepositsLayer } from './deposits';
import { createMachinesView } from './machines';
import { createTilesView } from './tiles';

/** Couleur de fond : identique au CSS de index.html (#14161b). */
const BACKGROUND = 0x14161b;
/** Fond de grille : un peu plus clair que le fond pour voir les bords. */
const GRID_BACKGROUND = 0x1c1f26;
const GRID_LINE_COLOR = 0x2c313b;
/** Au-delà de 2, coût GPU élevé sur mobile pour un gain invisible. */
const MAX_RESOLUTION = 2;
/** Plus grand alpha accepté (strictement < 1). */
const ALPHA_MAX = 1 - Number.EPSILON;

export interface RendererHandle {
  /** Canvas du rendu, pour brancher l'entrée (Pointer Events DOM). */
  readonly canvas: HTMLCanvasElement;
  /** Mémorise et applique la caméra (seuls scale/position de worldLayer changent). */
  setCamera(camera: Camera): void;
  /** Fraction du tick en cours [0, 1), appelée à chaque image par main.ts (bornée ici). */
  setAlpha(alpha: number): void;
  /** Aperçu du tracé en cours (null = aucun). Copié, la référence n'est pas gardée. */
  setBeltPreview(preview: Readonly<BeltPreview> | null): void;
  destroy(): void;
}

/**
 * Construit la grille une seule fois, en coordonnées monde.
 * Ordre : fond, puis `contentLayers` (gisements, tuiles, tapis, machines, objets),
 * puis lignes, puis `overlayLayers` (aperçu).
 */
function buildGrid(
  world: Readonly<WorldState>,
  contentLayers: readonly Container[],
  overlayLayers: readonly Container[],
): Container {
  const { width, height } = world.grid;
  const pxW = width * TILE_SIZE;
  const pxH = height * TILE_SIZE;

  // Groupe de rendu : la transformation caméra (pan/zoom) est appliquée par le GPU
  // au groupe entier, sans recalculer la transformation monde de chaque tuile.
  // L'ordre d'affichage interne (fond, tuiles, lignes) reste celui des addChild.
  const layer = new Container({ isRenderGroup: true });

  const background = new Graphics().rect(0, 0, pxW, pxH).fill(GRID_BACKGROUND);
  layer.addChild(background);
  for (const content of contentLayers) layer.addChild(content);

  // Un unique Graphics pour les (width+1) + (height+1) lignes ;
  // pixelLine garde des lignes d'1 px physique à tout zoom.
  const lines = new Graphics();
  for (let x = 0; x <= width; x++) {
    const px = x * TILE_SIZE;
    lines.moveTo(px, 0).lineTo(px, pxH);
  }
  for (let y = 0; y <= height; y++) {
    const py = y * TILE_SIZE;
    lines.moveTo(0, py).lineTo(pxW, py);
  }
  lines.stroke({ width: 1, pixelLine: true, color: GRID_LINE_COLOR });
  layer.addChild(lines);
  for (const overlay of overlayLayers) layer.addChild(overlay);

  return layer;
}

export async function initRenderer(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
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

  const deposits = createDepositsLayer(world, data);
  const tiles = createTilesView(world);
  const machines = createMachinesView(world, data);
  const beltTextures = createBeltTextures(app.renderer);
  const belts = createBeltsView(world, beltTextures);
  const beltItems = createBeltItemsView(world, data, belts, beltTextures);
  const beltPreview = createBeltPreviewView(world.grid, beltTextures);
  const worldLayer = buildGrid(
    world,
    [deposits, tiles.layer, belts.layer, machines.layer, beltItems.layer],
    [beltPreview.layer],
  );
  app.stage.addChild(worldLayer);

  // Dernière caméra reçue (null tant que l'entrée n'en a pas fourni).
  let camera: Camera | null = null;
  // Fraction du tick en cours, bornée à [0, 1).
  let alpha = 0;

  // Formule de types.ts (section « Vue ») : sx = (wx − cx)·zoom + vw/2.
  const applyCamera = (): void => {
    if (!camera) return;
    worldLayer.scale.set(camera.zoom);
    worldLayer.position.set(
      app.screen.width / 2 - camera.x * camera.zoom,
      app.screen.height / 2 - camera.y * camera.zoom,
    );
    // Culling des machines : tuiles couvertes par l'écran (+1 de marge).
    const halfW = app.screen.width / 2 / camera.zoom;
    const halfH = app.screen.height / 2 / camera.zoom;
    const minTX = Math.floor((camera.x - halfW) / TILE_SIZE) - 1;
    const minTY = Math.floor((camera.y - halfH) / TILE_SIZE) - 1;
    const maxTX = Math.floor((camera.x + halfW) / TILE_SIZE) + 1;
    const maxTY = Math.floor((camera.y + halfH) / TILE_SIZE) + 1;
    machines.setVisibleTiles(minTX, minTY, maxTX, maxTY);
    belts.setVisibleTiles(minTX, minTY, maxTX, maxTY);
    beltItems.setView(
      camera.x - halfW,
      camera.y - halfH,
      camera.x + halfW,
      camera.y + halfH,
      camera.zoom,
    );
  };
  app.renderer.on('resize', applyCamera);

  // Synchro avant le rendu (le rendu de l'Application est en LOW).
  // Structure (tuiles, tapis, vues machines) : retour immédiat si
  // world.revision n'a pas changé. Jauges et objets : relus à chaque image,
  // sans allocation. belts.sync() précède beltItems.update() dans le même
  // appel : segments et données dérivées (côtés d'entrée, boîtes) concordent.
  const syncView = (): void => {
    tiles.sync();
    belts.sync();
    machines.syncStructure();
    machines.update();
    beltItems.update(alpha);
  };
  syncView(); // monde éventuellement déjà non vide (sauvegarde chargée)
  app.ticker.add(syncView, undefined, UPDATE_PRIORITY.HIGH);

  let destroyed = false;
  return {
    canvas: app.canvas,
    setCamera(next: Camera): void {
      camera = next;
      applyCamera();
    },
    setAlpha(next: number): void {
      // NaN ou négatif → 0 ; ≥ 1 → juste sous 1 (jamais une avance d'un tick entier).
      alpha = next >= 0 ? (next < 1 ? next : ALPHA_MAX) : 0;
    },
    setBeltPreview(preview: Readonly<BeltPreview> | null): void {
      beltPreview.set(preview);
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      app.renderer.off('resize', applyCamera);
      app.ticker.remove(syncView);
      machines.destroy();
      beltItems.destroy();
      belts.destroy();
      beltPreview.destroy();
      // removeView : retire le canvas du DOM ; children : libère la grille.
      app.destroy({ removeView: true }, { children: true });
      beltTextures.destroy();
    },
  };
}
