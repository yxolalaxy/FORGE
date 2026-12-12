/**
 * Domaine rendu : gisements (F1.1), couche statique.
 *
 * Les gisements sont immuables après `createWorld` : la couche est construite
 * UNE fois à l'init, puis plus jamais touchée (aucun coût par image hors
 * l'affichage d'un unique Graphics). Les cases consécutives d'une même ligne et
 * d'une même ressource sont fusionnées en un seul rectangle pour limiter la
 * géométrie.
 *
 * Couleur = `ResourceDef.color` (data/resources.json). Ressource absente des
 * données → DEPOSIT_FALLBACK_COLOR, sans plantage.
 *
 * Lit `world` et `data`, ne les écrit jamais. N'importe que ../core/types et pixi.js.
 */
import { Graphics } from 'pixi.js';
import { DEPOSIT_NONE, TILE_SIZE, type GameData, type WorldState } from '../core/types';
import { parseColor } from './color';

/** Couleur de repli d'un gisement dont la ressource est inconnue (gris neutre). */
export const DEPOSIT_FALLBACK_COLOR = 0x6b6f78;

export function createDepositsLayer(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
): Graphics {
  const { width, height } = world.grid;
  const deposits = world.deposits;

  // Palette : index k (1-based dans deposits) → couleur.
  const palette: number[] = [DEPOSIT_FALLBACK_COLOR];
  for (const resourceId of world.depositResources) {
    const def = data.resources.find((r) => r.id === resourceId);
    palette.push(parseColor(def?.color, DEPOSIT_FALLBACK_COLOR));
  }

  const g = new Graphics();
  g.eventMode = 'none';
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let x = 0;
    while (x < width) {
      const k = deposits[row + x] ?? DEPOSIT_NONE;
      if (k === DEPOSIT_NONE) {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < width && (deposits[row + end] ?? DEPOSIT_NONE) === k) end++;
      g.rect(x * TILE_SIZE, y * TILE_SIZE, (end - x) * TILE_SIZE, TILE_SIZE).fill(
        palette[k] ?? DEPOSIT_FALLBACK_COLOR,
      );
      x = end;
    }
  }
  return g;
}
