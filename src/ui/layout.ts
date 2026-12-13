/**
 * Mesures partagées de l'interface HTML (barre d'outils, retours).
 * Aucune valeur de jeu ici : seulement de la mise en page.
 */

/** Côté minimal d'une cible tactile (px CSS). Règle : ≥ 44. */
export const TOUCH_TARGET_PX = 48;

/** Hauteur d'un bouton d'outil : image au-dessus du libellé (px CSS). */
export const TOOL_BUTTON_HEIGHT_PX = 84;

/** Marge intérieure verticale de la barre d'outils (px CSS). */
export const TOOLBAR_PADDING_PX = 8;

/** Hauteur de la barre d'outils hors zone sûre (px CSS). */
export const TOOLBAR_HEIGHT_PX = TOOL_BUTTON_HEIGHT_PX + 2 * TOOLBAR_PADDING_PX;

/** Ordre d'empilement des couches HTML au-dessus du canvas. */
/** Variable CSS : hauteur prise par les variantes du tapis, à ajouter au-dessus de la barre. */
export const STRIP_VAR = '--forge-strip';
export const Z_TOOLBAR = '20';
export const Z_FEEDBACK = '21';
/** Menu de construction, au-dessus des boutons flottants. */
export const Z_MENU = '25';
/** Écrans plein écran (arbre des compétences). */
export const Z_SCREEN = '30';
