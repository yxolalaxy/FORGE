/**
 * Mesures partagées de l'interface HTML (barre d'outils, retours).
 * Aucune valeur de jeu ici : seulement de la mise en page.
 */

/** Côté minimal d'une cible tactile (px CSS). Règle : ≥ 44. */
export const TOUCH_TARGET_PX = 48;

/** Marge intérieure verticale de la barre d'outils (px CSS). */
export const TOOLBAR_PADDING_PX = 8;

/** Hauteur de la barre d'outils hors zone sûre (px CSS). */
export const TOOLBAR_HEIGHT_PX = TOUCH_TARGET_PX + 2 * TOOLBAR_PADDING_PX;

/** Ordre d'empilement des couches HTML au-dessus du canvas. */
export const Z_TOOLBAR = '20';
export const Z_FEEDBACK = '21';
