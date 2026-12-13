/**
 * F1.3 — machines à recette : validation des recettes, pose, durée exacte d'un
 * cycle, blocage sur sortie pleine, entrée depuis un tapis, chaîne complète.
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
import { BELT_UNITS_PER_TILE, TILE_MACHINE, TICKS_PER_MINUTE } from '../../src/core/types';
import type { GameData, GameDataFiles, MachineBalance, MachineState, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, checkBelts, step } from '../../src/sim/index';
import { beltItemCount, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { clone, fixtureData, fixtureFiles, handWorld, lineCells, MACHINE } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const U = BELT_UNITS_PER_TILE;
const ATELIER = 'atelier';

/** Fixture + une machine à recette « atelier » : 1 fer → 2 clous (1 s), 2 verres → 1 vitre (0,5 s). */
function crafterData(bal: Partial<MachineBalance> = {}): GameData {
  const d = fixtureData();
  d.items.push({ id: 'clou', name: 'Clou', era: 'test' }, { id: 'vitre', name: 'Vitre', era: 'test' });
  d.machines.push({ id: ATELIER, name: 'Atelier', era: 'test', kind: 'crafter' });
  d.recipes.push(
    { id: 'clous', machine: ATELIER, inputs: [{ item: 'fer', count: 1 }], outputs: [{ item: 'clou', count: 2 }], durationS: 1 },
    { id: 'vitres', machine: ATELIER, inputs: [{ item: 'verre', count: 2 }], outputs: [{ item: 'vitre', count: 1 }], durationS: 0.5 },
  );
  d.balance.machines[ATELIER] = { bufferCapacity: 4, inputCapacity: 3, ...bal };
  return d;
}

/** Fichiers bruts équivalents (pour buildGameData). */
function crafterFiles(): Record<string, any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const f = fixtureFiles() as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  f.items.push({ id: 'clou', name: 'Clou', era: 'test' }, { id: 'vitre', name: 'Vitre', era: 'test' });
  f.machines.push({ id: ATELIER, name: 'Atelier', era: 'test', kind: 'crafter' });
  f.recipes = [
    { id: 'clous', machine: ATELIER, inputs: [{ item: 'fer', count: 1 }], outputs: [{ item: 'clou', count: 2 }], durationS: 1 },
  ];
  f.machineBalance[ATELIER] = { bufferCapacity: 4, inputCapacity: 3 };
  f.marketBalance.rawValues.vitre = 40; // F2.1 : tout objet a une valeur
  return f;
}

function expectRejected(mutate: (f: Record<string, any>) => void, msg: RegExp): void { // eslint-disable-line @typescript-eslint/no-explicit-any
  const f = crafterFiles();
  mutate(f);
  expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(msg);
}

const REAL_FILES = (): GameDataFiles =>
  realFiles();

function placeCrafter(w: WorldState, data: GameData, x: number, y: number, dir: 0 | 1 | 2 | 3, machine = ATELIER): MachineState {
  expect(applyCommand(w, { type: 'placeMachine', machine, x, y, dir }, data)).toEqual({ ok: true });
  return w.machines[w.machines.length - 1]!;
}

function run(w: WorldState, data: GameData, ticks: number): void {
  for (let t = 0; t < ticks; t += 1) step(w, data);
}

const count = (buf: MachineState['buffer'], item: string): number => buf.find((s) => s.item === item)?.count ?? 0;

describe('data — recettes (F1.3)', () => {
  it('les vrais fichiers : scierie, four, établi et usine, ère 1 (+ scierie électrique F2.2) et âge du fer', () => {
    const d = buildGameData(REAL_FILES());
    expect(d.machines.filter((m) => m.kind === 'crafter').map((m) => m.id)).toEqual(['scierie', 'four', 'etabli', 'usine', 'scierie-electrique', 'haut-fourneau', 'atelier', 'forge']);
    expect(d.recipes.map((r) => r.id)).toEqual(['planches', 'charbon-de-bois', 'briques', 'cagettes', 'planches-electriques', 'haches', 'pioches-fer', 'fonte', 'cuivre', 'engrenages', 'fil-cuivre', 'clous', 'acier']);
    for (const r of d.recipes) for (const s of [...r.inputs, ...r.outputs]) {
      expect(d.items.some((i) => i.id === s.item && i.color !== undefined && (i.discovery?.length ?? 0) >= 3)).toBe(true);
    }
  });

  it('la fixture à recette est valide', () => {
    expect(() => buildGameData(crafterFiles() as unknown as GameDataFiles)).not.toThrow();
  });

  it.each([
    ['machine inconnue', (f: Record<string, any>) => { f.recipes[0].machine = 'nope'; }, /machine/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['recette sur un extracteur', (f: Record<string, any>) => { f.recipes[0].machine = MACHINE; }, /machine à recette/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['objet inconnu', (f: Record<string, any>) => { f.recipes[0].inputs[0].item = 'or'; }, /objet/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['intrants vides', (f: Record<string, any>) => { f.recipes[0].inputs = []; }, /inputs/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['count 0', (f: Record<string, any>) => { f.recipes[0].outputs[0].count = 0; }, /count/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['objet en double', (f: Record<string, any>) => { f.recipes[0].inputs.push({ item: 'fer', count: 1 }); }, /plusieurs fois/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['durée 0', (f: Record<string, any>) => { f.recipes[0].durationS = 0; }, /durationS/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['durée 11 s', (f: Record<string, any>) => { f.recipes[0].durationS = 11; }, /durationS/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['durée hors tick', (f: Record<string, any>) => { f.recipes[0].durationS = 0.07; }, /durationS/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['inputCapacity absente', (f: Record<string, any>) => { delete f.machineBalance[ATELIER].inputCapacity; }, /inputCapacity/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['ratePerMin sur une machine à recette', (f: Record<string, any>) => { f.machineBalance[ATELIER].ratePerMin = 10; }, /ratePerMin/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['inputCapacity sur un extracteur', (f: Record<string, any>) => { f.machineBalance[MACHINE].inputCapacity = 3; }, /inputCapacity/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['inputCapacity trop petite', (f: Record<string, any>) => { f.recipes[0].inputs[0].count = 4; }, /inputCapacity/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['bufferCapacity trop petite', (f: Record<string, any>) => { f.recipes[0].outputs[0].count = 5; }, /bufferCapacity/], // eslint-disable-line @typescript-eslint/no-explicit-any
    ['extracts sur une machine à recette', (f: Record<string, any>) => { f.machines[1].extracts = ['minerai']; }, /extracts/], // eslint-disable-line @typescript-eslint/no-explicit-any
  ])('refus : %s', (_l, mutate, msg) => {
    expectRejected(mutate, msg);
  });
});

describe('sim — pose d’une machine à recette', () => {
  it('acceptée sur une case vide sans gisement, entrée vide, non calée', () => {
    const d = crafterData();
    const w = handWorld();
    const m = placeCrafter(w, d, 2, 2, 1);
    expect(w.tiles[2 * 8 + 2]).toBe(TILE_MACHINE);
    expect(m).toMatchObject({ machine: ATELIER, progress: 0, buffer: [], input: [], recipe: null });
  });

  it('acceptée aussi sur un gisement ; refusée sur une case occupée', () => {
    const d = crafterData();
    const w = handWorld(undefined, [{ x: 1, y: 1, k: 1 }]);
    placeCrafter(w, d, 1, 1, 0);
    expect(applyCommand(w, { type: 'placeMachine', machine: ATELIER, x: 1, y: 1, dir: 0 }, d)).toEqual({ ok: false, reason: 'occupied' });
  });
});

describe('sim — cycle de fabrication', () => {
  it('durée exacte : 1 s = 20 ticks par cycle', () => {
    const d = crafterData({ bufferCapacity: 100 });
    const w = handWorld();
    const m = placeCrafter(w, d, 2, 2, 1);
    m.input = [{ item: 'fer', count: 3 }];
    m.recipe = 'clous';
    run(w, d, 19);
    expect(m.buffer).toEqual([]);
    expect(m.input).toEqual([{ item: 'fer', count: 2 }]); // consommé au démarrage
    run(w, d, 1);
    expect(m.buffer).toEqual([{ item: 'clou', count: 2 }]);
    run(w, d, 40);
    expect(m.buffer).toEqual([{ item: 'clou', count: 6 }]);
    // Plus d'intrants : repos, recette libérée.
    expect(m).toMatchObject({ progress: 0, input: [], recipe: null });
  });

  it('débit continu : 60 cycles d’1 s en 1 200 ticks', () => {
    const d = crafterData({ bufferCapacity: 1000, inputCapacity: 100 });
    const w = handWorld();
    const m = placeCrafter(w, d, 2, 2, 1);
    m.input = [{ item: 'fer', count: 70 }];
    m.recipe = 'clous';
    run(w, d, TICKS_PER_MINUTE);
    expect(count(m.buffer, 'clou')).toBe(120);
  });

  it('sortie pleine : la machine attend, sans consommer davantage', () => {
    const d = crafterData();
    const w = handWorld();
    const m = placeCrafter(w, d, 2, 2, 1);
    m.input = [{ item: 'fer', count: 3 }];
    m.recipe = 'clous';
    run(w, d, 1000);
    expect(m.buffer).toEqual([{ item: 'clou', count: 4 }]);
    expect(m.progress).toBe(20);
    expect(m.input).toEqual([]);
    expect(m.recipe).toBe('clous');
  });

  it('intrants incomplets : ne démarre pas', () => {
    const d = crafterData();
    const w = handWorld();
    const m = placeCrafter(w, d, 2, 2, 1);
    m.input = [{ item: 'verre', count: 1 }];
    m.recipe = 'vitres';
    run(w, d, 100);
    expect(m).toMatchObject({ progress: 0, buffer: [], input: [{ item: 'verre', count: 1 }] });
  });
});

describe('sim — entrée depuis un tapis', () => {
  /** Tapis (0..2, 1) vers l'est → atelier (3, 1) sortie est. */
  function feedWorld(d: GameData): { w: WorldState; m: MachineState; seg: number } {
    const w = handWorld({ width: 8, height: 3 });
    const m = placeCrafter(w, d, 3, 1, 1);
    placeLine(w, lineCells(0, 1, 1, 3), d);
    return { w, m, seg: segmentOf(w, 0, 1) };
  }

  it('l’objet de tête entre et cale la machine sur la 1re recette qui le consomme', () => {
    const d = crafterData();
    const { w, m, seg } = feedWorld(d);
    injectItems(w, seg, ['verre'], [3 * U]);
    run(w, d, 1);
    expect(beltItemCount(w)).toBe(0);
    expect(m.input).toEqual([{ item: 'verre', count: 1 }]);
    expect(m.recipe).toBe('vitres');
    expect(checkBelts(w)).toEqual([]);
  });

  it('objet refusé par la recette calée : il reste en tête', () => {
    const d = crafterData();
    const { w, m, seg } = feedWorld(d);
    m.input = [{ item: 'verre', count: 1 }];
    m.recipe = 'vitres';
    injectItems(w, seg, ['fer'], [3 * U]);
    run(w, d, 50);
    expect(w.belts[seg]!.items).toEqual(['fer']);
    expect(m.input).toEqual([{ item: 'verre', count: 1 }]);
  });

  it('objet qu’aucune recette ne consomme : refusé', () => {
    const d = crafterData();
    const { w, m, seg } = feedWorld(d);
    injectItems(w, seg, ['clou'], [3 * U]);
    run(w, d, 10);
    expect(w.belts[seg]!.items).toEqual(['clou']);
    expect(m.recipe).toBeNull();
  });

  it('pile d’entrée plafonnée à inputCapacity', () => {
    const d = crafterData({ inputCapacity: 2 });
    const { w, m, seg } = feedWorld(d);
    injectItems(w, seg, ['verre', 'verre', 'verre', 'verre'], [3 * U, 2 * U, U, 0]);
    run(w, d, 200);
    // 2 verres entrent, la vitre démarre, 2 autres entrent ; sortie pas pleine.
    expect(count(m.buffer, 'vitre') + count(m.input, 'verre')).toBeGreaterThan(0);
    for (const s of m.input) expect(s.count).toBeLessThanOrEqual(2);
    expect(count(m.buffer, 'vitre')).toBe(2);
    expect(checkBelts(w)).toEqual([]);
  });

  it('un tapis posé sur la case de sortie et tourné vers la machine ne la nourrit pas', () => {
    const d = crafterData();
    const w = handWorld({ width: 8, height: 3 });
    const m = placeCrafter(w, d, 3, 1, 1); // sortie en (4, 1)
    placeLine(w, lineCells(5, 1, 3, 2), d); // (5,1) et (4,1) vers l'ouest
    // (4,1) reçoit aussi la sortie de la machine : il commence son propre segment.
    injectItems(w, segmentOf(w, 4, 1), ['fer'], [U]);
    run(w, d, 20);
    expect(m.input).toEqual([]);
    expect(beltItemCount(w)).toBe(1);
  });

  it('un extracteur ne prend rien depuis un tapis', () => {
    const d = crafterData();
    const w = handWorld({ width: 8, height: 3 }, [{ x: 3, y: 1, k: 1 }]);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 3, y: 1, dir: 0 }, d)).toEqual({ ok: true });
    placeLine(w, lineCells(0, 1, 1, 3), d);
    injectItems(w, segmentOf(w, 0, 1), ['fer'], [3 * U]);
    run(w, d, 5);
    expect(w.belts[segmentOf(w, 0, 1)]!.items).toEqual(['fer']);
  });
});

describe('sim — chaîne extracteur → tapis → machine → tapis', () => {
  it('fixture : chaque fer extrait devient 2 clous sur le tapis de sortie', () => {
    const d = crafterData();
    // Tapis de sortie de 35 cases : 140 places, il ne sature pas en 1 minute.
    const w = handWorld({ width: 40, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 }, d)).toEqual({ ok: true });
    placeLine(w, lineCells(1, 1, 1, 3), d);
    const m = placeCrafter(w, d, 4, 1, 1);
    placeLine(w, lineCells(5, 1, 1, 35), d);
    run(w, d, TICKS_PER_MINUTE);
    const out = w.belts[segmentOf(w, 5, 1)]!;
    // 60 fers/min, 1 s par cycle : la machine suit ; quelques objets en transit.
    expect(out.items.every((i) => i === 'clou')).toBe(true);
    const made = out.items.length + count(m.buffer, 'clou');
    expect(made).toBeGreaterThanOrEqual(2 * 55);
    expect(made % 2).toBe(0);
    expect(checkBelts(w)).toEqual([]);
  });

  it('vraies données : forêt → scierie → planches ; déterministe après clonage', () => {
    const d = buildGameData(REAL_FILES());
    const w = handWorld({ width: 12, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
    w.depositResources = ['foret'];
    w.research.done = d.research.map((r) => r.id); // scierie débloquée
    w.gold = 1_000_000;
    expect(applyCommand(w, { type: 'placeMachine', machine: 'extracteur', x: 0, y: 1, dir: 1 }, d)).toEqual({ ok: true });
    placeLine(w, lineCells(1, 1, 1, 3), d);
    placeCrafter(w, d, 4, 1, 1, 'scierie');
    placeLine(w, lineCells(5, 1, 1, 7), d);
    run(w, d, 600);
    const copy = clone(w);
    run(w, d, 600);
    run(copy, d, 600);
    expect(copy).toEqual(w);
    expect(w.belts[segmentOf(w, 5, 1)]!.items.filter((i) => i === 'planche').length).toBeGreaterThan(0);
  });
});
