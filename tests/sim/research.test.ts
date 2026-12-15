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
import { applyCommand, buildGameData, createWorld, isMachineLocked, offerToLab, step } from '../../src/sim/index';
import { clone, fixtureFiles, handWorld, lineCells } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';


const REAL: GameData = buildGameData(realFiles());

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Arbre d'essai (l'ancien début de l'arbre) : depuis l'archipel, les machines
 * viennent des maisons et le vrai arbre ne garde que les améliorations ; le
 * mécanisme de déblocage par recherche reste vérifié ici.
 */
const TREE = [
  { id: 'scierie', name: 'Scierie', branch: 'production', symbol: '🪚', requires: [], unlocks: ['scierie'] },
  { id: 'four', name: 'Four', branch: 'production', symbol: '🔥', requires: ['scierie'], unlocks: ['four'] },
  { id: 'terre-cuite', name: 'Terre et feu', branch: 'production', symbol: '🏺', requires: ['four'], unlocks: [] },
  { id: 'usine', name: 'Usine', branch: 'production', symbol: '🏭', requires: ['terre-cuite'], unlocks: ['usine'] },
  { id: 'vapeur', name: 'Machine à vapeur', branch: 'energie', symbol: '♨️', requires: ['terre-cuite'], unlocks: ['machine-a-vapeur'] },
];
const TREE_COST = {
  scierie: [{ item: 'bois', count: 20 }],
  four: [{ item: 'planche', count: 40 }],
  'terre-cuite': [{ item: 'brique', count: 20 }, { item: 'charbon-de-bois', count: 20 }],
  usine: [{ item: 'planche', count: 60 }, { item: 'brique', count: 30 }],
  vapeur: [{ item: 'brique', count: 40 }, { item: 'charbon-de-bois', count: 30 }],
};
const treeFiles = (): Raw => {
  const f = realFiles() as unknown as Raw;
  f.research = [...structuredClone(TREE), ...f.research];
  f.researchBalance = { ...structuredClone(TREE_COST), ...f.researchBalance };
  return f;
};
const TREED: GameData = buildGameData(treeFiles() as unknown as GameDataFiles);

function deliver(w: WorldState, item: string, n: number): void {
  for (let i = 0; i < n; i += 1) expect(offerToLab(w, TREED, item)).toBe(true);
}

describe('data — recherche (F1.4)', () => {
  it.each<[string, (f: Raw) => void, RegExp]>([
    ['machine inconnue', (f) => { f.research[0].unlocks = ['nope']; }, /unlocks/],
    ['déblocage en double', (f) => { f.research[1].unlocks = ['scierie']; }, /déjà débloquée/],
    ['labo verrouillé', (f) => { f.research[0].unlocks = ['labo']; }, /labo/],
    ['coût absent', (f) => { delete f.researchBalance.four; }, /four/],
    ['coût orphelin', (f) => { f.researchBalance.rien = []; }, /sans recherche/],
    ['objet inconnu', (f) => { f.researchBalance.four[0].item = 'or'; }, /objet/],
    ['branche inconnue', (f) => { f.research[0].branch = 'magie'; }, /branch/],
    ['symbole absent', (f) => { delete f.research[0].symbol; }, /symbol/],
    ['prérequis inconnu', (f) => { f.research[1].requires = ['rien']; }, /inconnu/],
    ['cycle de prérequis', (f) => { f.research[0].requires = ['four']; }, /cycle/],
    ['réglage sur un labo', (f) => { f.machineBalance.labo = { bufferCapacity: 1 }; }, /labo/],
  ])('rejette : %s', (_name, mutate, message) => {
    const f = treeFiles();
    mutate(f);
    expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(message);
  });

  it('une fixture sans recherche reste valide', () => {
    expect(buildGameData(fixtureFiles()).research).toEqual([]);
  });

  it('aucune recherche n’exige un objet fabriqué par ce qu’elle (ou sa suite) débloque', () => {
    const byId = new Map(REAL.research.map((r) => [r.id, r]));
    const before = (id: string): string[] => byId.get(id)!.requires.flatMap((n) => [n, ...before(n)]);
    for (const r of REAL.research) {
      // Seules les machines libres au départ ou débloquées par les prérequis comptent.
      const open = new Set(REAL.machines.map((m) => m.id));
      for (const other of REAL.research) for (const id of other.unlocks) open.delete(id);
      for (const need of before(r.id)) for (const id of byId.get(need)!.unlocks) open.add(id);
      const obtainable = new Set(REAL.resources.map((res) => res.item));
      for (let pass = 0; pass < REAL.recipes.length; pass += 1) {
        for (const recipe of REAL.recipes) {
          if (!open.has(recipe.machine) || !recipe.inputs.every((i) => obtainable.has(i.item))) continue;
          for (const o of recipe.outputs) obtainable.add(o.item);
        }
      }
      for (const s of REAL.balance.research[r.id]!) expect([...obtainable], r.id).toContain(s.item);
    }
  });
});

describe('sim — arbre des compétences', () => {
  const size = { width: 16, height: 16 };
  const select = (w: WorldState, research: string) => applyCommand(w, { type: 'selectResearch', research }, TREED);

  it('partie neuve : rien de choisi, le labo n’accepte rien', () => {
    const w = createWorld(TREED, { size });
    expect(w.research).toEqual({ done: [], active: null, progress: {} });
    expect(offerToLab(w, TREED, 'bois')).toBe(false);
  });

  it('refuse une recherche inconnue, verrouillée ou déjà acquise, sans effet', () => {
    const w = createWorld(TREED, { size });
    expect(select(w, 'rien')).toEqual({ ok: false, reason: 'unknownResearch' });
    expect(select(w, 'four')).toEqual({ ok: false, reason: 'researchLocked' });
    w.research.done = ['scierie'];
    expect(select(w, 'scierie')).toEqual({ ok: false, reason: 'researchDone' });
    expect([w.research.active, w.revision]).toEqual([null, 0]);
    expect(select(w, 'four')).toEqual({ ok: true });
    expect(select(w, 'four')).toEqual({ ok: true });
    expect([w.research.active, w.revision]).toEqual(['four', 1]);
  });

  it('conserve les livraisons de chaque recherche quand on change', () => {
    const w = createWorld(TREED, { size });
    w.research.done = ['scierie', 'four', 'terre-cuite'];
    select(w, 'vapeur');
    deliver(w, 'brique', 3);
    select(w, 'usine');
    deliver(w, 'brique', 1);
    deliver(w, 'planche', 2);
    select(w, 'vapeur');
    deliver(w, 'brique', 2);
    expect(w.research.progress).toEqual({
      vapeur: [{ item: 'brique', count: 5 }],
      usine: [
        { item: 'brique', count: 1 },
        { item: 'planche', count: 2 },
      ],
    });
    expect(clone(w)).toEqual(w);
  });

  it('refuse un objet non demandé ou au complet ; acquise à la dernière livraison', () => {
    const w = createWorld(TREED, { size });
    w.research.done = ['scierie', 'four'];
    select(w, 'terre-cuite');
    expect(offerToLab(w, TREED, 'pierre')).toBe(false);
    expect(w.research.progress).toEqual({});
    deliver(w, 'brique', 20);
    expect(offerToLab(w, TREED, 'brique')).toBe(false);
    deliver(w, 'charbon-de-bois', 20);
    expect(w.research).toEqual({ done: ['scierie', 'four', 'terre-cuite'], active: null, progress: {} });
    expect(offerToLab(w, TREED, 'brique')).toBe(false);
  });

  it('une recherche déjà payée (coût baissé) est acquise dès qu’on la choisit', () => {
    const w = createWorld(TREED, { size });
    w.research.progress = { scierie: [{ item: 'bois', count: 999 }] };
    expect(select(w, 'scierie')).toEqual({ ok: true });
    expect(w.research).toEqual({ done: ['scierie'], active: null, progress: {} });
    // Déjà choisie (sauvegarde) : acquise au premier objet présenté, sans le consommer.
    w.research = { done: [], active: 'scierie', progress: { scierie: [{ item: 'bois', count: 999 }] } };
    expect(offerToLab(w, TREED, 'bois')).toBe(false);
    expect(w.research.done).toEqual(['scierie']);
  });

  it('refuse une machine verrouillée, puis l’accepte une fois la recherche faite', () => {
    const w = handWorld();
    w.gold = 1_000_000;
    const cmd = { type: 'placeMachine', machine: 'scierie', x: 1, y: 1, dir: 1 } as const;
    expect(applyCommand(w, cmd, TREED)).toEqual({ ok: false, reason: 'locked' });
    expect(w.revision).toBe(0);
    select(w, 'scierie');
    deliver(w, 'bois', 20);
    expect(isMachineLocked(w, TREED, 'four')).toBe(true);
    expect(applyCommand(w, cmd, TREED)).toEqual({ ok: true });
  });

  it('forêt → tapis → labo : 20 bois débloquent la scierie, le surplus reste sur le tapis', () => {
    const w = handWorld({ width: 8, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
    w.depositResources = ['foret'];
    w.gold = 1_000_000;
    expect(select(w, 'scierie').ok).toBe(true);
    expect(applyCommand(w, { type: 'placeMachine', machine: 'extracteur', x: 0, y: 1, dir: 1 }, TREED).ok).toBe(true);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(1, 1, 1, 3) }, TREED).ok).toBe(true);
    // dir du labo sans effet : orienté vers son tapis d'arrivée, il est quand même nourri.
    expect(applyCommand(w, { type: 'placeMachine', machine: 'labo', x: 4, y: 1, dir: 3 }, TREED).ok).toBe(true);
    for (let i = 0; i < 1200; i += 1) step(w, TREED);
    expect(w.research).toEqual({ done: ['scierie'], active: null, progress: {} });
    expect(w.belts.flatMap((s) => s.items).length).toBeGreaterThan(0);
    expect(clone(w)).toEqual(w);
  });
});
