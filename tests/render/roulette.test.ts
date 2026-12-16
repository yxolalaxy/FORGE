/** Roulette d'ouverture : bande décidée par le butin, presque-ratés, version courte, courbes. */
import { describe, expect, it } from 'vitest';
import type { BoxDrop, GameData, GameDataFiles } from '../../src/core/types';
import { buildSpin, buildSpins, dropLook, hashUnit, needleAngle, progress, speed } from '../../src/render/rouletteMath';
import { buildGameData } from '../../src/sim/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const bal = REAL.boitesBalance!.roulette;
const epic = REAL.personnages!.find((c) => c.rarete === 'epique')!;
const gold: BoxDrop = { categorie: 'or', quantite: 250 };
const hero: BoxDrop = { categorie: 'personnage', id: epic.id, fragments: 3 };

describe('roulette — courbes', () => {
  it('l’avancement va de 0 à 1 en ralentissant, la vitesse tombe à 0', () => {
    expect(progress(0)).toBe(0);
    expect(progress(1)).toBe(1);
    let prev = 0;
    let prevStep = Infinity;
    for (let i = 1; i <= 20; i += 1) {
      const p = progress(i / 20);
      expect(p).toBeGreaterThan(prev);
      expect(p - prev).toBeLessThanOrEqual(prevStep + 1e-12);
      prevStep = p - prev;
      prev = p;
    }
    expect(speed(0)).toBe(1);
    expect(speed(1)).toBe(0);
    expect(speed(0.5)).toBeLessThan(speed(0.2));
  });

  it('l’aiguille suit la vitesse (haute au départ, basse à l’arrêt)', () => {
    expect(needleAngle(0, 0)).toBeGreaterThan(needleAngle(1, 0));
    expect(needleAngle(1, 0)).toBeCloseTo(-Math.PI / 3, 5);
  });

  it('borne les entrées hors [0, 1]', () => {
    expect(progress(-1)).toBe(0);
    expect(progress(5)).toBe(1);
  });
});

describe('roulette — bande', () => {
  it('s’arrête sur le lot décidé par la simulation', () => {
    for (const d of [gold, hero]) {
      const spin = buildSpin(d, 0, 'caisse-bois', REAL);
      expect(spin.tiles[spin.stop]).toEqual(dropLook(d, REAL));
    }
  });

  it('est déterministe', () => {
    expect(buildSpin(hero, 1, 'reliquaire', REAL)).toEqual(buildSpin(hero, 1, 'reliquaire', REAL));
    expect(hashUnit('a', 1)).toBe(hashUnit('a', 1));
    expect(hashUnit('a', 1)).not.toBe(hashUnit('a', 2));
  });

  it('version courte pour les lots communs, longue pour les autres', () => {
    const short = buildSpin(gold, 0, 'caisse-bois', REAL);
    const long = buildSpin(hero, 0, 'caisse-bois', REAL);
    expect(short.courte).toBe(true);
    expect(short.dureeMs).toBe(bal.dureeCourteMs);
    expect(short.stop).toBe(bal.distanceCourte);
    expect(long.courte).toBe(false);
    expect(long.dureeMs).toBe(bal.dureeLongueMs);
    expect(long.stop).toBe(bal.distanceLongue);
    expect(long.tiles.length).toBeGreaterThan(short.tiles.length);
  });

  it('presque-ratés : les tuiles voisines du lot sont plus rares que lui', () => {
    const spin = buildSpin(gold, 0, 'caisse-bois', REAL);
    const target = spin.tiles[spin.stop]!;
    expect(bal.presque).toBe(2);
    expect(spin.tiles[spin.stop - 1]!.rang).toBeGreaterThan(target.rang);
    expect(spin.tiles[spin.stop + 1]!.rang).toBeGreaterThan(target.rang);
  });

  it('assez de tuiles après l’arrêt pour remplir la fenêtre', () => {
    const spin = buildSpin(hero, 0, 'caisse-bois', REAL);
    expect(spin.tiles.length - 1 - spin.stop).toBeGreaterThanOrEqual((bal.tuilesVisibles - 1) / 2);
    expect(spin.visibles).toBe(bal.tuilesVisibles);
  });

  it('une roulette par lot ; rien sans données de boîtes', () => {
    expect(buildSpins([gold, hero, gold], 'coffre-dore', REAL)).toHaveLength(3);
    const plain = { ...REAL };
    delete plain.boitesBalance;
    expect(buildSpins([gold], 'x', plain)).toEqual([]);
  });

  it('la couleur et le rang viennent de la rareté des données', () => {
    const look = dropLook(hero, REAL);
    expect(look.rang).toBe(3);
    expect(look.couleur).toBe(parseInt(REAL.equipage!.raretes.epique.couleur.slice(1), 16));
    expect(dropLook(gold, REAL).rang).toBe(0);
  });
});

describe('roulette — données', () => {
  it('refuse une fenêtre paire, une rareté inconnue, une distance trop courte', () => {
    const files = realFiles() as GameDataFiles & { boitesBalance: { roulette: { tuilesVisibles: number; courteJusqua: string; distanceCourte: number; rarete: Record<string, string> } } };
    files.boitesBalance.roulette.tuilesVisibles = 4;
    files.boitesBalance.roulette.courteJusqua = 'mythique';
    files.boitesBalance.roulette.rarete['or'] = 'cuivre';
    expect(() => buildGameData(files)).toThrow(/tuilesVisibles : entier impair/);
    expect(() => buildGameData(files)).toThrow(/courteJusqua : rareté inconnue/);
    expect(() => buildGameData(files)).toThrow(/rarete\.or : rareté inconnue/);
    files.boitesBalance.roulette.tuilesVisibles = 7;
    files.boitesBalance.roulette.courteJusqua = 'commun';
    files.boitesBalance.roulette.rarete['or'] = 'commun';
    files.boitesBalance.roulette.distanceCourte = 5;
    expect(() => buildGameData(files)).toThrow(/distanceCourte : au moins tuilesVisibles/);
  });
});
