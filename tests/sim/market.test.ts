/**
 * F2.1 — argent et vente : valeur des objets, cours boursier fictif,
 * saturation, comptoir de vente, déterminisme.
 */
import { describe, expect, it } from 'vitest';
import type { GameData, GameDataFiles, WorldState } from '../../src/core/types';
import {
  applyCommand,
  buildGameData,
  computeItemValues,
  createMarket,
  createWorld,
  discoverItem,
  isMachineLocked,
  quotePrice,
  quoteTicks,
  sellItem,
  step,
  stepMarket,
} from '../../src/sim/index';
import { clone, fixtureData, fixtureFiles, handWorld, lineCells, MACHINE, MARKET } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const SELLER = 'guichet';

/** Fixture + un comptoir de vente. */
function sellerData(): GameData {
  const d = fixtureData();
  d.machines.push({ id: SELLER, name: 'Guichet', era: 'test', kind: 'seller' });
  d.balance.machines[SELLER] = { bufferCapacity: 0 };
  return d;
}

const run = (w: WorldState, d: GameData, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, d);
};

/** Avance le marché seul de `n` cotations. */
function quote(w: WorldState, d: GameData, n: number): void {
  const period = quoteTicks(d.balance.market);
  for (let i = 0; i < n; i += 1) {
    w.tick = (Math.floor(w.tick / period) + 1) * period;
    stepMarket(w, d);
  }
}

describe('market — valeur de base (F2.1)', () => {
  it('vraies données : brut = data, fabriqué = intrants × bonus, réparti sur les extrants', () => {
    const d = buildGameData(realFiles());
    const raw = realFiles().marketBalance as { rawValues: Record<string, number>; transformBonusPct: number };
    const pct = raw.transformBonusPct;
    expect(d.itemValues.bois).toBe(raw.rawValues.bois);
    // planches : 1 bois → 2 planches ; charbon : 1 bois → 1 ; briques : 2 argiles → 1 ; cagette : 4 planches → 1.
    const round = (x: number): number => Math.max(1, Math.floor(x + 0.5));
    const bois = raw.rawValues.bois as number;
    const argile = raw.rawValues.argile as number;
    const planche = round((bois * pct) / 100 / 2);
    expect(d.itemValues.planche).toBe(planche);
    expect(d.itemValues['charbon-de-bois']).toBe(round((bois * pct) / 100));
    expect(d.itemValues.brique).toBe(round((2 * argile * pct) / 100));
    expect(d.itemValues.cagette).toBe(round((4 * planche * pct) / 100));
    for (const it of d.items) expect(d.itemValues[it.id]).toBeGreaterThanOrEqual(1);
  });

  it('signale un objet sans valeur et un cycle de recettes', () => {
    const items = [
      { id: 'a', name: 'A', era: 'e' },
      { id: 'b', name: 'B', era: 'e' },
      { id: 'c', name: 'C', era: 'e' },
    ];
    const recipes = [
      { id: 'ab', machine: 'm', inputs: [{ item: 'a', count: 1 }], outputs: [{ item: 'b', count: 1 }], durationS: 1 },
      { id: 'ba', machine: 'm', inputs: [{ item: 'b', count: 1 }], outputs: [{ item: 'a', count: 1 }], durationS: 1 },
    ];
    const problems: string[] = [];
    computeItemValues(items, recipes, { ...MARKET, rawValues: {} }, problems);
    expect(problems.some((p) => /cycle/.test(p))).toBe(true);
    expect(problems.some((p) => /« c » sans valeur/.test(p))).toBe(true);
  });

  it.each<[string, (f: Record<string, any>) => void, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['fichier absent', (f) => delete f.marketBalance, /market\.json/],
    ['objet inconnu', (f) => (f.marketBalance.rawValues.or = 3), /« or »/],
    ['valeur nulle', (f) => (f.marketBalance.rawValues.fer = 0), /entier ≥ 1/],
    ['bonus < 100 %', (f) => (f.marketBalance.transformBonusPct = 90), /transformBonusPct/],
    ['min > 1000 ‰', (f) => (f.marketBalance.minPermille = 1200), /minPermille/],
    ['historique trop court', (f) => (f.marketBalance.historyLength = 1), /historyLength/],
    ['comptoir avec réglages', (f) => {
      f.machines.push({ id: SELLER, name: 'G', era: 'test', kind: 'seller' });
      f.machineBalance[SELLER] = { bufferCapacity: 3 };
    }, /comptoir/],
  ])('refuse : %s', (_name, mutate, msg) => {
    const f = fixtureFiles() as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    mutate(f);
    expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(msg);
  });
});

describe('market — vente et saturation (F2.1)', () => {
  it('vendre crédite le prix du moment, en or entier, et fait baisser le prix', () => {
    const d = sellerData();
    const w = handWorld();
    expect(sellItem(w, d, 'fer')).toBe(true);
    expect(w.gold).toBe(100); // valeur 100, cours au pair
    const q = w.market.quotes.fer!;
    expect(q.saturation).toBe(MARKET.saturationPerSalePermille);
    expect(q.price).toBe(90);
    const prices: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      prices.push(q.price);
      sellItem(w, d, 'fer');
    }
    for (let i = 1; i < prices.length; i += 1) expect(prices[i]).toBeLessThanOrEqual(prices[i - 1]!);
    expect(q.saturation).toBe(MARKET.maxSaturationPermille);
    expect(Number.isInteger(w.gold)).toBe(true);
    expect(w.gold).toBe(100 + prices.reduce((a, b) => a + b, 0));
  });

  it('la saturation se résorbe aux cotations : le prix remonte', () => {
    const d = sellerData();
    d.balance.market.volatilityPermille = 0; // cours de fond fixe : seul l'effet de saturation reste
    const w = handWorld();
    for (let i = 0; i < 10; i += 1) sellItem(w, d, 'fer');
    const low = w.market.quotes.fer!.price;
    quote(w, d, 1);
    expect(w.market.quotes.fer!.price).toBeGreaterThan(low);
    quote(w, d, 20);
    expect(w.market.quotes.fer!.saturation).toBe(0);
    expect(w.market.quotes.fer!.price).toBe(100);
  });

  it('refuse un objet sans valeur (données plus récentes que la sauvegarde)', () => {
    const w = handWorld();
    expect(sellItem(w, sellerData(), 'inconnu')).toBe(false);
    expect(w.gold).toBe(0);
    expect(w.market.quotes).toEqual({});
  });

  it('prix borné par min/max ‰ et jamais sous 1 or', () => {
    expect(quotePrice(100, 10_000, 0, MARKET)).toBe(300);
    expect(quotePrice(100, 1, 0, MARKET)).toBe(30);
    expect(quotePrice(1, 1000, 999, MARKET)).toBe(1);
  });
});

describe('market — cours boursier (F2.1)', () => {
  it('ne cote qu’aux multiples de la période, avec un historique borné', () => {
    const d = sellerData();
    const w = handWorld();
    discoverItem(w, d, 'fer');
    const period = quoteTicks(d.balance.market);
    expect(period).toBe(20);
    w.tick = 1;
    stepMarket(w, d);
    expect(w.market.quotes.fer!.history).toHaveLength(1);
    quote(w, d, 50);
    expect(w.market.quotes.fer!.history).toHaveLength(MARKET.historyLength);
    expect(w.market.quotes.fer!.history.at(-1)).toBe(w.market.quotes.fer!.price);
  });

  it('marche aléatoire bornée, rappelée vers le pair', () => {
    const d = sellerData();
    const w = handWorld();
    w.market = createMarket(42);
    discoverItem(w, d, 'fer');
    let sum = 0;
    const n = 2000;
    const seen = new Set<number>();
    for (let i = 0; i < n; i += 1) {
      quote(w, d, 1);
      const t = w.market.quotes.fer!.trend;
      expect(t).toBeGreaterThanOrEqual(MARKET.minPermille);
      expect(t).toBeLessThanOrEqual(MARKET.maxPermille);
      seen.add(t);
      sum += t;
    }
    expect(seen.size).toBeGreaterThan(10); // le cours bouge
    expect(Math.abs(sum / n - 1000)).toBeLessThan(50); // moyenne proche du pair
    // Écarté loin du pair, il y revient.
    w.market.quotes.fer!.trend = MARKET.maxPermille;
    quote(w, d, 30);
    expect(w.market.quotes.fer!.trend).toBeLessThan(1300);
  });

  it('déterministe : même graine → mêmes cours ; graine différente → cours différents', () => {
    const d = sellerData();
    const trace = (seed: number): number[] => {
      const w = handWorld();
      w.market = createMarket(seed);
      discoverItem(w, d, 'fer');
      discoverItem(w, d, 'verre');
      quote(w, d, 40);
      return [...w.market.quotes.fer!.history, ...w.market.quotes.verre!.history, w.market.rng];
    };
    expect(trace(7)).toEqual(trace(7));
    expect(trace(7)).not.toEqual(trace(8));
  });

  it('l’état du générateur est sauvegardé : une partie rechargée cote comme l’originale', () => {
    const d = sellerData();
    const w = handWorld();
    discoverItem(w, d, 'fer');
    quote(w, d, 7);
    const copy = clone(w);
    quote(w, d, 13);
    quote(copy, d, 13);
    expect(copy).toEqual(w);
  });
});

describe('market — comptoir de vente (F2.1)', () => {
  it('extracteur → tapis → comptoir : les objets sont vendus et découverts', () => {
    const d = sellerData();
    const w = handWorld({ width: 8, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 }, d).ok).toBe(true);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(1, 1, 1, 3) }, d).ok).toBe(true);
    // Orientation sans effet : le comptoir accepte par n'importe quel côté.
    expect(applyCommand(w, { type: 'placeMachine', machine: SELLER, x: 4, y: 1, dir: 0 }, d).ok).toBe(true);
    run(w, d, 600);
    expect(w.market.quotes.fer).toBeDefined();
    expect(w.gold).toBeGreaterThan(0);
    // ≈ 30 s à 60 fer/min, moins le temps de trajet : ~25 ventes.
    expect(w.gold).toBeGreaterThan(15 * 30);
    expect(Number.isInteger(w.gold)).toBe(true);
    expect(clone(w)).toEqual(w);
  });

  it('vraies données : le comptoir est verrouillé par la recherche « commerce », ajoutée à la suite', () => {
    const d = buildGameData(realFiles());
    const ids = d.research.map((r) => r.id);
    expect(ids.slice(0, 4)).toEqual(['scierie', 'four', 'terre-cuite', 'usine']);
    const w = createWorld(d, { size: { width: 16, height: 16 } });
    const commerce = ids.indexOf('commerce');
    w.research.done = ids.slice(0, commerce);
    expect(isMachineLocked(w, d, 'comptoir')).toBe(true);
    w.research.done = ids.slice(0, commerce + 1);
    expect(isMachineLocked(w, d, 'comptoir')).toBe(false);
  });
});
