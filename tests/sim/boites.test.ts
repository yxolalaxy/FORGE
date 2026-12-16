/** Boîtes : données (5 paliers), taux calculés, tirage déterministe, pitié, pièces admin. */
import { describe, expect, it } from 'vitest';
import { BOX_CATEGORIES } from '../../src/core/types';
import type { Command, GameData, GameDataFiles, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { rerollCost } from '../../src/sim/equipage';
import { countdownText, delayText, dropText, ratePct } from '../../src/ui/boites';
import { applyCommand, boxView, buildGameData, createWorld } from '../../src/sim/index';
import { boxClock, boxRates, pickBoxTier, rollBox, takeBoxConsumable } from '../../src/sim/boites';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const game = (): WorldState => createWorld(REAL, { natural: true, island: true, admin: true, gold: 1000 });
const TIERS = ['caisse-bois', 'coffret-fer', 'malle-argent', 'coffre-dore', 'reliquaire'];

describe('boîtes — données', () => {
  it('5 paliers, 2 à 4 tirages, un équilibrage par palier', () => {
    expect(REAL.boites!.map((t) => t.id)).toEqual(TIERS);
    for (const t of REAL.boites!) {
      expect(t.tirages[0]).toBeGreaterThanOrEqual(2);
      expect(t.tirages[1]).toBeLessThanOrEqual(4);
      expect(REAL.boitesBalance!.paliers[t.id]).toBeDefined();
    }
  });

  it('même la plus petite boîte a une chance de fragment, de pièce et de personnage', () => {
    const r = boxRates(game(), REAL, 'caisse-bois')!;
    expect(r.fragments).toBeGreaterThan(0);
    expect(r.pieces).toBeGreaterThan(0);
    expect(r.personnage).toBeCloseTo(0.0001, 5);
  });

  it('refuse un palier sans équilibrage, des poids nuls, une pitié incohérente', () => {
    const files = realFiles() as GameDataFiles & { boitesBalance: { paliers: Record<string, { categories: Record<string, number> }>; pitie: { garantie: number; seuil: number } } };
    delete files.boitesBalance.paliers['reliquaire'];
    for (const k of Object.keys(files.boitesBalance.paliers['caisse-bois']!.categories)) files.boitesBalance.paliers['caisse-bois']!.categories[k] = 0;
    files.boitesBalance.pitie.garantie = files.boitesBalance.pitie.seuil;
    expect(() => buildGameData(files)).toThrow(/reliquaire[\s\S]*au moins un poids|au moins un poids[\s\S]*reliquaire/);
    expect(() => buildGameData(files)).toThrow(/garantie doit dépasser seuil/);
  });
});

describe('boîtes — taux', () => {
  it('somment à 1 pour chaque palier', () => {
    for (const id of TIERS) {
      const r = boxRates(game(), REAL, id)!;
      expect(BOX_CATEGORIES.reduce((n, k) => n + r[k], 0)).toBeCloseTo(1, 9);
    }
  });

  it('la pitié relève le taux de personnage au-delà du seuil', () => {
    const w = game();
    const seuil = REAL.boitesBalance!.pitie.seuil;
    const base = boxRates(w, REAL, 'caisse-bois', 0)!.personnage;
    expect(boxRates(w, REAL, 'caisse-bois', seuil)!.personnage).toBeCloseTo(base, 9);
    expect(boxRates(w, REAL, 'caisse-bois', seuil + 20)!.personnage).toBeGreaterThan(base);
  });
});

describe('boîtes — tirage', () => {
  it('est déterministe pour une même graine', () => {
    const a = game();
    const b = game();
    for (const id of TIERS) expect(rollBox(a, REAL, id)).toEqual(rollBox(b, REAL, id));
    expect(a.boites).toEqual(b.boites);
  });

  it('respecte le nombre de tirages et les intervalles', () => {
    const w = game();
    for (let i = 0; i < 200; i += 1) {
      const id = TIERS[i % TIERS.length]!;
      const def = REAL.boites!.find((t) => t.id === id)!;
      const bal = REAL.boitesBalance!.paliers[id]!;
      const drops = rollBox(w, REAL, id)!;
      expect(drops.length).toBeGreaterThanOrEqual(def.tirages[0]);
      expect(drops.length).toBeLessThanOrEqual(def.tirages[1]);
      for (const d of drops) {
        if (d.categorie === 'or') {
          expect(d.quantite).toBeGreaterThanOrEqual(bal.or[0]);
          expect(d.quantite).toBeLessThanOrEqual(bal.or[1]);
        }
        if (d.categorie === 'objets') expect(REAL.itemValues[d.id]).toBeLessThanOrEqual(bal.objets.valeurMax);
        if (d.categorie === 'fragments') expect(d.pct).toBeGreaterThanOrEqual(bal.fragments.reduction[0]);
      }
    }
  });

  it('palier inconnu : aucun tirage, monde intact', () => {
    const w = game();
    expect(rollBox(w, REAL, 'inconnu')).toBeUndefined();
    expect(w.boites).toBeUndefined();
  });

  it('la pitié monte à chaque ouverture sans personnage et est sauvegardée dans le monde', () => {
    const w = game();
    w.boites = { rng: 1, pitie: 0, inventaire: {}, consommables: {}, fragments: {} };
    let sans = 0;
    for (let i = 0; i < 5; i += 1) {
      const drops = rollBox(w, REAL, 'caisse-bois')!;
      if (!drops.some((d) => d.categorie === 'personnage')) sans += 1;
    }
    expect(w.boites.pitie).toBe(sans);
  });

  it('la garantie donne des fragments de personnage, puis remet la pitié à zéro', () => {
    const w = game();
    w.boites = { rng: 7, pitie: REAL.boitesBalance!.pitie.garantie - 1, inventaire: {}, consommables: {}, fragments: {} };
    const drops = rollBox(w, REAL, 'caisse-bois')!;
    const perso = drops.filter((d) => d.categorie === 'personnage');
    expect(perso.length).toBeGreaterThanOrEqual(1);
    for (const d of perso) {
      expect(REAL.personnages!.some((c) => c.id === (d as { id: string }).id)).toBe(true);
      expect((d as { fragments: number }).fragments).toBeGreaterThanOrEqual(REAL.boitesBalance!.paliers['caisse-bois']!.personnage.fragments[0]);
    }
    expect(w.boites.pitie).toBe(0);
  });

  it('un palier est tiré selon les poids', () => {
    const w = game();
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i += 1) seen.add(pickBoxTier(w, REAL)!);
    expect(seen.has('caisse-bois')).toBe(true);
    expect(seen.has('reliquaire')).toBe(true);
  });
});

describe('admin — pièces rares', () => {
  it('donne N de chaque pièce, refuse hors admin', () => {
    const w = game();
    const run = (x: WorldState, cmd: Command) => applyCommand(x, cmd, REAL);
    expect(run(w, { type: 'adminAddPieces', amount: 50 }).ok).toBe(true);
    for (const p of REAL.pieces!) expect(w.pieces![p.id]).toBe(50);
    const plain = createWorld(REAL, { natural: true, island: true });
    expect(run(plain, { type: 'adminAddPieces', amount: 50 }).ok).toBe(false);
  });
});

const T0 = Date.UTC(2026, 0, 10, 12, 0);
const H = 3_600_000;
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};

describe('boîtes — inventaire et ouverture', () => {
  it('grantBox : admin seulement, palier connu, quantité valide', () => {
    const w = game();
    expect(run(w, { type: 'grantBox', palier: 'caisse-bois', count: 3 })).toBe('ok');
    expect(w.boites!.inventaire['caisse-bois']).toBe(3);
    expect(run(w, { type: 'grantBox', palier: 'zzz', count: 1 })).toBe('notAvailable');
    expect(run(w, { type: 'grantBox', palier: 'caisse-bois', count: 0 })).toBe('invalidAmount');
    expect(run(createWorld(REAL, { natural: true, island: true }), { type: 'grantBox', palier: 'caisse-bois', count: 1 })).toBe('adminDisabled');
  });

  it('openBox : refuse sans boîte, tire le butin tout de suite, le donne à la fin du délai', () => {
    const w = game();
    expect(run(w, { type: 'openBox', palier: 'coffret-fer', now: T0 })).toBe('notEnoughItems');
    run(w, { type: 'grantBox', palier: 'coffret-fer', count: 2 });
    const gold0 = w.gold;
    expect(run(w, { type: 'openBox', palier: 'coffret-fer', now: T0 })).toBe('ok');
    const o = w.boites!.ouverture!;
    expect(o.drops.length).toBeGreaterThan(0);
    expect(o.fin).toBe(T0 + REAL.boites!.find((t) => t.id === 'coffret-fer')!.delai * 1000);
    expect(w.boites!.inventaire['coffret-fer']).toBe(1);
    expect(run(w, { type: 'openBox', palier: 'coffret-fer', now: T0 })).toBe('occupied');
    expect(w.gold).toBe(gold0);
    run(w, { type: 'boxClock', now: o.fin - 1 });
    expect(w.boites!.ouverture).toBeDefined();
    const drops = o.drops;
    run(w, { type: 'boxClock', now: o.fin });
    expect(w.boites!.ouverture).toBeUndefined();
    expect(w.boites!.dernier).toEqual({ palier: 'coffret-fer', drops });
    const orWon = drops.reduce((n, d) => n + (d.categorie === 'or' ? d.quantite : 0), 0);
    expect(w.gold).toBe(gold0 + orWon);
  });

  it('applique chaque catégorie de butin', () => {
    const w = game();
    w.boites = { rng: 1, pitie: 0, inventaire: {}, consommables: {}, fragments: {} };
    const research = REAL.research[0]!.id;
    const consommable = REAL.gemmes!.balance.consommables![0]!.id;
    w.boites.ouverture = {
      palier: 'caisse-bois',
      fin: T0,
      drops: [
        { categorie: 'objets', id: REAL.items[0]!.id, quantite: 4 },
        { categorie: 'pieces', id: 'rivet', quantite: 2 },
        { categorie: 'consommables', site: 'mine', id: consommable, quantite: 2 },
        { categorie: 'fragments', recherche: research, pct: 5 },
      ],
    };
    run(w, { type: 'boxClock', now: T0 });
    expect(w.reserve![REAL.items[0]!.id]).toBe(4);
    expect(w.pieces!['rivet']).toBe(2);
    expect(w.fragments![research]).toBe(5);
    expect(takeBoxConsumable(w, 'mine', consommable)).toBe(true);
    expect(takeBoxConsumable(w, 'mine', consommable)).toBe(true);
    expect(takeBoxConsumable(w, 'mine', consommable)).toBe(false);
  });

  it('survit à la sauvegarde', () => {
    const w = game();
    run(w, { type: 'grantBox', palier: 'reliquaire', count: 2 });
    run(w, { type: 'openBox', palier: 'reliquaire', now: T0 });
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(back.boites).toEqual(w.boites);
  });
});

describe('boîtes — gratuites toutes les 4 h', () => {
  const bal = () => REAL.boitesBalance!.gratuite;

  it('une boîte offerte au départ, puis une par période, cumul hors ligne plafonné', () => {
    const w = game();
    run(w, { type: 'boxClock', now: T0 });
    expect(w.boites!.gratuit!.disponibles).toBe(1);
    run(w, { type: 'boxClock', now: T0 + bal().heures * H - 1 });
    expect(w.boites!.gratuit!.disponibles).toBe(1);
    run(w, { type: 'boxClock', now: T0 + bal().heures * H });
    expect(w.boites!.gratuit!.disponibles).toBe(2);
    // Une semaine hors ligne : plafond.
    run(w, { type: 'boxClock', now: T0 + 7 * 24 * H });
    expect(w.boites!.gratuit!.disponibles).toBe(bal().plafond);
  });

  it('le minuteur repart à la prise, pas pendant que c’est plein', () => {
    const w = game();
    run(w, { type: 'boxClock', now: T0 });
    run(w, { type: 'boxClock', now: T0 + 7 * 24 * H });
    const full = T0 + 7 * 24 * H;
    run(w, { type: 'boxClock', now: full + 100 * H });
    expect(w.boites!.gratuit!.disponibles).toBe(bal().plafond);
    expect(run(w, { type: 'claimFreeBox' })).toBe('ok');
    expect(w.boites!.inventaire[bal().palier]).toBe(bal().plafond);
    expect(run(w, { type: 'claimFreeBox' })).toBe('empty');
    run(w, { type: 'boxClock', now: full + 100 * H + bal().heures * H - 1 });
    expect(w.boites!.gratuit!.disponibles).toBe(0);
    run(w, { type: 'boxClock', now: full + 100 * H + bal().heures * H });
    expect(w.boites!.gratuit!.disponibles).toBe(1);
  });

  it('une horloge qui recule ne donne rien', () => {
    const w = game();
    run(w, { type: 'boxClock', now: T0 });
    run(w, { type: 'boxClock', now: T0 - 100 * H });
    expect(w.boites!.gratuit!.disponibles).toBe(1);
  });
});

describe('boîtes — fragments de personnage', () => {
  const frag = (w: WorldState, id: string, n: number): void => {
    w.boites = w.boites ?? { rng: 1, pitie: 0, inventaire: {}, consommables: {}, fragments: {} };
    w.boites.ouverture = { palier: 'caisse-bois', fin: T0, drops: [{ categorie: 'personnage', id, fragments: n }] };
    run(w, { type: 'boxClock', now: T0 });
  };
  const perso = () => REAL.personnages!.find((c) => c.rarete === 'rare')!;

  it('les fragments s’accumulent, puis assemblent le personnage via grantCharacter', () => {
    const w = game();
    const need = REAL.boitesBalance!.personnages.requis['rare']!;
    frag(w, perso().id, need - 1);
    expect(w.boites!.fragments[perso().id]).toBe(need - 1);
    expect(w.crew?.possedes[perso().id]).toBeUndefined();
    frag(w, perso().id, 1);
    expect(w.crew!.possedes[perso().id]).toBeDefined();
    expect(w.boites!.fragments[perso().id]).toBeUndefined();
    expect(w.crew!.possedes[perso().id]!.remise ?? 0).toBe(0);
  });

  it('le surplus et les doublons réduisent le coût de reroll, jusqu’au plafond', () => {
    const w = game();
    const bal = REAL.boitesBalance!.personnages;
    const need = bal.requis['rare']!;
    frag(w, perso().id, need + 3);
    const m = w.crew!.possedes[perso().id]!;
    expect(m.remise).toBe(3 * bal.remisePctParFragment);
    const full = rerollCost(REAL, perso(), { ...m, remise: 0 }, false);
    frag(w, perso().id, 1000);
    expect(m.remise).toBe(bal.plafondRemisePct);
    const cheap = rerollCost(REAL, perso(), m, false);
    expect(cheap.poissons).toBeLessThan(full.poissons);
  });
});

describe('boîtes — vue et textes de l’écran', () => {
  it('la vue donne des taux issus des données et la pitié', () => {
    const w = game();
    const v = boxView(w, REAL);
    expect(v.paliers.map((t) => t.id)).toEqual(TIERS);
    for (const t of v.paliers) expect(BOX_CATEGORIES.reduce((n, k) => n + t.taux[k], 0)).toBeCloseTo(1, 9);
    expect(v.pitie).toEqual({ actuelle: 0, seuil: REAL.boitesBalance!.pitie.seuil, garantie: REAL.boitesBalance!.pitie.garantie });
    expect(v.ouverture).toBeNull();
    expect(v.gratuit.prochaine).toBeNull();
  });

  it('la vue suit l’inventaire, l’ouverture et la prochaine boîte gratuite', () => {
    const w = game();
    run(w, { type: 'boxClock', now: T0 });
    run(w, { type: 'grantBox', palier: 'reliquaire', count: 1 });
    run(w, { type: 'openBox', palier: 'reliquaire', now: T0 });
    const v = boxView(w, REAL);
    expect(v.ouverture).toEqual({ palier: 'reliquaire', fin: T0 + REAL.boites!.find((t) => t.id === 'reliquaire')!.delai * 1000 });
    expect(v.gratuit.disponibles).toBe(1);
    expect(v.gratuit.prochaine).toBe(T0 + REAL.boitesBalance!.gratuite.heures * H);
  });

  it('formate les taux, les durées et le butin', () => {
    expect(ratePct(0.0001)).toBe('0,01 %');
    expect(ratePct(0.55)).toBe('55 %');
    expect(ratePct(0.059)).toBe('5,9 %');
    expect(ratePct(0)).toBe('0 %');
    expect(countdownText(59_100)).toBe('1:00');
    expect(countdownText(3_723_000)).toBe('1:02:03');
    expect(delayText(0)).toBe('immédiat');
    expect(delayText(300)).toBe('5 min');
    expect(delayText(7200)).toBe('2 h');
    expect(dropText({ categorie: 'or', quantite: 1500 }, REAL)).toMatch(/1.500 or|1\s?500 or/);
    expect(dropText({ categorie: 'pieces', id: 'rivet', quantite: 2 }, REAL)).toContain('Rivet');
    const c = REAL.personnages![0]!;
    expect(dropText({ categorie: 'personnage', id: c.id, fragments: 2 }, REAL)).toContain(c.nom);
  });
});
