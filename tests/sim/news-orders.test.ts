/** Nouvelles du marché et offres de commandes, avec les vraies données. */
import { describe, expect, it } from 'vitest';
import type { GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { incomePerMinute } from '../../src/ui/market';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const size = { width: 20, height: 20 };
const news = REAL.balance.news!;

/** `research` étapes d'avancement : recherches, puis maisons visitées. */
function trading(research = 0): WorldState {
  const w = createWorld(REAL, { size, admin: true });
  w.research.done = REAL.research.slice(0, research).map((r) => r.id);
  for (const r of REAL.reperes!.filter((h) => h.debloque).slice(0, Math.max(0, research - REAL.research.length))) (w.reperes ??= {})[r.id] = 1;
  w.market.quotes.planche = { trend: 1000, saturation: 0, price: 10, history: [10] };
  return w;
}

const run = (w: WorldState, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, REAL);
};

describe('sim — nouvelles du marché', () => {
  it('majore le prix pendant sa durée, puis le prix revient', () => {
    const w = trading();
    run(w, news.firstDelayS * 20 + 1);
    const current = w.news!.current!;
    expect(current).toMatchObject({ item: 'planche', bonusPct: news.tiers[0]!.bonusPct });
    const value = REAL.itemValues.planche!;
    const boosted = w.market.quotes.planche!.price;
    run(w, news.durationS * 20);
    expect(w.news!.current).toBeNull();
    expect(boosted).toBeGreaterThan(value);
    expect(w.market.quotes.planche!.price).toBeLessThan(boosted);
  });

  it('pèse plus lourd quand le joueur avance, et survit à la sauvegarde', () => {
    const w = trading(REAL.research.length + REAL.reperes!.length);
    run(w, news.firstDelayS * 20 + 1);
    expect(w.news!.current!.bonusPct).toBe(news.tiers.at(-1)!.bonusPct);
    const saved = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(saved?.world.news).toEqual(w.news);
  });
});

describe('sim — offres de commandes', () => {
  const offer = (w: WorldState) => {
    expect(applyCommand(w, { type: 'adminOrder', action: 'offer' }, REAL)).toEqual({ ok: true });
    return w.orders!.offers;
  };

  it('propose une offre par taille, de clients différents', () => {
    const offers = offer(trading());
    expect(offers.map((o) => o.size)).toEqual(REAL.balance.orders!.choices.map((c) => c.name));
    expect(new Set(offers.map((o) => o.client)).size).toBe(offers.length);
  });

  it('les quantités et les primes grossissent avec les recherches', () => {
    const early = offer(trading())[1]!;
    const late = offer(trading(REAL.research.length))[1]!;
    const perUnit = (o: typeof early) => o.reward / (o.count * REAL.itemValues[o.item]!);
    expect(late.count / REAL.balance.orders!.quantities[late.item]!).toBeGreaterThan(early.count / REAL.balance.orders!.quantities[early.item]!);
    expect(perUnit(late)).toBeGreaterThan(perUnit(early));
  });

  it('la série monte à chaque commande honorée et retombe à l’abandon', () => {
    const w = trading();
    offer(w);
    applyCommand(w, { type: 'adminOrder', action: 'complete' }, REAL);
    expect(w.orders!.streak).toBe(1);
    expect(w.stats!.earned).toBeGreaterThan(0);
    offer(w);
    applyCommand(w, { type: 'acceptOrder', index: 2 }, REAL);
    applyCommand(w, { type: 'declineOrder' }, REAL);
    expect(w.orders!.streak).toBe(0);
  });
});

describe('ui — revenu par minute', () => {
  it('rapporte le gain à la minute, sans extrapoler les premières secondes', () => {
    expect(incomePerMinute({ tick: 0, earned: 0 }, { tick: 1200, earned: 300 })).toBe(300);
    expect(incomePerMinute({ tick: 0, earned: 0 }, { tick: 600, earned: 300 })).toBe(600);
    expect(incomePerMinute({ tick: 0, earned: 0 }, { tick: 20, earned: 10 })).toBe(60);
  });
});
