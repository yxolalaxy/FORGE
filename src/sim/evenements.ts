/**
 * FORGE — événements régionaux (data/evenements.json) : opportunités à durée
 * limitée (épave échouée, filon riche), jamais des destructions.
 *
 * - L'heure réelle arrive par commande (`eventClock`) ; le calendrier de chaque
 *   région ne dépend que de la graine du monde et de l'heure d'origine : le
 *   même événement tombe au même moment, jeu ouvert ou non. Un événement dont
 *   la fin est passée à la réouverture est simplement manqué.
 * - N'importe que `../core/types` et `./x`.
 */
import type { CommandRejectReason, EvenementActif, EvenementDef, EvenementRegionState, GameData, WorldState } from '../core/types';
import { createRng, rngInt } from './rng';
import { islandLayout, parcelIndexAt } from './island';
import { cacheCells, findFragment } from './tresors';
import { drawTrouvaille, grantTrouvaille } from './trouvailles';

const SALT = 0x7d3a51c9;
const MINUTE_MS = 60_000;
/** Plafond d'événements manqués examinés d'un coup (fermeture de plusieurs jours). */
const MAX_SKIPPED = 2000;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Tirage propre à (région, numéro, rôle) : indépendant de tout autre. */
function rngFor(world: Readonly<WorldState>, region: string, k: number, role: number): () => number {
  return createRng((world.seed ^ SALT ^ hash(region) ^ Math.imul(k + 1, 0x85ebca6b) ^ Math.imul(role, 0x27d4eb2f)) >>> 0);
}

/** Attente (ms) avant l'événement numéro k. */
function gapMs(world: Readonly<WorldState>, def: Readonly<EvenementDef>, k: number): number {
  const [lo, hi] = def.intervalleMin;
  const minutes = lo + rngInt(rngFor(world, def.region, k, 1), hi - lo + 1);
  return minutes * MINUTE_MS;
}

/** Cases libres d'une parcelle défrichée de la région (sol nu). */
function freeCells(world: Readonly<WorldState>, data: Readonly<GameData>, region: string): Set<number> {
  const layout = islandLayout(data);
  const island = world.island;
  const out = new Set<number>();
  if (layout === undefined || island === undefined) return out;
  const { width } = world.grid;
  for (const i of cacheCells(world, data, region)) {
    const p = parcelIndexAt(layout, island, i % width, Math.floor(i / width));
    if (island.parcels[p] === 'defrichee' && !world.tiles[i]) out.add(i);
  }
  return out;
}

function pickTarget(world: Readonly<WorldState>, data: Readonly<GameData>, def: Readonly<EvenementDef>, k: number): { x: number; y: number } | null {
  const cells = freeCells(world, data, def.region);
  const { width } = world.grid;
  const side = def.effet === 'filon' ? (def.filon?.cote ?? 1) : 1;
  const fits = (i: number): boolean => {
    for (let dy = 0; dy < side; dy += 1) for (let dx = 0; dx < side; dx += 1) if (!cells.has(i + dy * width + dx)) return false;
    return true;
  };
  const list = [...cells].filter(fits).sort((a, b) => a - b);
  if (list.length === 0) return null;
  const i = list[rngInt(rngFor(world, def.region, k, 2), list.length)]!;
  return { x: i % width, y: Math.floor(i / width) };
}

/** Heure réelle (mutation) : fin des événements écoulés, début de ceux qui tombent. */
export function eventClock(world: WorldState, data: Readonly<GameData>, now: number): void {
  const defs = data.evenements?.evenements;
  if (defs === undefined || !Number.isSafeInteger(now) || now < 0) return;
  const state = (world.evenements ??= { regions: {} });
  for (const def of defs) {
    let s: EvenementRegionState | undefined = state.regions[def.region];
    if (s === undefined) {
      s = { index: 0, debut: now + gapMs(world, def, 0) };
      state.regions[def.region] = s;
      world.revision += 1;
    }
    if (s.actif !== undefined && now >= s.actif.fin) {
      delete s.actif;
      world.revision += 1;
    }
    for (let guard = 0; now >= s.debut && guard < MAX_SKIPPED; guard += 1) {
      const start = s.debut;
      const k = s.index;
      s.index += 1;
      s.debut = start + gapMs(world, def, s.index);
      const fin = start + def.dureeMin * MINUTE_MS;
      if (fin <= now || s.actif !== undefined) continue;
      const at = pickTarget(world, data, def, k);
      if (at === null) continue;
      s.actif = { k, fin, ...at };
      world.revision += 1;
    }
  }
}

/** Admin (mutation) : lance tout de suite l'événement de chaque région ; vrai si au moins un a trouvé une case. */
export function forceEvents(world: WorldState, data: Readonly<GameData>, now: number): boolean {
  if (!Number.isSafeInteger(now) || now < 0) return false;
  eventClock(world, data, now);
  let any = false;
  for (const def of data.evenements?.evenements ?? []) {
    const s = world.evenements?.regions[def.region];
    if (s === undefined) continue;
    const at = pickTarget(world, data, def, s.index);
    if (at === null) continue;
    s.actif = { k: s.index, fin: now + def.dureeMin * MINUTE_MS, ...at };
    s.index += 1;
    any = true;
  }
  if (any) world.revision += 1;
  return any;
}

/** Événements en cours avec leur définition. */
export function activeEvents(world: Readonly<WorldState>, data: Readonly<GameData>): Array<{ def: EvenementDef; actif: EvenementActif }> {
  const out: Array<{ def: EvenementDef; actif: EvenementActif }> = [];
  for (const def of data.evenements?.evenements ?? []) {
    const actif = world.evenements?.regions[def.region]?.actif;
    if (actif !== undefined) out.push({ def, actif });
  }
  return out;
}

/** Épave échouée (pas encore ramassée) sur la case, ou null. */
export function eventSpotAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): { def: EvenementDef; actif: EvenementActif } | null {
  for (const e of activeEvents(world, data)) if (e.def.effet === 'epave' && e.actif.prise !== 1 && e.actif.x === x && e.actif.y === y) return e;
  return null;
}

/** Ressource du filon temporaire sous la case (null hors filon). Lu à chaque lecture de gisement : sortie rapide. */
export function eventFilonAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): string | null {
  const regions = world.evenements?.regions;
  if (regions === undefined) return null;
  for (const def of data.evenements?.evenements ?? []) {
    const a = regions[def.region]?.actif;
    if (a === undefined || def.effet !== 'filon' || def.filon === undefined) continue;
    if (x >= a.x && y >= a.y && x < a.x + def.filon.cote && y < a.y + def.filon.cote) return def.filon.ressource;
  }
  return null;
}

/** Ramasse l'épave sous la case (mutation) : or, pièces rares, trouvaille, fragment de carte. */
export function collectEvent(world: WorldState, data: Readonly<GameData>, x: number, y: number): CommandRejectReason | null {
  const found = eventSpotAt(world, data, x, y);
  const loot = found?.def.epave;
  if (found === null || loot === undefined) return 'empty';
  const { def, actif } = found;
  world.gold += loot.or;
  const inventory = (world.pieces ??= {});
  for (const [id, n] of Object.entries(loot.pieces)) inventory[id] = (inventory[id] ?? 0) + n;
  const layout = islandLayout(data);
  const p = layout && world.island ? parcelIndexAt(layout, world.island, x, y) : -1;
  if (loot.trouvaille) {
    const id = drawTrouvaille(world, data, 'epave', rngFor(world, def.region, actif.k, 3)(), null, null, def.region);
    if (id !== null) grantTrouvaille(world, id, p, data);
  }
  if (rngInt(rngFor(world, def.region, actif.k, 4), 100) < loot.fragmentPct) findFragment(world, data, def.region, `epave:evt${actif.k}`);
  actif.prise = 1;
  return null;
}

/** « ⛈️ Tempête · 24 min » pour la bannière ; vide s'il n'y a rien. */
export function eventBanner(world: Readonly<WorldState>, data: Readonly<GameData>, now: number): string {
  return activeEvents(world, data)
    .map(({ def, actif }) => `${def.icone} ${def.nom}${actif.prise === 1 ? ' ✔' : ''} · ${Math.max(0, Math.ceil((actif.fin - now) / MINUTE_MS))} min`)
    .join('  ');
}
