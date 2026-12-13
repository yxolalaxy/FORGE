/**
 * Format de sauvegarde (F1.5) : encodage et validation, fonctions pures.
 * Un contenu illisible donne null, jamais une exception ni un monde bancal.
 * Les identifiants inconnus des données actuelles (machine, objet, recette)
 * sont acceptés : la simulation les ignore.
 * Champs ajoutés après F1.5 (même SAVE_VERSION) : absents, ils prennent leur
 * valeur de partie neuve (`withDefaults`) ; présents, ils sont vérifiés.
 */
import { BELT_SPLITTER, LEGACY_RESEARCH_ORDER, MAX_MACHINE_SIZE, PARCEL_STATES, POWER_SCALE, SAVE_VERSION, TILE_BELT, TILE_MACHINE } from '../core/types';
import type { Camera, ResearchState, SaveFile, WorldState } from '../core/types';
import { checkBelts, createMarket, rebuildBelts } from '../sim/index';

/** Côté de grille au-delà duquel une sauvegarde est jugée corrompue. */
const MAX_GRID_SIDE = 8192;

export function encodeSave(world: Readonly<WorldState>, camera: Readonly<Camera>): string {
  return JSON.stringify({ version: SAVE_VERSION, world, camera });
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isArrayOf = (v: unknown, ok: (e: unknown) => boolean, length?: number): v is unknown[] =>
  Array.isArray(v) && (length === undefined || v.length === length) && v.every(ok);
/** Valeurs par case : tableau dense de longueur n, ou objet creux index → valeur. */
const isCells = (v: unknown, n: number, ok: (e: unknown) => boolean): v is Record<number, number> =>
  Array.isArray(v)
    ? v.length === n && v.every(ok)
    : isObj(v) && Object.entries(v).every(([k, e]) => isInt(Number(k), 0, n - 1) && ok(e));
const isStacks = (v: unknown): boolean => isArrayOf(v, (s) => isObj(s) && isStr(s.item) && isInt(s.count, 1));

function isMachines(v: unknown, tiles: Record<number, number>, width: number, height: number, nextId: number): boolean {
  if (!Array.isArray(v)) return false;
  const used = new Set<number>();
  let prevId = 0;
  for (const m of v) {
    if (!isObj(m) || !isInt(m.id, prevId + 1, nextId - 1) || !isStr(m.machine)) return false;
    if (!isInt(m.x, 0, width - 1) || !isInt(m.y, 0, height - 1) || !isInt(m.dir, 0, 3)) return false;
    if (!isInt(m.progress) || !isStacks(m.input) || !isStacks(m.buffer)) return false;
    if (m.charge !== undefined && !isInt(m.charge, 0, POWER_SCALE - 1)) return false;
    if (m.level !== undefined && !isInt(m.level, 2, 64)) return false;
    if (m.paid !== undefined && !isInt(m.paid)) return false;
    if (m.recipe !== null && !isStr(m.recipe)) return false;
    if (m.size !== undefined && !isInt(m.size, 2, MAX_MACHINE_SIZE)) return false;
    const size = (m.size as number | undefined) ?? 1;
    if (m.x + size > width || m.y + size > height) return false;
    for (let dy = 0; dy < size; dy += 1) {
      for (let dx = 0; dx < size; dx += 1) {
        const t = (m.y + dy) * width + m.x + dx;
        if (tiles[t] !== TILE_MACHINE || used.has(t)) return false;
        used.add(t);
      }
    }
    prevId = m.id;
  }
  return used.size === Object.values(tiles).filter((k) => k === TILE_MACHINE).length;
}

const isQuote = (q: unknown): boolean =>
  isObj(q) &&
  isInt(q.trend) &&
  isInt(q.saturation, 0, 999) &&
  isInt(q.price, 1) &&
  isArrayOf(q.history, (p) => isInt(p, 1));

/** F2.1 : marché présent et bien formé, ou absent. */
const isMarketOrAbsent = (m: unknown): boolean =>
  m === undefined || (isObj(m) && isInt(m.rng, 0, 0xffffffff) && isObj(m.quotes) && Object.values(m.quotes).every(isQuote));

/** Forme actuelle (arbre) ou ancienne (linéaire : `done` numérique). */
function isResearch(r: unknown): boolean {
  if (!isObj(r)) return false;
  if (isInt(r.done)) return isStacks(r.delivered);
  return (
    isArrayOf(r.done, isStr) &&
    (r.active === null || isStr(r.active)) &&
    isObj(r.progress) &&
    Object.values(r.progress).every(isStacks)
  );
}

/** Ancienne recherche linéaire → arbre : mêmes acquis, même livraison en cours. */
function migrateResearch(r: Obj): ResearchState {
  const count = r.done as number;
  const delivered = r.delivered as ResearchState['progress'][string];
  const active = LEGACY_RESEARCH_ORDER[count] ?? null;
  return {
    done: LEGACY_RESEARCH_ORDER.slice(0, count),
    active,
    progress: active !== null && delivered.length > 0 ? { [active]: delivered } : {},
  };
}

/** Complète en place les champs absents d'une sauvegarde plus ancienne (formes déjà vérifiées). */
function withDefaults(w: Obj): void {
  const research = w.research as Obj;
  if (typeof research.done === 'number') w.research = migrateResearch(research);
  if (w.natural && w.rivers === undefined) {
    // Sauvegarde d'avant les rivières : aucune ne doit passer sous une construction.
    const cleared = (w.cleared ??= {}) as Record<string, number>;
    for (const [i, kind] of Object.entries(w.tiles as Record<string, number>)) if (kind > 0) cleared[i] = 1;
    w.rivers = true;
  }
  if (w.island !== undefined && (w.obstacles === undefined || w.contenus === undefined || w.epaves === undefined || w.reperes === undefined || w.maison === undefined)) {
    // Sauvegarde d'avant les obstacles ou le contenu des parcelles : rien ne doit
    // apparaître sous une construction.
    const cleared = (w.cleared ??= {}) as Record<string, number>;
    for (const [i, kind] of Object.entries(w.tiles as Record<string, number>)) if (kind > 0) cleared[i] = 1;
    w.obstacles = true;
    w.contenus = true;
    w.epaves = true;
    w.reperes ??= {};
    w.maison = true;
  }
  if (w.gold === undefined) w.gold = 0;
  if (w.market === undefined) w.market = createMarket(w.seed as number);
  if (w.cables === undefined) w.cables = {};
  if (w.power === undefined) w.power = { capacityKw: 0, demandKw: 0, suppliedKw: 0 };
}

/** F2.2 : bilan électrique présent et bien formé, ou absent. */
const isPowerOrAbsent = (p: unknown): boolean =>
  p === undefined || (isObj(p) && isInt(p.capacityKw) && isInt(p.demandKw) && isInt(p.suppliedKw));

const isOrder = (o: unknown): boolean =>
  isObj(o) && isStr(o.client) && isStr(o.size) && isStr(o.item) && isInt(o.count, 1) && isInt(o.reward) && isInt(o.delivered) && isInt(o.deadline);
const isOrders = (o: unknown): boolean =>
  isObj(o) &&
  isInt(o.rng, 0, 0xffffffff) &&
  isInt(o.nextTick) &&
  isInt(o.completed) &&
  isInt(o.streak) &&
  isArrayOf(o.offers, isOrder) &&
  (o.active === null || isOrder(o.active));
const isNews = (n: unknown): boolean =>
  isObj(n) &&
  isInt(n.rng, 0, 0xffffffff) &&
  isInt(n.nextTick) &&
  (n.current === null ||
    (isObj(n.current) && isStr(n.current.title) && isStr(n.current.item) && isInt(n.current.bonusPct) && isInt(n.current.endTick)));

/** Commandes d'avant les offres au choix : une seule offre, sans client. */
function migrateOrders(o: unknown): void {
  if (!isObj(o) || Array.isArray(o.offers)) return;
  const named = (c: unknown): unknown => (isObj(c) ? { client: 'Client', size: 'Moyenne', ...c } : c);
  o.offers = o.offer ? [named(o.offer)] : [];
  o.active = named(o.active);
  o.streak = 0;
  delete o.offer;
}

/** Île : origine dans la grille et un état connu par parcelle. */
function isIsland(v: unknown, width: number, height: number): boolean {
  return (
    isObj(v) &&
    isInt(v.x, 0, width - 1) &&
    isInt(v.y, 0, height - 1) &&
    isArrayOf(v.parcels, (s) => (PARCEL_STATES as readonly unknown[]).includes(s)) &&
    v.parcels.length > 0
  );
}

function isWorld(w: unknown): w is WorldState {
  if (!isObj(w) || !isObj(w.grid)) return false;
  const { width, height } = w.grid;
  if (!isInt(width, 1, MAX_GRID_SIDE) || !isInt(height, 1, MAX_GRID_SIDE)) return false;
  const n = width * height;
  if (!isInt(w.tick) || !isInt(w.revision) || !isInt(w.seed) || !isInt(w.nextEntityId, 1)) return false;
  if (!isCells(w.tiles, n, (k) => isInt(k, 0, TILE_BELT))) return false;
  if (w.natural !== undefined && typeof w.natural !== 'boolean') return false;
  if (w.cables !== undefined && !(isObj(w.cables) && isCells(w.cables, n, (k) => k === 1))) return false;
  if (w.rivers !== undefined && typeof w.rivers !== 'boolean') return false;
  if (w.obstacles !== undefined && typeof w.obstacles !== 'boolean') return false;
  if (w.contenus !== undefined && typeof w.contenus !== 'boolean') return false;
  if (w.epaves !== undefined && typeof w.epaves !== 'boolean') return false;
  if (w.maison !== undefined && typeof w.maison !== 'boolean') return false;
  if (w.trouvailles !== undefined && !(isObj(w.trouvailles) && Object.values(w.trouvailles).every((v) => isInt(v, 1)))) return false;
  if (w.reperes !== undefined && !(isObj(w.reperes) && Object.values(w.reperes).every((v) => v === 1))) return false;
  if (w.decouvertes !== undefined && !(isObj(w.decouvertes) && Object.values(w.decouvertes).every((d) => isObj(d) && isInt(d.parcelle, -1) && isInt(d.date)))) return false;
  if (w.trouvailleRng !== undefined && !isInt(w.trouvailleRng, 0, 0xffffffff)) return false;
  if (w.ruines !== undefined && !isCells(w.ruines, n, (k) => isInt(k, 0, 1))) return false;
  if (w.fragments !== undefined && !(typeof w.fragments === 'object' && w.fragments !== null && Object.values(w.fragments).every((v) => isInt(v, 1, 99)))) return false;
  if (w.cleared !== undefined && !isCells(w.cleared, n, (k) => isInt(k, 0, 1))) return false;
  if (!isArrayOf(w.depositResources, isStr)) return false;
  const resources = w.depositResources.length;
  if (!isCells(w.deposits, n, (k) => isInt(k, 0, resources))) return false;
  if (!isMachines(w.machines, w.tiles, width, height, w.nextEntityId)) return false;
  if (!isCells(w.beltDirs, n, (d) => isInt(d, 0, 3))) return false;
  if (w.beltKinds !== undefined && !(isObj(w.beltKinds) && isCells(w.beltKinds, n, (k) => isInt(k, 1, 3)))) return false;
  if (w.tunnels !== undefined && !(isObj(w.tunnels) && isCells(w.tunnels, n, (t) => isInt(t, 0, n - 1)))) return false;
  const isSegment = (s: unknown): boolean =>
    isObj(s) &&
    (s.hidden === undefined || isInt(s.hidden, 1, MAX_GRID_SIDE)) &&
    (s.outs === undefined || isArrayOf(s.outs, (o) => isInt(o))) &&
    (s.turn === undefined || isInt(s.turn, 0, 2)) &&
    isArrayOf(s.tiles, (t) => isInt(t, 0, n - 1)) &&
    isArrayOf(s.items, isStr) &&
    isArrayOf(s.gaps, (g) => isInt(g), s.items.length) &&
    isInt(s.next, -1) &&
    isInt(s.tailGap);
  if (!isArrayOf(w.belts, isSegment)) return false;
  if (!isResearch(w.research)) return false;
  // Commandes clients illisibles : elles repartent de zéro sans perdre la partie.
  migrateOrders(w.orders);
  if (w.orders !== undefined && !isOrders(w.orders)) delete w.orders;
  if (w.news !== undefined && !isNews(w.news)) delete w.news;
  if (w.gold !== undefined && !isInt(w.gold)) return false;
  if (w.grantedStartingGold !== undefined && typeof w.grantedStartingGold !== 'boolean') return false;
  if (!isMarketOrAbsent(w.market)) return false;
  if (!isPowerOrAbsent(w.power)) return false;
  if (w.pieces !== undefined && !(isObj(w.pieces) && Object.values(w.pieces).every((n) => isInt(n)))) return false;
  if (w.pieceRng !== undefined && !isInt(w.pieceRng, 0, 0xffffffff)) return false;
  if (w.admin !== undefined && !(isObj(w.admin) && typeof w.admin.unlimitedPower === 'boolean')) return false;
  if (w.island !== undefined && !isIsland(w.island, width, height)) return false;
  // Simple compteur d'affichage : illisible, il repart de zéro sans perdre la partie.
  const isCounts = (v: unknown): boolean => isObj(v) && Object.values(v).every((n) => isInt(n));
  if (w.stats !== undefined && !(isObj(w.stats) && isCounts(w.stats.made) && isCounts(w.stats.used))) delete w.stats;
  withDefaults(w);
  // Splitters d'avant la 3e sortie : leurs segments sont recalculés (objets gardés).
  if (Object.values((w.beltKinds ?? {}) as Record<string, number>).includes(BELT_SPLITTER)) rebuildBelts(w as unknown as WorldState);
  // Formes vérifiées : la simulation peut contrôler la cohérence des tapis.
  return checkBelts(w as unknown as WorldState).length === 0;
}

function readCamera(c: unknown): Camera | null {
  if (!isObj(c)) return null;
  const { x, y, zoom } = c;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom)) return null;
  return { x: x as number, y: y as number, zoom: zoom as number };
}

export function decodeSave(text: string): SaveFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(raw) || raw.version !== SAVE_VERSION || !isWorld(raw.world)) return null;
  return { version: SAVE_VERSION, world: raw.world, camera: readCamera(raw.camera) };
}
