/**
 * Équipage : tirage des bonus dans les intervalles de la rareté, reroll
 * (déterminisme, coût débité, verrou, refus), emplacements, cumul des bonus,
 * effets branchés (vitesse, pièces, vente, améliorations, mine et port),
 * anciennes sauvegardes, repère de la taverne.
 */
import { describe, expect, it } from 'vitest';
import { CREW_BONUS_METIER } from '../../src/core/types';
import type { Command, CrewState, GameData, GameDataFiles, MachineState, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { applyCommand, buildGameData, createWorld, sellItem, step } from '../../src/sim/index';
import { crewBonus, crewDiscount, crewView, rerollCost } from '../../src/sim/equipage';
import { bonusText, canAfford, costText, totalsText } from '../../src/ui/equipage';
import { clone, fixtureData, handWorld, MACHINE } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const T0 = Date.UTC(2026, 0, 10, 12, 0);

function game(admin = true): WorldState {
  return createWorld(REAL, { natural: true, island: true, admin, gold: 10_000_000 });
}
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};
const def = (id: string) => REAL.personnages!.find((c) => c.id === id)!;
/** Assez de tout pour payer des rerolls. */
function rich(w: WorldState): void {
  w.pieces = { rivet: 10_000, engrenage: 10_000 };
  w.peche = { foreuses: [], stock: { sardine: 5_000, thon: 5_000 }, rng: 1, serie: 0, fuseau: 0 };
  w.gemmes = { foreuses: [], stock: { quartz: 5_000, rubis: 5_000 }, rng: 1, serie: 0, fuseau: 0 };
}
/** Équipage posé à la main : un personnage par emplacement, avec ses bonus. */
function withCrew(w: WorldState, bonus: Array<Array<[keyof typeof CREW_BONUS_METIER, number]>>): CrewState {
  const crew: CrewState = { possedes: {}, equipes: [], rng: 1 };
  bonus.forEach((list, i) => {
    crew.possedes[`p${i}`] = { bonus: list.map(([type, valeur]) => ({ type, valeur })), rerolls: 0 };
    crew.equipes.push(`p${i}`);
  });
  w.crew = crew;
  return crew;
}

describe('équipage — données', () => {
  it('douze personnages des trois métiers, trois emplacements', () => {
    expect(REAL.personnages).toHaveLength(12);
    expect(new Set(REAL.personnages!.map((c) => c.metier))).toEqual(new Set(['usine', 'mine', 'port']));
    expect(REAL.equipage!.emplacements).toBe(3);
    for (const c of REAL.personnages!) expect(c.sources.length).toBeGreaterThan(0);
  });

  it('refuse un intervalle inversé, une rareté inconnue, une pièce inconnue', () => {
    const files = realFiles() as GameDataFiles & { equipageBalance: { raretes: { commun: { intervalles: Record<string, number[]> } }; reroll: { cout: { rare: { pieces: Record<string, number> } } } }; personnages: Array<{ rarete: string }> };
    files.equipageBalance.raretes.commun.intervalles.vitesse = [9, 2];
    files.personnages[0]!.rarete = 'mythique';
    files.equipageBalance.reroll.cout.rare.pieces = { boulon: 1 };
    expect(() => buildGameData(files)).toThrow(/intervalles\.vitesse[\s\S]*rareté inconnue|rareté inconnue[\s\S]*intervalles\.vitesse/);
    expect(() => buildGameData(files)).toThrow(/pièce inconnue/);
  });
});

describe('équipage — obtention', () => {
  it('tire des types distincts du métier, en nombre de la rareté, valeurs dans l’intervalle', () => {
    const w = game();
    for (const c of REAL.personnages!) {
      expect(run(w, { type: 'grantCharacter', id: c.id })).toBe('ok');
      const m = w.crew!.possedes[c.id]!;
      const bal = REAL.equipage!.raretes[c.rarete];
      expect(m.bonus).toHaveLength(bal.bonus);
      expect(new Set(m.bonus.map((b) => b.type)).size).toBe(bal.bonus);
      for (const b of m.bonus) {
        expect(CREW_BONUS_METIER[b.type]).toBe(c.metier);
        const [min, max] = bal.intervalles[b.type];
        expect(b.valeur).toBeGreaterThanOrEqual(min);
        expect(b.valeur).toBeLessThanOrEqual(max);
      }
    }
  });

  it('refuse sans effet : hors admin, inconnu, déjà possédé', () => {
    expect(run(game(false), { type: 'grantCharacter', id: 'pic-mineur' })).toBe('adminDisabled');
    const w = game();
    expect(run(w, { type: 'grantCharacter', id: 'inconnu' })).toBe('notAvailable');
    expect(w.crew).toBeUndefined();
    expect(run(w, { type: 'grantCharacter', id: 'pic-mineur' })).toBe('ok');
    const before = clone(w);
    expect(run(w, { type: 'grantCharacter', id: 'pic-mineur' })).toBe('occupied');
    expect(w).toEqual(before);
  });
});

describe('équipage — reroll', () => {
  it('est déterministe, garde les types, reste dans l’intervalle et compte les rerolls', () => {
    const a = game();
    const b = game();
    for (const w of [a, b]) {
      rich(w);
      run(w, { type: 'grantCharacter', id: 'orfevre-lazare' });
    }
    const types = a.crew!.possedes['orfevre-lazare']!.bonus.map((x) => x.type);
    for (let i = 0; i < 20; i += 1) {
      expect(run(a, { type: 'rerollCharacter', id: 'orfevre-lazare' })).toBe('ok');
      expect(run(b, { type: 'rerollCharacter', id: 'orfevre-lazare' })).toBe('ok');
      const m = a.crew!.possedes['orfevre-lazare']!;
      expect(m.bonus.map((x) => x.type)).toEqual(types);
      for (const x of m.bonus) {
        const [min, max] = REAL.equipage!.raretes.epique.intervalles[x.type];
        expect(x.valeur).toBeGreaterThanOrEqual(min);
        expect(x.valeur).toBeLessThanOrEqual(max);
      }
    }
    expect(a.crew).toEqual(b.crew);
    expect(a.crew!.possedes['orfevre-lazare']!.rerolls).toBe(20);
  });

  it('débite pièces, prises et gemmes (les plus communes d’abord) ; le coût monte avec les rerolls', () => {
    const w = game();
    rich(w);
    run(w, { type: 'grantCharacter', id: 'pic-mineur' });
    const first = rerollCost(REAL, def('pic-mineur'), w.crew!.possedes['pic-mineur']!, false);
    const base = REAL.equipage!.reroll.cout.commun;
    expect(first).toEqual({ pieces: base.pieces, poissons: base.poissons, gemmes: base.gemmes });
    expect(run(w, { type: 'rerollCharacter', id: 'pic-mineur' })).toBe('ok');
    expect(w.pieces!.rivet).toBe(10_000 - (first.pieces.rivet ?? 0));
    expect(w.peche!.stock).toEqual({ sardine: 5_000 - first.poissons, thon: 5_000 });
    expect(w.gemmes!.stock).toEqual({ quartz: 5_000 - first.gemmes, rubis: 5_000 });
    const second = rerollCost(REAL, def('pic-mineur'), w.crew!.possedes['pic-mineur']!, false);
    expect(second.poissons).toBeGreaterThan(first.poissons);
    expect(second.pieces.rivet).toBeGreaterThan(first.pieces.rivet!);
  });

  it('verrou : garde le bonus choisi, coûte plus cher ; index invalide refusé', () => {
    const w = game();
    rich(w);
    run(w, { type: 'grantCharacter', id: 'vieux-filon' });
    const m = w.crew!.possedes['vieux-filon']!;
    const kept = m.bonus[1]!.valeur;
    const open = rerollCost(REAL, def('vieux-filon'), m, false);
    const locked = rerollCost(REAL, def('vieux-filon'), m, true);
    expect(locked.poissons).toBeGreaterThan(open.poissons);
    const rivets = w.pieces!.rivet!;
    for (let i = 0; i < 10; i += 1) expect(run(w, { type: 'rerollCharacter', id: 'vieux-filon', verrou: 1 })).toBe('ok');
    expect(m.bonus[1]!.valeur).toBe(kept);
    expect(w.pieces!.rivet).toBeLessThan(rivets - 10 * open.pieces.rivet!);
    expect(run(w, { type: 'rerollCharacter', id: 'vieux-filon', verrou: 5 })).toBe('invalidAmount');
    expect(run(w, { type: 'rerollCharacter', id: 'vieux-filon', verrou: 0.5 })).toBe('invalidAmount');
  });

  it('refuse sans effet : non possédé, pièces, prises ou gemmes insuffisantes', () => {
    const w = game();
    expect(run(w, { type: 'rerollCharacter', id: 'pic-mineur' })).toBe('notAvailable');
    run(w, { type: 'grantCharacter', id: 'pic-mineur' });
    rich(w);
    w.pieces = { rivet: 0 };
    let before = clone(w);
    expect(run(w, { type: 'rerollCharacter', id: 'pic-mineur' })).toBe('notEnoughPieces');
    expect(w).toEqual(before);
    rich(w);
    w.peche!.stock = { sardine: 1 };
    before = clone(w);
    expect(run(w, { type: 'rerollCharacter', id: 'pic-mineur' })).toBe('notEnoughItems');
    expect(w).toEqual(before);
    rich(w);
    delete w.gemmes;
    expect(run(w, { type: 'rerollCharacter', id: 'pic-mineur' })).toBe('notEnoughItems');
  });
});

describe('équipage — emplacements et cumul', () => {
  it('équiper, déplacer, remplacer, retirer ; refus des cas invalides', () => {
    const w = game();
    run(w, { type: 'grantCharacter', id: 'pic-mineur' });
    run(w, { type: 'grantCharacter', id: 'mousse-tim' });
    expect(run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: 3 })).toBe('invalidSlot');
    expect(run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: -1 })).toBe('invalidSlot');
    expect(run(w, { type: 'equipCharacter', id: 'capitaine-brume', slot: 0 })).toBe('notAvailable');
    expect(run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: 0 })).toBe('ok');
    expect(run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: 0 })).toBe('occupied');
    expect(run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: 2 })).toBe('ok');
    expect(w.crew!.equipes).toEqual([null, null, 'pic-mineur']);
    expect(run(w, { type: 'equipCharacter', id: 'mousse-tim', slot: 2 })).toBe('ok');
    expect(w.crew!.equipes).toEqual([null, null, 'mousse-tim']);
    expect(run(w, { type: 'unequipCharacter', slot: 2 })).toBe('ok');
    expect(run(w, { type: 'unequipCharacter', slot: 2 })).toBe('empty');
    expect(run(w, { type: 'unequipCharacter', slot: 9 })).toBe('invalidSlot');
    expect(w.crew!.equipes).toEqual([null, null, null]);
  });

  it('les bonus des seuls équipés s’additionnent par type', () => {
    const w = game();
    const crew = withCrew(w, [[['vitesse', 4], ['prixVente', 3]], [['vitesse', 6]], [['mineRare', 10]]]);
    expect(crewBonus(w, 'vitesse')).toBe(10);
    expect(crewBonus(w, 'prixVente')).toBe(3);
    expect(crewBonus(w, 'portCout')).toBe(0);
    crew.equipes[1] = null;
    expect(crewBonus(w, 'vitesse')).toBe(4);
    expect(crewView(w, REAL).totaux).toEqual({ vitesse: 4, prixVente: 3, mineRare: 10 });
  });

  it('réduction de coût plafonnée par l’équilibrage', () => {
    const w = game();
    withCrew(w, [[['mineCout', 50]], [['mineCout', 50]]]);
    const cap = REAL.equipage!.plafondReductionPct;
    expect(crewDiscount(w, REAL, 1000, 'mineCout')).toBe(Math.ceil((1000 * (100 - cap)) / 100));
    expect(crewDiscount(w, REAL, 1000, 'portCout')).toBe(1000);
  });
});

describe('équipage — effets', () => {
  /** Extracteur seul pendant `ticks` ; renvoie les objets extraits. */
  function extract(bonus: Array<[keyof typeof CREW_BONUS_METIER, number]>, tauxPiece = 0): WorldState {
    const data = fixtureData({ ratePerMin: 60, bufferCapacity: 1000, tauxPiece });
    data.pieces = [{ id: 'rivet', nom: 'Rivet', ere: 'test', icone: 'R' }];
    const w = handWorld({ width: 4, height: 4 }, [{ x: 1, y: 1, k: 1 }]);
    w.machines.push({ id: 1, machine: MACHINE, x: 1, y: 1, dir: 0, progress: 0, buffer: [], input: [], recetteId: null } as MachineState);
    w.tiles[5] = 2;
    w.nextEntityId = 2;
    if (bonus.length > 0) withCrew(w, [bonus]);
    for (let i = 0; i < 2000; i += 1) step(w, data);
    return w;
  }
  const made = (w: WorldState): number => w.machines[0]!.buffer.reduce((n, s) => n + s.count, 0);

  it('vitesse des machines : +100 % double l’extraction', () => {
    expect(made(extract([['vitesse', 100]]))).toBe(2 * made(extract([])));
  });

  it('chance de pièce rare : relative au taux des données', () => {
    const plain = extract([], 0.2).pieces?.rivet ?? 0;
    const boosted = extract([['chancePiece', 200]], 0.2).pieces?.rivet ?? 0;
    expect(boosted).toBeGreaterThan(plain * 2);
  });

  it('prix de vente : l’or reçu est majoré, pas le cours', () => {
    const a = game();
    const b = game();
    const item = REAL.items[0]!.id;
    sellItem(a, REAL, item);
    sellItem(b, REAL, item, 50);
    const price = a.market.quotes[item]!.history[0]!;
    expect(b.gold - 10_000_000).toBe(Math.floor((price * 150) / 100));
    expect(b.market.quotes[item]).toEqual(a.market.quotes[item]);
  });

  it('coût d’amélioration réduit ; foreuse de la mine moins chère', () => {
    const w: WorldState = handWorld({ width: 16, height: 16 }, [{ x: 1, y: 1, k: 1 }]);
    w.depositResources = ['foret'];
    w.gold = 1_000_000;
    w.pieces = { rivet: 1_000 };
    w.research.done = REAL.research.map((r) => r.id);
    expect(applyCommand(w, { type: 'placeMachine', machine: 'scierie', x: 3, y: 3, dir: 1 }, REAL)).toEqual({ ok: true });
    withCrew(w, [[['coutAmelioration', 20]]]);
    const gold = w.gold;
    expect(applyCommand(w, { type: 'upgradeMachine', x: 3, y: 3 }, REAL)).toEqual({ ok: true });
    expect(gold - w.gold).toBe(Math.ceil((REAL.balance.machines.scierie!.levels![0]!.cost * 80) / 100));

    const g = game();
    g.reperes = { ...(g.reperes ?? {}), [REAL.gemmes!.balance.repere]: 1 };
    withCrew(g, [[['mineCout', 10]]]);
    const before = g.gold;
    expect(run(g, { type: 'buyDrill', slot: 0, now: T0 })).toBe('ok');
    expect(before - g.gold).toBe(Math.ceil((REAL.gemmes!.balance.achat[0]! * 90) / 100));
  });

  it('production de la mine et prises du port : plus de prises par cycle', () => {
    for (const [site, type] of [['mine', 'mineProduction'], ['port', 'portPrises']] as const) {
      const harvest = (pct: number): number => {
        const w = game();
        const def = site === 'port' ? REAL.peche! : REAL.gemmes!;
        w.reperes = { ...(w.reperes ?? {}), [def.balance.repere]: 1 };
        if (pct > 0) withCrew(w, [[[type, pct]]]);
        run(w, { type: 'buyDrill', slot: 0, now: T0, site });
        expect(run(w, { type: 'adminGems', now: T0, action: { kind: 'cycle' }, site })).toBe('ok');
        const st = site === 'port' ? w.peche! : w.gemmes!;
        return Object.values(st.foreuses[0]!.stock).reduce((n, k) => n + k, 0);
      };
      // Un cycle : +200 % triple la production (au reste tiré près).
      expect(harvest(200)).toBeGreaterThan(harvest(0));
    }
  });
});

describe('équipage — sauvegarde', () => {
  it('une ancienne sauvegarde sans équipage se charge, sans bonus', () => {
    const w = game();
    delete w.crew;
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(loaded.crew).toBeUndefined();
    expect(crewBonus(loaded, 'vitesse')).toBe(0);
    expect(crewView(loaded, REAL).equipes).toEqual([null, null, null]);
  });

  it('l’équipage survit à la sauvegarde ; illisible, il repart de zéro', () => {
    const w = game();
    run(w, { type: 'grantCharacter', id: 'pic-mineur' });
    run(w, { type: 'equipCharacter', id: 'pic-mineur', slot: 1 });
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(loaded.crew).toEqual(w.crew);
    (w as unknown as { crew: unknown }).crew = { possedes: 3 };
    const broken = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(broken).not.toBeNull();
    expect(broken!.world.crew).toBeUndefined();
  });
});

describe('équipage — repère et écran', () => {
  it('la taverne est posée sur l’île 1, loin du départ, sur des cases libres', () => {
    const map = REAL.map!;
    const tavern = map.objets.find((o) => o.props.repere === 'taverne-equipage')!;
    expect(tavern).toBeDefined();
    const dist = Math.abs(tavern.x - map.depart.x) + Math.abs(tavern.y - map.depart.y);
    expect(dist).toBeGreaterThan(60);
    // Aucun autre repère ni épave sur ses cases.
    for (const o of map.objets) {
      if (o === tavern) continue;
      const overlap = Math.abs(o.x - tavern.x) < 2 && Math.abs(o.y - tavern.y) < 2;
      expect(overlap, o.nom).toBe(false);
    }
    expect(REAL.reperes!.find((r) => r.id === 'taverne-equipage')!.action?.type).toBe('ouvrirEquipage');
  });

  it('textes : bonus avec intervalle, coût, ressources suffisantes', () => {
    expect(bonusText({ type: 'vitesse', valeur: 4, min: 2, max: 5 })).toBe('Vitesse des machines +4 % (2–5 %)');
    expect(bonusText({ type: 'mineCout', valeur: 7, min: 5, max: 9 })).toBe('Coût des foreuses −7 % (5–9 %)');
    const cost = { pieces: { rivet: 3 }, poissons: 5, gemmes: 1 };
    expect(costText(cost, REAL)).toContain('3 🔩');
    const w = game();
    rich(w);
    expect(canAfford(crewView(w, REAL), cost)).toBe(true);
    w.pieces = {};
    expect(canAfford(crewView(w, REAL), cost)).toBe(false);
    expect(totalsText(crewView(w, REAL))).toMatch(/Aucun bonus/);
  });
});
