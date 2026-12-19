/** Port de pêche du mini port : même moteur que la mine, ses données, son état, sa visibilité. */
import { describe, expect, it } from 'vitest';
import type { Command, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createWorld, mineView } from '../../src/sim';
import { realFiles, realFilesBaseSites } from '../fixtures/realData';

/** Règles de base : les modificateurs (tests/sim/sites.test.ts) sont retirés. */
const REAL = buildGameData(realFilesBaseSites());
const P = REAL.peche!;
const M = REAL.gemmes!;
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 0, 10, 12, 0);

const newGame = (opts: { admin?: boolean; port?: boolean; mine?: boolean } = {}): WorldState => {
  const w = createWorld(REAL, { natural: true, island: true, admin: opts.admin ?? false, gold: 10_000_000 });
  w.reperes = { ...(w.reperes ?? {}), ...(opts.port !== false ? { [P.balance.repere]: 1 } : {}), ...(opts.mine ? { [M.balance.repere]: 1 } : {}) };
  return w;
};
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};
const drill = (w: WorldState, slot: number): number => Object.values(w.peche!.foreuses[slot]!.stock).reduce((a, b) => a + b, 0);

describe('peche.json et balance/peche.json', () => {
  it('port de l’île 1, au mini port, avec un second bouton dans la bulle', () => {
    const port = REAL.reperes!.find((r) => r.id === P.balance.repere)!;
    expect(port.ile).toBe('1');
    expect(port.action?.type).toBe('ouvrirConvoi');
    expect(port.action2?.type).toBe('ouvrirPort');
    for (const g of P.gemmes) expect(REAL.itemValues[g.id]).toBe(g.valeurBase);
  });
  it('plus court et moins payant que la mine', () => {
    const maxFish = Math.max(...P.gemmes.map((g) => g.valeurBase));
    expect(maxFish).toBeLessThan(Math.max(...M.gemmes.map((g) => g.valeurBase)));
    expect(Math.max(...P.balance.tiers.map((t) => t.cycleHeures))).toBeLessThan(Math.min(...M.balance.tiers.map((t) => t.cycleHeures)));
    expect(P.balance.serie.bonusMaxPct).toBeLessThan(M.balance.serie.bonusMaxPct);
    expect(Math.max(...P.balance.tiers.map((t) => t.quantite))).toBeLessThanOrEqual(Math.max(...M.balance.tiers.map((t) => t.quantite)));
  });
  it('une prise ne peut pas reprendre l’id d’une gemme', () => {
    const files = realFiles() as ReturnType<typeof realFiles> & { peche: { gemmes: Array<{ id: string }> } };
    files.peche.gemmes[0]!.id = M.gemmes[0]!.id;
    expect(() => buildGameData(files)).toThrow(/peche\.json.*déjà un objet/);
  });
});

describe('port de pêche', () => {
  it('fermé avant la visite du mini port, même si la grotte est ouverte', () => {
    const w = newGame({ port: false, mine: true });
    expect(mineView(w, REAL, T0, 0, 'port').ouverte).toBe(false);
    expect(run(w, { type: 'buyDrill', slot: 0, now: T0, site: 'port' })).toBe('locked');
    expect(mineView(w, REAL, T0, 0, 'mine').ouverte).toBe(true);
  });
  it('production, capacité et récolte, séparées de la mine', () => {
    const w = newGame({ mine: true });
    expect(run(w, { type: 'buyDrill', slot: 0, now: T0, site: 'port' })).toBe('ok');
    expect(w.gold).toBe(10_000_000 - P.balance.achat[0]!);
    run(w, { type: 'gemClock', now: T0 + P.balance.tiers[0]!.cycleHeures * HOUR, site: 'port' });
    expect(drill(w, 0)).toBe(P.balance.tiers[0]!.quantite);
    run(w, { type: 'gemClock', now: T0 + 1000 * HOUR, site: 'port' });
    expect(drill(w, 0)).toBe(P.balance.tiers[0]!.capacite);
    expect(w.gemmes).toBeUndefined();
    expect(run(w, { type: 'harvestGems', now: T0 + 1000 * HOUR, site: 'port' })).toBe('ok');
    const caught = Object.keys(w.peche!.stock);
    expect(caught.every((id) => P.gemmes.some((g) => g.id === id))).toBe(true);
    // Une prise ne se vend pas comme gemme.
    expect(run(w, { type: 'sellGems', gemme: caught[0]!, qte: 1 })).toBe('invalidAmount');
    expect(run(w, { type: 'sellGems', gemme: caught[0]!, qte: 1, site: 'port' })).toBe('ok');
  });
  it('fenêtre du matin et série plafonnée', () => {
    const w = newGame({ admin: true });
    const morning = Date.UTC(2026, 0, 10, P.balance.recolte.heure, P.balance.recolte.minute) + 60_000;
    run(w, { type: 'gemClock', now: morning, fuseau: 0, site: 'port' });
    expect(mineView(w, REAL, morning, 0, 'port').dansFenetre).toBe(true);
    run(w, { type: 'adminGems', now: morning, fuseau: 0, site: 'port', action: { kind: 'serie', jours: 1000 } });
    expect(mineView(w, REAL, morning, 0, 'port').bonusPct).toBe(P.balance.serie.bonusMaxPct);
  });
  it('admin par site, sauvegarde', () => {
    const w = newGame({ admin: true });
    expect(run(w, { type: 'adminGems', now: T0, site: 'port', action: { kind: 'donner', gemme: 'perle', qte: 2 } })).toBe('ok');
    expect(w.peche!.stock.perle).toBe(2);
    expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'donner', gemme: 'perle', qte: 2 } })).toBe('locked');
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!;
    expect(back.world.peche).toEqual(w.peche);
  });
});
