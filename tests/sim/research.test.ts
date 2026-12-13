/**
 * F1.4 — recherche : validation des données, livraison au labo, verrouillage des
 * machines, et progression complète avec les vraies données.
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
import type { GameData, GameDataFiles, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, isMachineLocked, offerToLab, step } from '../../src/sim/index';
import { clone, fixtureFiles, handWorld, lineCells } from '../fixtures/gameData';

const realFiles = (): GameDataFiles =>
  clone({ eras, items, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance }) as GameDataFiles;

const REAL: GameData = buildGameData(realFiles());

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function deliver(w: WorldState, item: string, n: number): void {
  for (let i = 0; i < n; i += 1) expect(offerToLab(w, REAL, item)).toBe(true);
}

describe('data — recherche (F1.4)', () => {
  it.each<[string, (f: Raw) => void, RegExp]>([
    ['machine inconnue', (f) => { f.research[0].unlocks = ['nope']; }, /unlocks/],
    ['déblocage en double', (f) => { f.research[1].unlocks = ['scierie']; }, /déjà débloquée/],
    ['labo verrouillé', (f) => { f.research[0].unlocks = ['labo']; }, /labo/],
    ['coût absent', (f) => { delete f.researchBalance.four; }, /four/],
    ['coût orphelin', (f) => { f.researchBalance.rien = []; }, /sans recherche/],
    ['objet inconnu', (f) => { f.researchBalance.four[0].item = 'or'; }, /objet/],
    ['réglage sur un labo', (f) => { f.machineBalance.labo = { bufferCapacity: 1 }; }, /labo/],
  ])('rejette : %s', (_name, mutate, message) => {
    const f = realFiles() as unknown as Raw;
    mutate(f);
    expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(message);
  });

  it('une fixture sans recherche reste valide', () => {
    expect(buildGameData(fixtureFiles()).research).toEqual([]);
  });

  it('chaque recherche est faisable avec ce qui est débloqué avant elle', () => {
    const obtainable = new Set(REAL.resources.map((r) => r.item));
    const open = new Set(REAL.machines.map((m) => m.id));
    for (const r of REAL.research) for (const id of r.unlocks) open.delete(id);
    for (const r of REAL.research) {
      for (const recipe of REAL.recipes) {
        if (open.has(recipe.machine)) for (const o of recipe.outputs) obtainable.add(o.item);
      }
      for (const s of REAL.balance.research[r.id]!) expect(obtainable, r.id).toContain(s.item);
      for (const id of r.unlocks) open.add(id);
    }
  });
});

describe('sim — recherche (F1.4)', () => {
  it('refuse une machine verrouillée, puis l’accepte une fois la recherche faite', () => {
    const w = handWorld();
    const cmd = { type: 'placeMachine', machine: 'scierie', x: 1, y: 1, dir: 1 } as const;
    expect(applyCommand(w, cmd, REAL)).toEqual({ ok: false, reason: 'locked' });
    expect(w.revision).toBe(0);
    deliver(w, 'bois', 20);
    expect(w.research).toEqual({ done: 1, delivered: [] });
    expect(isMachineLocked(w, REAL, 'four')).toBe(true);
    expect(applyCommand(w, cmd, REAL)).toEqual({ ok: true });
  });

  it('refuse un objet non demandé ou déjà au complet ; coût à deux objets', () => {
    const w = handWorld();
    expect(offerToLab(w, REAL, 'pierre')).toBe(false);
    w.research.done = 2;
    deliver(w, 'brique', 20);
    expect(offerToLab(w, REAL, 'brique')).toBe(false);
    expect(w.research.done).toBe(2);
    deliver(w, 'charbon-de-bois', 20);
    expect(w.research.done).toBe(3);
    deliver(w, 'planche', 60);
    deliver(w, 'brique', 30);
    expect(w.research.done).toBe(4);
    expect(offerToLab(w, REAL, 'brique')).toBe(false); // tout est terminé
  });

  it('forêt → tapis → labo : 20 bois débloquent la scierie, le surplus reste sur le tapis', () => {
    const w = handWorld({ width: 8, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
    w.depositResources = ['foret'];
    expect(applyCommand(w, { type: 'placeMachine', machine: 'extracteur', x: 0, y: 1, dir: 1 }, REAL).ok).toBe(true);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(1, 1, 1, 3) }, REAL).ok).toBe(true);
    // dir du labo sans effet : orienté vers son tapis d'arrivée, il est quand même nourri.
    expect(applyCommand(w, { type: 'placeMachine', machine: 'labo', x: 4, y: 1, dir: 3 }, REAL).ok).toBe(true);
    for (let i = 0; i < 1200; i += 1) step(w, REAL);
    expect(w.research).toEqual({ done: 1, delivered: [] });
    expect(w.belts.flatMap((s) => s.items).length).toBeGreaterThan(0);
    expect(clone(w)).toEqual(w);
  });
});
