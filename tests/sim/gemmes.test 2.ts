/** Mine de gemmes de la grotte : foreuses, heure réelle, capacité, série, vente au cours du marché. */
import { describe, expect, it } from 'vitest';
import type { Command, GameData, GameDataFiles, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createWorld, mineView, quotePrice, stepMarket } from '../../src/sim';
import { realFiles, realFilesBaseSites } from '../fixtures/realData';
import { clone } from '../fixtures/gameData';

/** Règles de base : les modificateurs (tests/sim/sites.test.ts) sont retirés. */
const REAL = buildGameData(realFilesBaseSites());
const G = REAL.gemmes!;
const bal = G.balance;
const HOUR = 3_600_000;
const MIN = 60_000;
/** Midi UTC : six heures avant la fenêtre de 18 h (fuseau 0). */
const T0 = Date.UTC(2026, 0, 10, 12, 0);
const windowAt = (day: number): number => Date.UTC(2026, 0, 10 + day, bal.recolte.heure, bal.recolte.minute) + MIN;
const cyc = (tier: number): number => Math.round(bal.tiers[tier - 1]!.cycleHeures * HOUR);

const newGame = (opts: { admin?: boolean; visited?: boolean; gold?: number } = {}): WorldState => {
  const w = createWorld(REAL, { natural: true, island: true, admin: opts.admin ?? false, gold: opts.gold ?? 10_000_000 });
  if (opts.visited !== false) w.reperes = { ...(w.reperes ?? {}), [bal.repere]: 1 };
  return w;
};
const run = (w: WorldState, cmd: Command, data: GameData = REAL): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const drillCount = (w: WorldState, slot: number): number => Object.values(w.gemmes!.foreuses[slot]!.stock).reduce((a, b) => a + b, 0);
const stockCount = (w: WorldState): number => Object.values(w.gemmes!.stock).reduce((a, b) => a + b, 0);

describe('gemmes.json et balance/gemmes.json', () => {
  it('sont valides : gemmes cotées, un prix par emplacement, tiers croissants', () => {
    expect(G.gemmes.length).toBeGreaterThan(0);
    expect(bal.achat.length).toBe(G.carte.emplacements.length);
    for (const g of G.gemmes) expect(REAL.itemValues[g.id]).toBe(g.valeurBase);
    for (let i = 1; i < bal.tiers.length; i += 1) expect(bal.tiers[i]!.quantite).toBeGreaterThanOrEqual(bal.tiers[i - 1]!.quantite);
    expect(REAL.reperes!.find((r) => r.id === bal.repere)?.action?.type).toBe('ouvrirMine');
  });

  const broken = (edit: (gem: Record<string, unknown>, balance: Record<string, unknown>) => void): (() => GameData) => {
    const files = realFiles() as GameDataFiles & { gemmes: Record<string, unknown>; gemmesBalance: Record<string, unknown> };
    edit(files.gemmes, files.gemmesBalance);
    return () => buildGameData(files);
  };
  it('refuse une gemme inconnue dans un tier, un id d’objet, un prix manquant, un repère inconnu', () => {
    expect(broken((_g, b) => ((b.tiers as Array<{ gemmes: Record<string, number> }>)[0]!.gemmes.inconnue = 3))).toThrow(/gemme connue/);
    expect(broken((g) => ((g.gemmes as Array<{ id: string }>)[0]!.id = 'bois'))).toThrow(/déjà un objet/);
    expect(broken((_g, b) => (b.achat as number[]).pop())).toThrow(/un prix par emplacement/);
    expect(broken((_g, b) => (b.repere = 'nulle-part'))).toThrow(/repere inconnu/);
    expect(broken((_g, b) => ((b.recolte as { heure: number }).heure = 25))).toThrow(/heure/);
  });
  it('les deux fichiers sont facultatifs ensemble', () => {
    const files = clone(realFiles());
    delete files.gemmes;
    delete files.gemmesBalance;
    expect(buildGameData(files).gemmes).toBeUndefined();
  });
});

describe('accès réservé à la grotte', () => {
  it('avant la visite : écran fermé, commandes refusées, horloge sans effet', () => {
    const w = newGame({ visited: false });
    expect(mineView(w, REAL, T0).ouverte).toBe(false);
    expect(mineView(w, REAL, T0).slots).toEqual([]);
    expect(run(w, { type: 'buyDrill', slot: 0, now: T0 })).toBe('locked');
    expect(run(w, { type: 'harvestGems', now: T0 })).toBe('locked');
    expect(run(w, { type: 'sellGems', gemme: 'quartz', qte: 1 })).toBe('locked');
    run(w, { type: 'gemClock', now: T0 });
    expect(w.gemmes).toBeUndefined();
  });
  it('après la visite : l’écran s’ouvre et l’horloge crée la mine', () => {
    const w = newGame();
    run(w, { type: 'gemClock', now: T0 });
    expect(w.gemmes?.foreuses).toHaveLength(G.carte.emplacements.length);
    const v = mineView(w, REAL, T0);
    expect(v.ouverte).toBe(true);
    expect(v.slots[0]!.prix).toBe(bal.achat[0]);
  });
});

describe('foreuses : coût et tiers', () => {
  it('l’achat coûte le prix de la n-ième foreuse ; occupé et or insuffisant refusés', () => {
    const w = newGame({ gold: bal.achat[0]! + bal.achat[1]! });
    expect(run(w, { type: 'buyDrill', slot: 3, now: T0 })).toBe('ok');
    expect(w.gold).toBe(bal.achat[1]);
    expect(run(w, { type: 'buyDrill', slot: 3, now: T0 })).toBe('occupied');
    expect(run(w, { type: 'buyDrill', slot: 99, now: T0 })).toBe('invalidAmount');
    expect(run(w, { type: 'buyDrill', slot: 0, now: T0 })).toBe('ok');
    expect(w.gold).toBe(0);
    expect(run(w, { type: 'buyDrill', slot: 1, now: T0 })).toBe('notEnoughGold');
  });
  it('l’amélioration coûte le prix du tier suivant, jusqu’au dernier', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    for (let t = 2; t <= bal.tiers.length; t += 1) {
      const before = w.gold;
      expect(run(w, { type: 'upgradeDrill', slot: 0, now: T0 })).toBe('ok');
      expect(before - w.gold).toBe(bal.tiers[t - 1]!.cout);
      expect(w.gemmes!.foreuses[0]!.tier).toBe(t);
    }
    expect(run(w, { type: 'upgradeDrill', slot: 0, now: T0 })).toBe('noUpgrade');
    expect(run(w, { type: 'upgradeDrill', slot: 1, now: T0 })).toBe('empty');
  });
  it('un tier plus haut donne plus de gemmes par cycle et de plus rares', () => {
    const value = (tier: number): number => {
      const w = newGame({ admin: true });
      run(w, { type: 'adminGems', now: T0, action: { kind: 'tier', slot: 0, tier } });
      run(w, { type: 'gemClock', now: T0 + cyc(tier) });
      return Object.entries(w.gemmes!.foreuses[0]!.stock).reduce((s, [id, n]) => s + n * REAL.itemValues[id]!, 0);
    };
    expect(value(1)).toBeLessThan(value(bal.tiers.length));
    const top = bal.tiers[bal.tiers.length - 1]!;
    expect(Object.keys(top.gemmes)).not.toContain(G.gemmes[0]!.id);
  });
});

describe('production à l’heure réelle', () => {
  it('rien avant la fin du cycle, `quantite` gemmes à la fin', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    run(w, { type: 'gemClock', now: T0 + cyc(1) - 1 });
    expect(drillCount(w, 0)).toBe(0);
    run(w, { type: 'gemClock', now: T0 + cyc(1) });
    expect(drillCount(w, 0)).toBe(bal.tiers[0]!.quantite);
  });
  it('hors ligne : une seule horloge rattrape tous les cycles, jusqu’à la capacité', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    run(w, { type: 'gemClock', now: T0 + 2 * cyc(1) });
    expect(drillCount(w, 0)).toBe(2 * bal.tiers[0]!.quantite);
    run(w, { type: 'gemClock', now: T0 + 1000 * cyc(1) });
    expect(drillCount(w, 0)).toBe(bal.tiers[0]!.capacite);
  });
  it('pleine, elle s’arrête : le cycle repart de la récolte', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    const late = T0 + 1000 * cyc(1);
    run(w, { type: 'gemClock', now: late });
    expect(run(w, { type: 'harvestGems', now: late + 5 })).toBe('ok');
    expect(stockCount(w)).toBe(bal.tiers[0]!.capacite);
    run(w, { type: 'gemClock', now: late + 5 + cyc(1) - 1 });
    expect(drillCount(w, 0)).toBe(0);
    run(w, { type: 'gemClock', now: late + 5 + cyc(1) });
    expect(drillCount(w, 0)).toBe(bal.tiers[0]!.quantite);
  });
  it('est déterministe (même graine, mêmes heures → mêmes gemmes)', () => {
    const play = (): Record<string, number> => {
      const w = newGame();
      run(w, { type: 'buyDrill', slot: 0, now: T0 });
      run(w, { type: 'gemClock', now: T0 + 5 * cyc(1) });
      return w.gemmes!.foreuses[0]!.stock;
    };
    expect(play()).toEqual(play());
  });
  it('rien à récolter : refus', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    expect(run(w, { type: 'harvestGems', now: T0 + 1 })).toBe('empty');
  });
});

describe('récolte quotidienne et série', () => {
  /** Foreuse pleine, prête à être récoltée à `at`. */
  const ready = (w: WorldState, at: number): void => {
    run(w, { type: 'gemClock', now: at - 1000 * cyc(1) });
    if (w.gemmes!.foreuses[0] === null) run(w, { type: 'buyDrill', slot: 0, now: at - 1000 * cyc(1) });
    w.gemmes!.foreuses[0]!.debut = at - 1000 * cyc(1);
    run(w, { type: 'gemClock', now: at });
  };
  const value = (w: WorldState): number => Object.entries(w.gemmes!.foreuses[0]!.stock).reduce((s, [id, n]) => s + n * REAL.itemValues[id]!, 0);

  it('dans la fenêtre : série +1 et prime ; hors fenêtre : pas de prime, jamais bloquée', () => {
    const w = newGame();
    ready(w, windowAt(0));
    let v = value(w);
    let gold = w.gold;
    expect(mineView(w, REAL, windowAt(0)).dansFenetre).toBe(true);
    expect(run(w, { type: 'harvestGems', now: windowAt(0), fuseau: 0 })).toBe('ok');
    expect(w.gemmes!.serie).toBe(1);
    expect(w.gold - gold).toBe(Math.floor((v * bal.serie.bonusPctParJour) / 100));

    ready(w, windowAt(1));
    v = value(w);
    gold = w.gold;
    run(w, { type: 'harvestGems', now: windowAt(1), fuseau: 0 });
    expect(w.gemmes!.serie).toBe(2);
    expect(w.gold - gold).toBe(Math.floor((v * Math.min(bal.serie.bonusMaxPct, 2 * bal.serie.bonusPctParJour)) / 100));

    // Le lendemain, hors fenêtre (midi) : récolte sans prime, série intacte.
    ready(w, windowAt(2) - 6 * HOUR);
    gold = w.gold;
    expect(mineView(w, REAL, windowAt(2) - 6 * HOUR).dansFenetre).toBe(false);
    expect(run(w, { type: 'harvestGems', now: windowAt(2) - 6 * HOUR, fuseau: 0 })).toBe('ok');
    expect(w.gold).toBe(gold);
    expect(w.gemmes!.serie).toBe(2);
  });
  it('un jour manqué remet la série à zéro', () => {
    const w = newGame();
    ready(w, windowAt(0));
    run(w, { type: 'harvestGems', now: windowAt(0), fuseau: 0 });
    // Fenêtre du jour 1 passée sans récolte.
    run(w, { type: 'gemClock', now: windowAt(1) + bal.recolte.fenetreMinutes * MIN, fuseau: 0 });
    expect(w.gemmes!.serie).toBe(0);
    ready(w, windowAt(2));
    run(w, { type: 'harvestGems', now: windowAt(2), fuseau: 0 });
    expect(w.gemmes!.serie).toBe(1);
  });
  it('le fuseau horaire décale la fenêtre (heure locale)', () => {
    const w = newGame();
    run(w, { type: 'gemClock', now: T0, fuseau: 0 });
    // 12 h UTC = 18 h à UTC+6.
    expect(mineView(w, REAL, T0 + MIN, 6 * 60).dansFenetre).toBe(true);
    expect(mineView(w, REAL, T0 + MIN, 0).dansFenetre).toBe(false);
  });
});

describe('vente au cours du marché', () => {
  it('rapporte le prix coté, qui suit la tendance et baisse avec la saturation', () => {
    const w = newGame({ admin: true });
    run(w, { type: 'adminGems', now: T0, action: { kind: 'donner', gemme: 'diamant', qte: 3 } });
    const q = w.market.quotes.diamant!;
    expect(q.price).toBe(quotePrice(REAL.itemValues.diamant!, 1000, 0, REAL.balance.market));
    q.trend = 2000;
    q.price = quotePrice(REAL.itemValues.diamant!, q.trend, q.saturation, REAL.balance.market);
    const gold = w.gold;
    expect(run(w, { type: 'sellGems', gemme: 'diamant', qte: 1 })).toBe('ok');
    const earned = w.gold - gold;
    expect(earned).toBe(quotePrice(REAL.itemValues.diamant!, 2000, 0, REAL.balance.market));
    expect(earned).toBeGreaterThan(REAL.itemValues.diamant!);
    expect(w.market.quotes.diamant!.saturation).toBeGreaterThan(0);
    expect(w.market.quotes.diamant!.price).toBeLessThan(earned);
    expect(w.gemmes!.stock.diamant).toBe(2);
    expect(run(w, { type: 'sellGems', gemme: 'diamant', qte: 5 })).toBe('notEnoughItems');
    expect(run(w, { type: 'sellGems', gemme: 'diamant', qte: 0 })).toBe('invalidAmount');
  });
  it('les cours des gemmes bougent avec le marché', () => {
    const w = newGame();
    run(w, { type: 'gemClock', now: T0 });
    const before = w.market.quotes.quartz!.history.length;
    w.tick = 0;
    stepMarket(w, REAL);
    expect(w.market.quotes.quartz!.history.length).toBe(before + 1);
  });
});

describe('sauvegarde', () => {
  it('garde la mine, et une ancienne partie sans mine se charge', () => {
    const w = newGame();
    run(w, { type: 'buyDrill', slot: 2, now: T0 });
    run(w, { type: 'gemClock', now: T0 + 3 * cyc(1) });
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!;
    expect(back.world.gemmes).toEqual(w.gemmes);
    const old = newGame();
    delete old.gemmes;
    const loaded = decodeSave(encodeSave(old, { x: 0, y: 0, zoom: 1 }))!;
    expect(loaded.world.gemmes).toBeUndefined();
    run(loaded.world, { type: 'gemClock', now: T0 });
    expect(loaded.world.gemmes?.foreuses).toHaveLength(G.carte.emplacements.length);
  });
  it('une mine illisible repart de zéro sans perdre la partie', () => {
    const w = newGame();
    run(w, { type: 'gemClock', now: T0 });
    (w.gemmes as unknown as { rng: string }).rng = 'x';
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(back).not.toBeNull();
    expect(back!.world.gemmes).toBeUndefined();
  });
});

describe('commandes admin de la mine', () => {
  it('refusées hors du mode admin', () => {
    const w = newGame();
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'cycle' } })).toBe('adminDisabled');
  });
  it('donner, cycle, remplir, avancer, série, heure de récolte, tier', () => {
    const w = newGame({ admin: true });
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'donner', gemme: 'rubis', qte: 4 } })).toBe('ok');
    expect(w.gemmes!.stock.rubis).toBe(4);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'donner', gemme: 'inconnue', qte: 4 } })).toBe('invalidAmount');
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'cycle' } })).toBe('empty');
    run(w, { type: 'buyDrill', slot: 0, now: T0 });
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'cycle' } })).toBe('ok');
    expect(drillCount(w, 0)).toBe(bal.tiers[0]!.quantite);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'avancer', heures: bal.tiers[0]!.cycleHeures } })).toBe('ok');
    expect(drillCount(w, 0)).toBe(2 * bal.tiers[0]!.quantite);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'remplir' } })).toBe('ok');
    expect(drillCount(w, 0)).toBe(bal.tiers[0]!.capacite);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'serie', jours: 7 } })).toBe('ok');
    expect(w.gemmes!.serie).toBe(7);
    expect(run(w, { type: 'adminGems', now: T0, fuseau: 0, action: { kind: 'heureMaintenant' } })).toBe('ok');
    const v = mineView(w, REAL, T0 + MIN, 0);
    expect(v.dansFenetre).toBe(true);
    expect(v.heure).toBe('12:00');
    run(w, { type: 'harvestGems', now: T0 + MIN, fuseau: 0 });
    expect(w.gemmes!.serie).toBe(8);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'serie', jours: 0 } })).toBe('ok');
    expect(w.gemmes!.serie).toBe(0);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'tier', slot: 4, tier: bal.tiers.length } })).toBe('ok');
    expect(w.gemmes!.foreuses[4]!.tier).toBe(bal.tiers.length);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'tier', slot: 4, tier: 99 } })).toBe('invalidAmount');
  });
});
