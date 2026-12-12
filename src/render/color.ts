/**
 * Domaine rendu : conversion des couleurs de données ("#rrggbb") en entier.
 * Appelé uniquement à l'initialisation ou à la resynchronisation (jamais par image).
 */

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** "#rrggbb" → 0xrrggbb ; valeur absente ou invalide → `fallback`. */
export function parseColor(value: string | undefined, fallback: number): number {
  if (value === undefined || !HEX_COLOR.test(value)) return fallback;
  return parseInt(value.slice(1), 16);
}
