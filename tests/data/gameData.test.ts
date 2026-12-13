/**
 * Validation des données : les vrais JSON de data/ passent buildGameData ;
 * chaque règle de validation a un cas d'échec.
 */
import { describe, expect, it } from 'vitest';
import eras from '../../data/eras.json';
import items from '../../data/items.json';
import resources from '../../data/resources.json';
import machines from '../../data/machines.json';
import recipes from '../../data/recipes.json';
import machineBalance from '../../data/balance/machines.json';
import worldgen from '../../data/balance/worldgen.json';
import beltBalance from '../../data/balance/belts.json';
import research from '../../data/research.json';
import researchBalance from '../../data/balance/research.json';
import { BELT_UNITS_PER_TILE, DEFAULT_GRID_SIZE, TICKS_PER_MINUTE } from '../../src/core/types';
import type { GameDataFiles } from '../../src/core/types';
import { buildGameData, findMachineDef, findResourceDef } from '../../src/sim/index';
import { clone, fixtureFiles, MACHINE } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';


type Raw = Record<string, unknown> & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Modifie une copie des fichiers de la fixture et attend un rejet. */
function expectRejected(mutate: (f: Raw) => void, message?: RegExp): void {
  const f = fixtureFiles() as unknown as Raw;
  mutate(f);
  expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(message ?? Error);
}

describe('data — les vrais fichiers de data/', () => {
  it('passent buildGameData sans erreur', () => {
    expect(() => buildGameData(realFiles())).not.toThrow();
  });

  it('contiennent les identifiants figés de l’ère 1', () => {
    const d = buildGameData(realFiles());
    expect(d.eras.find((e) => e.id === 'artisanat')).toMatchObject({ index: 1, name: 'Artisanat' });
    expect(d.items.map((i) => i.id)).toEqual(expect.arrayContaining(['bois', 'pierre', 'argile']));
    expect(findResourceDef(d, 'foret')?.item).toBe('bois');
    expect(findResourceDef(d, 'roche')?.item).toBe('pierre');
    expect(findResourceDef(d, 'glaisiere')?.item).toBe('argile');
    const ex = findMachineDef(d, 'extracteur');
    expect(ex?.kind).toBe('extractor');
    expect(ex?.extracts).toEqual(expect.arrayContaining(['foret', 'roche', 'glaisiere']));
  });

  it('couleurs des gisements distinctes', () => {
    const d = buildGameData(realFiles());
    const colors = d.resources.map((r) => r.color.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
  });

  it('fiches découverte de bois, pierre, argile : 3 à 4 lignes', () => {
    const d = buildGameData(realFiles());
    for (const id of ['bois', 'pierre', 'argile']) {
      const lines = d.items.find((i) => i.id === id)?.discovery ?? [];
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(4);
    }
  });

  it('équilibrage dans les bornes (ratePerMin 1..1200, cap ≥ 1)', () => {
    const d = buildGameData(realFiles());
    for (const m of d.machines) {
      const b = d.balance.machines[m.id];
      expect(b).toBeDefined();
      if (m.kind === 'lab' || m.kind === 'seller') {
        expect(b?.bufferCapacity).toBe(0);
        continue;
      }
      if (m.kind === 'generator') {
        expect(b?.bufferCapacity).toBe(0);
        expect(b?.outputKw).toBeGreaterThanOrEqual(1);
        if (m.renewable) expect(b?.inputCapacity).toBeUndefined();
        else expect(b?.inputCapacity).toBeGreaterThanOrEqual(1);
        continue;
      }
      expect(b?.bufferCapacity).toBeGreaterThanOrEqual(1);
      if (m.kind === 'crafter') {
        expect(Number.isInteger(b?.inputCapacity)).toBe(true);
        expect(b?.inputCapacity).toBeGreaterThanOrEqual(1);
        continue;
      }
      if (m.kind === 'storage') continue;
      expect(Number.isInteger(b?.ratePerMin)).toBe(true);
      expect(b?.ratePerMin).toBeGreaterThanOrEqual(1);
      expect(b?.ratePerMin).toBeLessThanOrEqual(TICKS_PER_MINUTE);
    }
  });

  it('worldgen : taille maximale théorique des gisements < 15 % de la grille 64×64', () => {
    const d = buildGameData(realFiles());
    const max = d.balance.worldgen.deposits.reduce((s, g) => s + g.clusters * g.maxSize, 0);
    expect(max).toBeLessThan(0.15 * DEFAULT_GRID_SIZE.width * DEFAULT_GRID_SIZE.height);
  });

  it('renvoie des copies : muter le résultat ne touche pas les fichiers', () => {
    const files = realFiles();
    const before = clone(files);
    const d = buildGameData(files);
    d.resources[0]!.color = '#000000';
    d.machines[0]!.extracts?.push('x');
    d.balance.machines.extracteur!.ratePerMin = 999;
    d.balance.worldgen.deposits[0]!.clusters = 99;
    d.balance.belts.speed = 77;
    expect(files).toEqual(before);
  });

  it('belts.json : speed et spacing entiers dans [1, BELT_UNITS_PER_TILE]', () => {
    const { speed, spacing } = buildGameData(realFiles()).balance.belts;
    for (const v of [speed, spacing]) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(BELT_UNITS_PER_TILE);
    }
  });

  it('belts.json : contraintes d’équilibrage de la note (tiers ×1/×2/×4, débit, lisibilité)', () => {
    const d = buildGameData(realFiles());
    const { speed, spacing } = d.balance.belts;
    for (const k of [1, 2, 4]) expect(spacing % (k * speed)).toBe(0);
    const saturatedPerMin = TICKS_PER_MINUTE / Math.ceil(spacing / speed);
    for (const m of d.machines) {
      if (m.kind !== 'extractor') continue;
      expect(saturatedPerMin).toBeGreaterThanOrEqual(4 * d.balance.machines[m.id]!.ratePerMin!);
    }
    const tilesPerS = (speed * 20) / BELT_UNITS_PER_TILE;
    expect(tilesPerS).toBeGreaterThanOrEqual(1);
    expect(tilesPerS).toBeLessThanOrEqual(2);
  });
});

describe('data — la fixture est valide', () => {
  it('buildGameData(fixtureFiles()) passe', () => {
    const d = buildGameData(fixtureFiles());
    expect(d.balance.machines[MACHINE]).toEqual({ ratePerMin: 60, bufferCapacity: 3, tauxPiece: 0.02 });
    expect(d.balance.belts).toEqual({ speed: 10, spacing: 30, tunnelMaxHidden: 4 });
  });

  it('belts : limites 1 et BELT_UNITS_PER_TILE acceptées ; clé en trop tolérée ; copie', () => {
    for (const v of [1, BELT_UNITS_PER_TILE]) {
      const f = fixtureFiles() as unknown as Raw;
      f.beltBalance = { speed: v, spacing: v, tunnelMaxHidden: 4, note: 'ignorée' };
      const d = buildGameData(f as unknown as GameDataFiles);
      expect(d.balance.belts.speed).toBe(v);
      expect(d.balance.belts).not.toBe(f.beltBalance);
    }
  });

  it('les limites 1 et 1200 de ratePerMin sont acceptées', () => {
    for (const r of [1, TICKS_PER_MINUTE]) {
      const f = fixtureFiles() as unknown as Raw;
      f.machineBalance[MACHINE].ratePerMin = r;
      expect(() => buildGameData(f as unknown as GameDataFiles)).not.toThrow();
    }
  });
});

describe('data — chaque règle de validation rejette', () => {
  it.each<[string, (f: Raw) => void]>([
    ['eras non tableau', (f) => (f.eras = {})],
    ['era avec id invalide', (f) => (f.eras[0].id = 'Mauvais Id')],
    ['era index 0', (f) => (f.eras[0].index = 0)],
    ['era index dupliqué', (f) => f.eras.push({ id: 'autre', index: 1, name: 'Autre' })],
    ['era sans nom', (f) => (f.eras[0].name = '')],
    ['id d’objet dupliqué', (f) => f.items.push({ id: 'fer', name: 'Fer 2', era: 'test' })],
    ['objet d’une ère inconnue', (f) => (f.items[0].era = 'inconnue')],
    ['couleur d’objet invalide', (f) => (f.items[0].color = 'rouge')],
    ['couleur #rgb courte', (f) => (f.items[0].color = '#f00')],
    ['discovery non tableau de chaînes', (f) => (f.discovery = { [f.items[0].id]: ['ok', 3] })],
    ['ressource avec item inconnu', (f) => (f.resources[0].item = 'or')],
    ['ressource sans couleur', (f) => delete f.resources[0].color],
    ['couleur de ressource invalide', (f) => (f.resources[0].color = '#12345g')],
    ['ressource d’une ère inconnue', (f) => (f.resources[0].era = 'x')],
    ['id de ressource dupliqué', (f) => f.resources.push({ ...f.resources[0] })],
    ['machine sans kind', (f) => delete f.machines[0].kind],
    ['machine kind inconnu', (f) => (f.machines[0].kind = 'crafter')],
    ['extracteur sans extracts', (f) => delete f.machines[0].extracts],
    ['extracteur extracts vide', (f) => (f.machines[0].extracts = [])],
    ['extracteur sur ressource inconnue', (f) => (f.machines[0].extracts = ['or'])],
    ['couleur de machine invalide', (f) => (f.machines[0].color = 'gris')],
    ['balance manquante', (f) => (f.machineBalance = {})],
    ['balance en trop', (f) => (f.machineBalance.fantome = { ratePerMin: 1, bufferCapacity: 1 })],
    ['balance non objet', (f) => (f.machineBalance = [])],
    ['ratePerMin 0', (f) => (f.machineBalance[MACHINE].ratePerMin = 0)],
    ['ratePerMin 1201', (f) => (f.machineBalance[MACHINE].ratePerMin = 1201)],
    ['ratePerMin 1,5', (f) => (f.machineBalance[MACHINE].ratePerMin = 1.5)],
    ['ratePerMin chaîne', (f) => (f.machineBalance[MACHINE].ratePerMin = '60')],
    ['bufferCapacity 0', (f) => (f.machineBalance[MACHINE].bufferCapacity = 0)],
    ['bufferCapacity 2,5', (f) => (f.machineBalance[MACHINE].bufferCapacity = 2.5)],
    ['ressource absente de worldgen', (f) => f.worldgen.deposits.pop()],
    ['ressource deux fois dans worldgen', (f) => f.worldgen.deposits.push({ ...f.worldgen.deposits[0] })],
    ['worldgen ressource inconnue', (f) => (f.worldgen.deposits[0].resource = 'or')],
    ['clusters 0', (f) => (f.worldgen.deposits[0].clusters = 0)],
    ['minSize 0', (f) => (f.worldgen.deposits[0].minSize = 0)],
    ['minSize > maxSize', (f) => (f.worldgen.deposits[0].minSize = 9)],
    ['maxSize non entier', (f) => (f.worldgen.deposits[0].maxSize = 4.5)],
    ['startRadius négatif', (f) => (f.worldgen.startRadius = -1)],
    ['startRadius absent', (f) => delete f.worldgen.startRadius],
    ['worldgen non objet', (f) => (f.worldgen = null)],
    ['belts speed 0', (f) => (f.beltBalance.speed = 0)],
    ['belts speed 121', (f) => (f.beltBalance.speed = 121)],
    ['belts speed 1,5', (f) => (f.beltBalance.speed = 1.5)],
    ['belts speed chaîne', (f) => (f.beltBalance.speed = '10')],
    ['belts spacing manquant', (f) => delete f.beltBalance.spacing],
    ['belts spacing 0', (f) => (f.beltBalance.spacing = 0)],
    ['belts spacing 121', (f) => (f.beltBalance.spacing = 121)],
    ['belts fichier non objet', (f) => (f.beltBalance = [10, 30])],
    ['belts fichier null', (f) => (f.beltBalance = null)],
    ['belts fichier absent', (f) => delete f.beltBalance],
  ])('%s', (_label, mutate) => {
    expectRejected(mutate);
  });

  it('accumule toutes les erreurs dans une seule Error', () => {
    const f = fixtureFiles() as unknown as Raw;
    f.items[0].color = 'rouge';
    f.machineBalance[MACHINE].ratePerMin = 0;
    f.worldgen.startRadius = -3;
    f.beltBalance.spacing = 0;
    let msg = '';
    try {
      buildGameData(f as unknown as GameDataFiles);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/color/);
    expect(msg).toMatch(/ratePerMin/);
    expect(msg).toMatch(/startRadius/);
    expect(msg).toMatch(/spacing/);
  });
});
