/** Boîtes : données (5 paliers), taux calculés, tirage déterministe, pitié, pièces admin. */
import { describe, expect, it } from 'vitest';
import { BOX_CATEGORIES } from '../../src/core/types';
import type { Command, GameData, GameDataFiles, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld } from '../../src/sim/index';
import { boxRates, pickBoxTier, rollBox } from '../../src/sim/boites';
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
    w.boites = { rng: 1, pitie: 0 };
    let sans = 0;
    for (let i = 0; i < 5; i += 1) {
      const drops = rollBox(w, REAL, 'caisse-bois')!;
      if (!drops.some((d) => d.categorie === 'personnage')) sans += 1;
    }
    expect(w.boites.pitie).toBe(sans);
  });

  it('la garantie donne un personnage non possédé, puis remet la pitié à zéro', () => {
    const w = game();
    w.boites = { rng: 7, pitie: REAL.boitesBalance!.pitie.garantie - 1 };
    const drops = rollBox(w, REAL, 'caisse-bois')!;
    const perso = drops.filter((d) => d.categorie === 'personnage');
    expect(perso.length).toBeGreaterThanOrEqual(1);
    expect(new Set(perso.map((d) => (d as { id: string }).id)).size).toBe(perso.length);
    expect(REAL.personnages!.some((c) => c.id === (perso[0] as { id: string }).id)).toBe(true);
    expect(w.boites.pitie).toBe(0);
  });

  it('sans personnage restant, plus de garantie ni de taux', () => {
    const w = game();
    for (const c of REAL.personnages!) applyCommand(w, { type: 'grantCharacter', id: c.id }, REAL);
    expect(boxRates(w, REAL, 'reliquaire')!.personnage).toBe(0);
    w.boites = { rng: 3, pitie: 10_000 };
    for (let i = 0; i < 20; i += 1) expect(rollBox(w, REAL, 'reliquaire')!.some((d) => d.categorie === 'personnage')).toBe(false);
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
