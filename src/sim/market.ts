/**
 * FORGE — argent et marché (F2.1) : valeur de base des objets, cours boursier
 * fictif, vente par les comptoirs. Règles : `MarketBalance` (src/core/types/data.ts)
 * et `ItemQuote` / `MarketState` (src/core/types/world.ts).
 *
 * - N'importe que `../core/types` et `./x`.
 * - Déterministe : générateur entier dont l'état est dans le monde
 *   (`market.rng`), objets cotés dans l'ordre de `GameData.items`.
 * - Arithmétique entière ; aucune allocation en régime établi (un cours n'est
 *   créé qu'à la découverte d'un objet).
 */
import { TICK_RATE } from '../core/types';
import type {
  GameData,
  ItemDef,
  ItemId,
  ItemQuote,
  MarketBalance,
  MarketState,
  RecipeDef,
  WorldState,
} from '../core/types';
import { rngAdvance, rngValue } from './rng';

/** Unité des cours : 1000 ‰ = valeur de base. */
const PERMILLE = 1000;
/** Mélange de la graine du monde pour le marché (indépendant de la génération du terrain). */
const MARKET_SEED_SALT = 0x5bd1e995;

/** Marché neuf d'une partie de graine `seed` : aucun objet découvert. */
export function createMarket(seed: number): MarketState {
  return { rng: (seed ^ MARKET_SEED_SALT) >>> 0, quotes: {} };
}

/**
 * Valeurs de base (voir `MarketBalance`). Fonction pure ; `problems` reçoit
 * les objets sans valeur et les cycles de recettes.
 */
export function computeItemValues(
  items: readonly ItemDef[],
  recipes: readonly RecipeDef[],
  market: Readonly<MarketBalance>,
  problems: string[],
): Record<ItemId, number> {
  const values: Record<ItemId, number> = {};
  const producer = new Map<ItemId, RecipeDef>();
  for (const r of recipes) {
    for (const o of r.outputs) if (!producer.has(o.item)) producer.set(o.item, r);
  }
  const visiting = new Set<ItemId>();
  const failed = new Set<ItemId>();
  const valueOf = (item: ItemId): number | undefined => {
    const known = values[item];
    if (known !== undefined) return known;
    if (failed.has(item)) return undefined;
    const raw = market.rawValues[item];
    if (raw !== undefined) return (values[item] = raw);
    const r = producer.get(item);
    if (r === undefined) {
      failed.add(item);
      problems.push(`balance/market.json : objet « ${item} » sans valeur (ni brut, ni produit par une recette)`);
      return undefined;
    }
    if (visiting.has(item)) {
      failed.add(item);
      problems.push(`balance/market.json : cycle de recettes autour de « ${item} » (valeur incalculable)`);
      return undefined;
    }
    visiting.add(item);
    let sum = 0;
    let ok = true;
    for (const s of r.inputs) {
      const v = valueOf(s.item);
      if (v === undefined) ok = false;
      else sum += v * s.count;
    }
    visiting.delete(item);
    if (!ok) {
      failed.add(item);
      return undefined;
    }
    let outs = 0;
    for (const s of r.outputs) outs += s.count;
    // arrondi(sum × pct / (100 × outs)), demi vers le haut, en entiers.
    const den = 100 * outs;
    const v = Math.floor((2 * sum * market.transformBonusPct + den) / (2 * den));
    return (values[item] = v < 1 ? 1 : v);
  };
  for (const it of items) valueOf(it.id);
  return values;
}

/** Prix de vente d'un objet de valeur `value` sous le cours `q` (voir `ItemQuote.price`). */
export function quotePrice(
  value: number,
  trend: number,
  saturation: number,
  bal: Readonly<MarketBalance>,
  /** Majoration d'une nouvelle du marché, en %, hors des bornes du cours. */
  bonusPct = 0,
): number {
  let f = Math.floor((trend * (PERMILLE - saturation)) / PERMILLE);
  if (f < bal.minPermille) f = bal.minPermille;
  if (f > bal.maxPermille) f = bal.maxPermille;
  const p = Math.floor((value * f * (100 + bonusPct)) / (PERMILLE * 100));
  return p < 1 ? 1 : p;
}

function newsBonus(world: Readonly<WorldState>, item: ItemId): number {
  const news = world.news?.current;
  return news && news.item === item ? news.bonusPct : 0;
}

/** Recalcule le prix d'un objet coté (début ou fin d'une nouvelle). */
export function requote(world: WorldState, data: Readonly<GameData>, item: ItemId): void {
  const q = world.market.quotes[item];
  const value = data.itemValues[item];
  if (q === undefined || value === undefined) return;
  q.price = quotePrice(value, q.trend, q.saturation, data.balance.market, newsBonus(world, item));
}

/** Ajoute `gold` au solde et au total gagné (revenu par minute). */
export function earn(world: WorldState, gold: number): void {
  world.gold += gold;
  const stats = (world.stats ??= { made: {}, used: {} });
  stats.earned = (stats.earned ?? 0) + gold;
}

/**
 * Découvre `item` (ouvre son cours au pair) s'il ne l'est pas déjà et qu'il a
 * une valeur ; renvoie son cours ou undefined.
 */
export function discoverItem(world: WorldState, data: Readonly<GameData>, item: ItemId): ItemQuote | undefined {
  const quotes = world.market.quotes;
  const q = quotes[item];
  if (q !== undefined) return q;
  const value = data.itemValues[item];
  if (value === undefined) return undefined;
  const price = quotePrice(value, PERMILLE, 0, data.balance.market);
  const fresh: ItemQuote = { trend: PERMILLE, saturation: 0, price, history: [price] };
  quotes[item] = fresh;
  return fresh;
}

/**
 * Vend un objet au cours du moment (mutation) : `gold += price`, puis la
 * saturation monte et le prix est recalculé. Refusé (false) si l'objet n'a
 * pas de valeur dans les données actuelles.
 */
export function sellItem(world: WorldState, data: Readonly<GameData>, item: ItemId, bonusPct = 0): boolean {
  const q = discoverItem(world, data, item);
  if (q === undefined) return false;
  const bal = data.balance.market;
  // Prime de l'équipage (en %) : sur l'or reçu, sans changer le cours.
  earn(world, bonusPct > 0 ? Math.floor((q.price * (100 + bonusPct)) / 100) : q.price);
  const s = q.saturation + bal.saturationPerSalePermille;
  q.saturation = s > bal.maxSaturationPermille ? bal.maxSaturationPermille : s;
  requote(world, data, item);
  return true;
}

/** Ticks entre deux cotations (≥ 1). */
export function quoteTicks(bal: Readonly<MarketBalance>): number {
  const t = bal.quoteIntervalS * TICK_RATE;
  return t < 1 ? 1 : t;
}

/**
 * Cotation (mutation) si `world.tick` est un multiple de la période : pour
 * chaque objet découvert, dans l'ordre de `data.items` :
 * 1) pas aléatoire s ∈ [−vol, +vol] (un cran du générateur) ;
 * 2) trend += s + trunc((1000 − trend) × reversionPct / 100), borné à [min, max] ;
 * 3) saturation −= ⌈saturation × saturationRecoveryPct / 100⌉ ;
 * 4) prix recalculé et ajouté à l'historique (le plus ancien sort s'il est plein).
 * Puis les gemmes (data/gemmes.json) et les prises (data/peche.json) découvertes, dans l'ordre des fichiers.
 */
export function stepMarket(world: WorldState, data: Readonly<GameData>): void {
  const bal = data.balance.market;
  if (world.tick % quoteTicks(bal) !== 0) return;
  const items = data.items;
  for (let i = 0; i < items.length; i += 1) stepQuote(world, data, (items[i] as ItemDef).id);
  // Gemmes de la mine (après les objets : l'ordre des tirages des objets ne change pas).
  const gems = data.gemmes?.gemmes;
  if (gems !== undefined) for (let i = 0; i < gems.length; i += 1) stepQuote(world, data, gems[i]!.id);
  // Puis les prises du port de pêche.
  const fish = data.peche?.gemmes;
  if (fish !== undefined) for (let i = 0; i < fish.length; i += 1) stepQuote(world, data, fish[i]!.id);
}

/** Une cotation de `id` s'il est découvert et a une valeur (voir `stepMarket`). */
function stepQuote(world: WorldState, data: Readonly<GameData>, id: ItemId): void {
  const bal = data.balance.market;
  const market = world.market;
  const q = market.quotes[id];
  if (q === undefined) return;
  const value = data.itemValues[id];
  if (value === undefined) return;
  const span = 2 * bal.volatilityPermille + 1;
  market.rng = rngAdvance(market.rng);
  const s = (rngValue(market.rng) % span) - bal.volatilityPermille;
  let t = q.trend + s + Math.trunc(((PERMILLE - q.trend) * bal.reversionPct) / 100);
  if (t < bal.minPermille) t = bal.minPermille;
  if (t > bal.maxPermille) t = bal.maxPermille;
  q.trend = t;
  q.saturation -= Math.floor((q.saturation * bal.saturationRecoveryPct + 99) / 100);
  q.price = quotePrice(value, q.trend, q.saturation, bal, newsBonus(world, id));
  const h = q.history;
  if (h.length < bal.historyLength) {
    h.push(q.price);
  } else {
    for (let k = 1; k < h.length; k += 1) h[k - 1] = h[k] as number;
    h[h.length - 1] = q.price;
  }
}
