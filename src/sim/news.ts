/**
 * FORGE — nouvelles du marché : de temps en temps, un objet découvert se vend
 * plus cher pendant un moment. Le bonus suit l'avancement. Déterministe :
 * générateur propre, les cours ne sont pas décalés.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { TICK_RATE } from '../core/types';
import type { GameData, ItemId, MarketNews, NewsState, WorldState } from '../core/types';
import { requote } from './market';
import { tierFor } from './progress';
import { rngAdvance, rngValue } from './rng';

/** Mélange de la graine du monde pour les nouvelles. */
const NEWS_SEED_SALT = 0x6c8e9cf5;
/** Attente avant de revérifier quand aucun objet concerné n'est découvert. */
const RETRY_TICKS = 5 * TICK_RATE;

function draw(world: Readonly<WorldState>, data: Readonly<GameData>, state: NewsState): MarketNews | null {
  const bal = data.balance.news;
  const tier = bal && tierFor(world, data, bal.tiers);
  if (!bal || !tier) return null;
  const known = bal.events
    .map((e) => ({ title: e.title, items: e.items.filter((i: ItemId) => world.market.quotes[i] !== undefined) }))
    .filter((e) => e.items.length > 0);
  if (known.length === 0) return null;
  state.rng = rngAdvance(state.rng);
  const event = known[rngValue(state.rng) % known.length]!;
  state.rng = rngAdvance(state.rng);
  const item = event.items[rngValue(state.rng) % event.items.length]!;
  return { title: event.title, item, bonusPct: tier.bonusPct, endTick: world.tick + bal.durationS * TICK_RATE };
}

/** Un tick (mutation) : fin de la nouvelle en cours, tirage de la suivante. */
export function stepNews(world: WorldState, data: Readonly<GameData>): void {
  const bal = data.balance.news;
  if (bal === undefined) return;
  const state = (world.news ??= {
    rng: (world.seed ^ NEWS_SEED_SALT) >>> 0,
    nextTick: world.tick + bal.firstDelayS * TICK_RATE,
    current: null,
  });
  const current = state.current;
  if (current !== null) {
    if (world.tick < current.endTick) return;
    state.current = null;
    state.nextTick = world.tick + bal.intervalS * TICK_RATE;
    requote(world, data, current.item);
    return;
  }
  if (world.tick < state.nextTick) return;
  state.current = draw(world, data, state);
  if (state.current === null) state.nextTick = world.tick + RETRY_TICKS;
  else requote(world, data, state.current.item);
}
