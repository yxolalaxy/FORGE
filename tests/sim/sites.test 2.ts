/**
 * Modificateurs des sites (mine et port, même moteur) : rythme journalier,
 * événement du jour, consommables, prises légendaires, carnet d'espèces,
 * client dédié. Chaque règle est vérifiée sur les deux sites.
 */
import { describe, expect, it } from 'vitest';
import type { Command, GameData, GameDataFiles, GemmesDef, SiteId, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createWorld, mineView } from '../../src/sim';
import { dayEvent, productionPct, rhythmAt, siteDef, siteState } from '../../src/sim/gemmes';
import { legendShowcase } from '../../src/ui/maison';
import { orderText, siteLines } from '../../src/ui/mine';
import { realFiles } from '../fixtures/realData';

const HOUR = 3_600_000;
const MIN = 60_000;
const T0 = Date.UTC(2026, 0, 10, 12, 0);
const SITES: SiteId[] = ['mine', 'port'];
type Balance = Record<string, unknown>;

/** Vraies données, l'équilibrage du site retouché par `edit`. */
function dataWith(site: SiteId, edit: (b: Balance) => void): GameData {
  const files = realFiles() as GameDataFiles & Record<'gemmesBalance' | 'pecheBalance', Balance>;
  edit(site === 'port' ? files.pecheBalance : files.gemmesBalance);
  return buildGameData(files);
}
const REAL = buildGameData(realFiles());
const def = (data: GameData, site: SiteId): GemmesDef => siteDef(data, site)!;

function game(data: GameData, site: SiteId, admin = false): WorldState {
  const w = createWorld(data, { natural: true, island: true, admin, gold: 10_000_000 });
  w.reperes = { ...(w.reperes ?? {}), [def(data, site).balance.repere]: 1 };
  return w;
}
const run = (w: WorldState, data: GameData, cmd: Command): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const cyc = (data: GameData, site: SiteId, tier = 1): number => Math.round(def(data, site).balance.tiers[tier - 1]!.cycleHeures * HOUR);
const held = (w: WorldState, site: SiteId, slot = 0): Record<string, number> => siteState(w, site)!.foreuses[slot]!.stock;
const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

describe.each(SITES)('site %s', (site) => {
  describe('rythme (marée / filon)', () => {
    it('phases à l’heure locale, lisibles avec le temps avant la suivante', () => {
      const d = def(REAL, site);
      const r = d.balance.rythme!;
      const st = { foreuses: [], stock: {}, rng: 0, serie: 0, fuseau: 0 };
      const at = Date.UTC(2026, 0, 10, 0, 0) - (Date.UTC(2026, 0, 10, 0, 0) % (r.periodeMinutes * MIN)) + r.phases[1]!.debut * MIN;
      const now = rhythmAt(d, st, at + MIN)!;
      expect(now.phase).toBe(1);
      expect(now.dansMs).toBe((r.phases[2]!.debut - r.phases[1]!.debut) * MIN - MIN);
      // Le fuseau décale la phase.
      expect(rhythmAt(d, { ...st, fuseau: -(r.phases[1]!.debut) }, at + MIN)!.phase).toBe(0);
    });
    it('multiplie la production d’un cycle (×2 : deux fois la quantité)', () => {
      const data = dataWith(site, (b) => {
        b.rythme = { nom: 'Test', periodeMinutes: 60, decalageMinutes: 0, phases: [{ debut: 0, nom: 'Double', multPct: 200 }] };
        delete b.evenements;
      });
      const w = game(data, site);
      run(w, data, { type: 'buyDrill', slot: 0, now: T0, site });
      run(w, data, { type: 'gemClock', now: T0 + cyc(data, site), site });
      expect(sum(held(w, site))).toBe(2 * def(data, site).balance.tiers[0]!.quantite);
    });
  });

  describe('événement du jour', () => {
    it('tiré par la date : même jour, même événement ; jours différents, événements variés', () => {
      const d = def(REAL, site);
      const st = { foreuses: [], stock: {}, rng: 0, serie: 0, fuseau: 0 };
      const days = Array.from({ length: 40 }, (_, k) => dayEvent(d, st, 7, site, 20_000 + k)?.id ?? null);
      expect(days).toEqual(Array.from({ length: 40 }, (_, k) => dayEvent(d, st, 7, site, 20_000 + k)?.id ?? null));
      expect(new Set(days).size).toBeGreaterThan(2);
      expect(days).toContain(null);
    });
    it('une tempête / un éboulement à 0 % arrête la récolte du jour', () => {
      const data = dataWith(site, (b) => {
        delete b.rythme;
        b.evenements = { chancePct: 100, liste: [{ id: 'malus', titre: 'Malus', multPct: 0 }] };
      });
      const w = game(data, site);
      run(w, data, { type: 'buyDrill', slot: 0, now: T0, site });
      run(w, data, { type: 'gemClock', now: T0 + 3 * cyc(data, site), site });
      expect(sum(held(w, site))).toBe(0);
      expect(productionPct(def(data, site), siteState(w, site)!, w.seed, site, T0)).toBe(0);
      expect(mineView(w, data, T0, 0, site).evenement?.titre).toBe('Malus');
    });
    it('admin : impose l’événement suivant pour aujourd’hui', () => {
      const w = game(REAL, site, true);
      run(w, REAL, { type: 'gemClock', now: T0, site });
      const before = mineView(w, REAL, T0, 0, site).evenement?.titre ?? null;
      expect(run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'evenement' } })).toBe('ok');
      const after = mineView(w, REAL, T0, 0, site).evenement?.titre ?? null;
      expect(after).not.toBeNull();
      expect(after).not.toBe(before);
    });
  });

  describe('consommables (appâts / explosifs, lampes)', () => {
    it('payés en or, un à la fois, consommés à la récolte', () => {
      const w = game(REAL, site);
      const c = def(REAL, site).balance.consommables![0]!;
      run(w, REAL, { type: 'buyDrill', slot: 0, now: T0, site });
      expect(run(w, REAL, { type: 'loadConsumable', slot: 1, consommable: c.id, now: T0, site })).toBe('empty');
      expect(run(w, REAL, { type: 'loadConsumable', slot: 0, consommable: 'inconnu', now: T0, site })).toBe('invalidAmount');
      const gold = w.gold;
      expect(run(w, REAL, { type: 'loadConsumable', slot: 0, consommable: c.id, now: T0, site })).toBe('ok');
      expect(gold - w.gold).toBe(c.prix);
      expect(run(w, REAL, { type: 'loadConsumable', slot: 0, consommable: c.id, now: T0, site })).toBe('occupied');
      run(w, REAL, { type: 'gemClock', now: T0 + 3 * cyc(REAL, site), site });
      expect(mineView(w, REAL, T0 + 3 * cyc(REAL, site), 0, site).slots[0]!.consommable).toBe(c.nom);
      run(w, REAL, { type: 'harvestGems', now: T0 + 3 * cyc(REAL, site), site });
      expect(siteState(w, site)!.foreuses[0]!.consommable).toBeUndefined();
    });
    it('rendent plus rare : les prises favorisées dominent', () => {
      const tier1 = def(REAL, site).balance.tiers[0]!;
      const rare = Object.keys(tier1.gemmes).sort((a, b) => tier1.gemmes[a]! - tier1.gemmes[b]!)[0]!;
      const data = dataWith(site, (b) => {
        delete b.rythme;
        delete b.evenements;
        b.consommables = [{ id: 'test', nom: 'Test', icone: '🧪', prix: 1, poids: { [rare]: 1_000_000 } }];
      });
      const share = (load: boolean): number => {
        const w = game(data, site);
        run(w, data, { type: 'buyDrill', slot: 0, now: T0, site });
        if (load) run(w, data, { type: 'loadConsumable', slot: 0, consommable: 'test', now: T0, site });
        run(w, data, { type: 'gemClock', now: T0 + 1000 * cyc(data, site), site });
        return (held(w, site)[rare] ?? 0) / sum(held(w, site));
      };
      expect(share(true)).toBeGreaterThan(0.8);
      expect(share(false)).toBeLessThan(0.5);
    });
  });

  describe('prises légendaires', () => {
    it('chance par cycle ; chacune une seule fois ; montrées dans la maison', () => {
      const data = dataWith(site, (b) => {
        b.legendaire = { chancePermille: 1000 };
      });
      const w = game(data, site);
      run(w, data, { type: 'buyDrill', slot: 0, now: T0, site });
      run(w, data, { type: 'gemClock', now: T0 + cyc(data, site), site });
      expect(siteState(w, site)!.legendes).toHaveLength(1);
      run(w, data, { type: 'gemClock', now: T0 + 1000 * cyc(data, site), site });
      const all = def(data, site).legendaires!.map((l) => l.id);
      expect([...siteState(w, site)!.legendes!].sort()).toEqual([...all].sort());
      const shown = legendShowcase(w, data).filter((l) => l.found).map((l) => l.def.id);
      expect(shown.sort()).toEqual([...all].sort());
    });
    it('admin : donner une légende, puis plus rien quand toutes sont trouvées', () => {
      const w = game(REAL, site, true);
      for (const _ of def(REAL, site).legendaires!) expect(run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'legende' } })).toBe('ok');
      expect(run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'legende' } })).toBe('empty');
    });
  });

  describe('carnet d’espèces', () => {
    it('primes par palier puis à la complétion, une seule fois', () => {
      const d = def(REAL, site);
      const c = d.balance.carnet!;
      const w = game(REAL, site);
      run(w, REAL, { type: 'buyDrill', slot: 0, now: T0, site });
      const harvest = (ids: string[], at: number): number => {
        const st = siteState(w, site)!;
        st.foreuses[0]!.stock = Object.fromEntries(ids.map((id) => [id, 1]));
        st.foreuses[0]!.debut = at;
        const gold = w.gold;
        // Hors fenêtre : pas de prime de série, seulement le carnet.
        const noon = at;
        expect(run(w, REAL, { type: 'harvestGems', now: noon, fuseau: 0, site })).toBe('ok');
        return w.gold - gold;
      };
      const ids = d.gemmes.map((g) => g.id);
      const out = d.balance.recolte.heure < 12 ? T0 + 2 * HOUR : T0;
      const first = c.paliers[0]!;
      expect(harvest(ids.slice(0, first.especes), out)).toBe(first.or);
      expect(harvest(ids.slice(0, first.especes), out + 1)).toBe(0);
      const rest = c.paliers.slice(1).reduce((n, p) => n + p.or, 0) + c.completion;
      expect(harvest(ids, out + 2)).toBe(rest);
      expect(harvest(ids, out + 3)).toBe(0);
      expect(mineView(w, REAL, out + 3, 0, site).carnet).toEqual({ trouvees: ids.length, total: ids.length, prochain: null });
    });
  });

  describe('client dédié (restaurant / joaillier)', () => {
    it('commande au-dessus du cours, livrée depuis le stock', () => {
      const w = game(REAL, site, true);
      run(w, REAL, { type: 'gemClock', now: T0, site });
      const order = siteState(w, site)!.commande!;
      expect(order).toBeDefined();
      expect(order.prix).toBeGreaterThan(w.market.quotes[order.gemme]!.price);
      expect(run(w, REAL, { type: 'deliverGemOrder', now: T0, site })).toBe('notEnoughItems');
      run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'donner', gemme: order.gemme, qte: order.qte } });
      const gold = w.gold;
      expect(run(w, REAL, { type: 'deliverGemOrder', now: T0, site })).toBe('ok');
      expect(w.gold - gold).toBe(order.qte * order.prix);
      expect(siteState(w, site)!.stock[order.gemme] ?? 0).toBe(0);
      expect(run(w, REAL, { type: 'deliverGemOrder', now: T0, site })).toBe('noOrder');
      // La suivante arrive après le délai.
      const delay = Math.round(def(REAL, site).balance.clients!.delaiHeures * HOUR);
      run(w, REAL, { type: 'gemClock', now: T0 + delay - 1, site });
      expect(siteState(w, site)!.commande).toBeUndefined();
      run(w, REAL, { type: 'gemClock', now: T0 + delay, site });
      expect(siteState(w, site)!.commande).toBeDefined();
    });
    it('l’offre échue disparaît ; l’écran la décrit tant qu’elle court', () => {
      const w = game(REAL, site);
      run(w, REAL, { type: 'gemClock', now: T0, site });
      const v = mineView(w, REAL, T0, 0, site);
      expect(orderText(v)).toContain(def(REAL, site).balance.clients!.nom);
      const end = siteState(w, site)!.commande!.echeance;
      run(w, REAL, { type: 'gemClock', now: end, site });
      expect(siteState(w, site)!.commande).toBeUndefined();
    });
  });

  it('écran : rythme, carnet et légendes lisibles', () => {
    const w = game(REAL, site);
    run(w, REAL, { type: 'gemClock', now: T0, site });
    const lines = siteLines(mineView(w, REAL, T0, 0, site)).join('\n');
    expect(lines).toContain(def(REAL, site).balance.rythme!.phases[0]!.nom.split(' ')[0]!);
    expect(lines).toContain('Carnet');
    expect(lines).toContain('Légendes');
  });

  it('sauvegarde : consommable, carnet, légendes, commande et événement imposé', () => {
    const w = game(REAL, site, true);
    run(w, REAL, { type: 'buyDrill', slot: 0, now: T0, site });
    run(w, REAL, { type: 'loadConsumable', slot: 0, consommable: def(REAL, site).balance.consommables![0]!.id, now: T0, site });
    run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'legende' } });
    run(w, REAL, { type: 'adminGems', now: T0, site, action: { kind: 'evenement' } });
    siteState(w, site)!.carnet = { [def(REAL, site).gemmes[0]!.id]: 1 };
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!;
    expect(siteState(back.world, site)).toEqual(siteState(w, site));
  });
});
