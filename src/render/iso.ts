/**
 * Projection isométrique 2:1 (grille → écran monde). Une case de TILE_SIZE
 * devient un losange de 2·TILE_SIZE × TILE_SIZE. Voir `ISO_PROJECTION` (entrée).
 */
export const isoX = (gx: number, gy: number): number => gx - gy;
export const isoY = (gx: number, gy: number): number => (gx + gy) / 2;
/** Inverse : point écran monde → pixels de grille. */
export const gridX = (px: number, py: number): number => py + px / 2;
export const gridY = (px: number, py: number): number => py - px / 2;
