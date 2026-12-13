/** Trouvailles de collection : tirage et inventaire (déterministes). */
import type { EraId, GameData, ItemId, TrouvailleDef, WorldState } from '../core/types';
import { rngAdvance, rngValue } from './rng';

/** Sépare la suite des trouvailles de celles du terrain, du marché et des pièces. */
const SEED_SALT = 0x7120a11e;
const SCALE = 0x100000000;

/** Vrai si la trouvaille est déjà dans la collection (on ne l'obtient qu'une fois). */
function owns(world: Readonly<WorldState>, id: string): boolean {
  return (world.trouvailles?.[id] ?? 0) > 0;
}

/** Ajoute une trouvaille (mutation) et note où et quand ; sans effet si elle est déjà là. */
export function grantTrouvaille(world: WorldState, id: string, parcelle: number): void {
  if (owns(world, id)) return;
  (world.trouvailles ??= {})[id] = 1;
  (world.decouvertes ??= {})[id] = { parcelle, date: world.tick };
}

/** Objets de la source pas encore trouvés ; `upTo` : écarte les ères plus avancées. */
function candidates(world: Readonly<WorldState>, data: Readonly<GameData>, source: string, upTo: EraId | null): TrouvailleDef[] {
  const rank = (era: EraId): number => data.eras.findIndex((e) => e.id === era);
  return data.trouvailles?.filter((t) => t.type === 'objet' && t.sources.includes(source) && !owns(world, t.id)
    && (upTo === null || rank(t.ere) <= rank(upTo))) ?? [];
}

/**
 * Objet tiré (selon le poids de sa rareté) parmi ceux de la source pas encore
 * trouvés, ou null. `roll` : entier 32 bits. `ere` : préfère cette ère.
 */
export function drawTrouvaille(
  world: Readonly<WorldState>, data: Readonly<GameData>, source: string, roll: number,
  ere: EraId | null = null, upTo: EraId | null = null,
): string | null {
  const bal = data.trouvaillesBalance;
  if (bal === undefined) return null;
  const all = candidates(world, data, source, upTo);
  const same = all.filter((t) => t.ere === ere);
  const list = same.length > 0 ? same : all;
  const total = list.reduce((n, t) => n + bal.raretes[t.rarete].poids, 0);
  if (total <= 0) return null;
  let r = roll % total;
  for (const t of list) {
    r -= bal.raretes[t.rarete].poids;
    if (r < 0) return t.id;
  }
  return null;
}

/**
 * Page du journal que la source donne dans cet anneau, ou null : seulement la
 * première qui manque (dans l'ordre des données), dans son anneau ou plus près
 * du centre.
 */
export function nextPage(world: Readonly<WorldState>, data: Readonly<GameData>, source: string, anneau: number): string | null {
  const page = data.trouvailles?.find((t) => t.type === 'page' && !owns(world, t.id));
  if (page === undefined || !page.sources.includes(source) || page.anneau === undefined) return null;
  return anneau <= page.anneau ? page.id : null;
}

/** Vrai si fouiller la source donnerait un objet ou une page. */
export function canFind(
  world: Readonly<WorldState>, data: Readonly<GameData>, source: string, anneau: number, upTo: EraId | null = null,
): boolean {
  return candidates(world, data, source, upTo).length > 0 || nextPage(world, data, source, anneau) !== null;
}

/** Fin d'un cycle d'extraction de `item` : trouvaille très rare. */
export function rollExtractorTrouvaille(world: WorldState, data: Readonly<GameData>, item: ItemId, parcelle: number, mult: number): void {
  const bal = data.trouvaillesBalance;
  const list = data.trouvailles;
  if (bal === undefined || list === undefined || bal.tauxExtracteur <= 0) return;
  // Rien à tirer pour cet objet : la suite n'avance pas (et rien n'est alloué).
  let possible = false;
  for (let i = 0; !possible && i < list.length; i += 1) {
    const sources = list[i]!.sources;
    for (let j = 0; j < sources.length; j += 1) {
      const s = sources[j]!;
      if (s.startsWith('extracteur:') && s.endsWith(item) && s.length === item.length + 11) possible = true;
    }
  }
  if (!possible) return;
  const state = rngAdvance(world.trouvailleRng ?? (world.seed ^ SEED_SALT) >>> 0);
  world.trouvailleRng = state;
  if (rngValue(state) / SCALE >= bal.tauxExtracteur * mult) return;
  const id = drawTrouvaille(world, data, `extracteur:${item}`, rngValue(rngAdvance(state)));
  if (id !== null) grantTrouvaille(world, id, parcelle);
}
