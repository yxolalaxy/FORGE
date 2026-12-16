/** Trouvailles de collection : tirage et inventaire (déterministes). */
import { distinctTrouvailles, exposedCount, TICKS_PER_MINUTE } from '../core/types';
import type { CommandRejectReason, EraId, GameData, ItemId, TrouvailleDef, WorldState } from '../core/types';
import { awardBox } from './boites';
import { rngAdvance, rngValue } from './rng';

/** Sépare la suite des trouvailles de celles du terrain, du marché et des pièces. */
const SEED_SALT = 0x7120a11e;
const SCALE = 0x100000000;

/** Vrai si la trouvaille est déjà dans la collection (on ne l'obtient qu'une fois). */
function owns(world: Readonly<WorldState>, id: string): boolean {
  return (world.trouvailles?.[id] ?? 0) > 0;
}

/** Ajoute une trouvaille (mutation) et note où et quand ; sans effet si elle est déjà là. `data` : donne la boîte de la rareté. */
export function grantTrouvaille(world: WorldState, id: string, parcelle: number, data?: Readonly<GameData>): void {
  if (owns(world, id)) return;
  (world.trouvailles ??= {})[id] = 1;
  (world.decouvertes ??= {})[id] = { parcelle, date: world.tick };
  // Première obtention : une boîte selon la rareté (les pages du journal n'en donnent pas).
  const def = data?.trouvailles?.find((t) => t.id === id);
  if (data !== undefined && def?.type === 'objet') awardBox(world, data, data.boitesBalance?.sources?.trouvailles?.[def.rarete]);
}

/** Objets de la source pas encore trouvés ; `upTo` : écarte les ères plus avancées. */
function candidates(world: Readonly<WorldState>, data: Readonly<GameData>, source: string, upTo: EraId | null): TrouvailleDef[] {
  const rank = (era: EraId): number => data.eras.findIndex((e) => e.id === era);
  return data.trouvailles?.filter((t) => t.type === 'objet' && t.sources.includes(source) && !owns(world, t.id)
    && (upTo === null || rank(t.ere) <= rank(upTo))) ?? [];
}

/**
 * Objet tiré (selon le poids de sa rareté) parmi ceux de la source pas encore
 * trouvés, ou null. `roll` : entier 32 bits. Préférence : la région (carte
 * Tiled, `TrouvailleDef.region`), sinon l'ère `ere`, sinon tous.
 */
export function drawTrouvaille(
  world: Readonly<WorldState>, data: Readonly<GameData>, source: string, roll: number,
  ere: EraId | null = null, upTo: EraId | null = null, region: string | null = null,
): string | null {
  const bal = data.trouvaillesBalance;
  if (bal === undefined) return null;
  const all = candidates(world, data, source, upTo);
  const here = region === null ? [] : all.filter((t) => t.region === region);
  const same = here.length > 0 ? here : all.filter((t) => t.ere === ere);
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
 * Page du journal que la source donne dans une zone de l'ère `ere`, ou null :
 * seulement la première qui manque (dans l'ordre des données), sur une île de
 * son ère ou d'une ère plus avancée.
 */
export function nextPage(world: Readonly<WorldState>, data: Readonly<GameData>, source: string, ere: EraId | null): string | null {
  const page = data.trouvailles?.find((t) => t.type === 'page' && !owns(world, t.id));
  if (page === undefined || !page.sources.includes(source) || ere === null) return null;
  const at = data.eras.findIndex((e) => e.id === ere);
  return at >= 0 && at >= data.eras.findIndex((e) => e.id === page.ere) ? page.id : null;
}

/** Vrai si fouiller la source donnerait un objet ou une page. */
export function canFind(
  world: Readonly<WorldState>, data: Readonly<GameData>, source: string, ere: EraId | null, upTo: EraId | null = null,
): boolean {
  return candidates(world, data, source, upTo).length > 0 || nextPage(world, data, source, ere) !== null;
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
  if (id !== null) grantTrouvaille(world, id, parcelle, data);
}

/** Un tick de visiteurs : l'or s'accumule à la maison jusqu'au plafond. */
export function stepVisitors(world: WorldState, data: Readonly<GameData>): void {
  const bal = data.trouvaillesBalance;
  if (bal === undefined) return;
  const rate = bal.orParTrouvaille * distinctTrouvailles(world, data);
  if (rate === 0) return;
  const box = (world.visiteurs ??= { or: 0, reste: 0 });
  if (box.or >= bal.plafondVisiteurs) {
    box.reste = 0;
    return;
  }
  box.reste += rate;
  while (box.reste >= TICKS_PER_MINUTE && box.or < bal.plafondVisiteurs) {
    box.reste -= TICKS_PER_MINUTE;
    box.or += 1;
  }
}

export function collectVisitors(world: WorldState): CommandRejectReason | null {
  const box = world.visiteurs;
  if (box === undefined || box.or < 1) return 'empty';
  world.gold += box.or;
  const stats = (world.stats ??= { made: {}, used: {} });
  stats.earned = (stats.earned ?? 0) + box.or;
  box.or = 0;
  return null;
}

/** Donne un exemplaire en trop (ni le dernier, ni un exposé) contre des pièces. */
export function giveDuplicate(world: WorldState, data: Readonly<GameData>, id: string): CommandRejectReason | null {
  const def = data.trouvailles?.find((t) => t.id === id);
  const n = world.trouvailles?.[id] ?? 0;
  const bal = data.trouvaillesBalance;
  if (def === undefined || bal === undefined || n < 2 || n - 1 < exposedCount(world, id)) return 'noDuplicate';
  world.trouvailles![id] = n - 1;
  for (const [piece, count] of Object.entries(bal.raretes[def.rarete].don)) {
    const inventory = (world.pieces ??= {});
    inventory[piece] = (inventory[piece] ?? 0) + count;
  }
  return null;
}

/** Vrai s'il reste un exemplaire de cet objet à exposer. */
export function canExpose(world: Readonly<WorldState>, data: Readonly<GameData>, id: string): boolean {
  return data.trouvailles?.find((t) => t.id === id)?.type === 'objet' && (world.trouvailles?.[id] ?? 0) > exposedCount(world, id);
}

/** Admin : un exemplaire de plus de chaque objet (un 2e appui fait les doublons). */
export function addAllFinds(world: WorldState, data: Readonly<GameData>): void {
  for (const t of data.trouvailles ?? []) {
    if (t.type !== 'objet') continue;
    if (!owns(world, t.id)) grantTrouvaille(world, t.id, -1, data);
    else world.trouvailles![t.id]! += 1;
  }
}
