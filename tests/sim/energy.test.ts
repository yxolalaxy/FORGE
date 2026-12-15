/**
 * F2.2 — énergie : générateur à combustible, réseau de câbles, machines
 * électriques ralenties en sous-production ; machines artisanales gratuites.
 */
import { describe, expect, it } from 'vitest';
import { POWER_SCALE } from '../../src/core/types';
import type { GameData, GameDataFiles, MachineState, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld, fuelEnergy, isMachineLocked, step } from '../../src/sim/index';
import { clone, fixtureData, fixtureFiles, handWorld, lineCells, MACHINE, wireAll } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const GEN = 'dynamo';
const DRILL = 'foreuse-e';
/** Énergie d'un verre : 2 s × 20 ticks × 10 kW. */
const VERRE_ENERGY = 400;

/** Fixture : générateur 10 kW (verre = combustible de 2 s), foreuse électrique 10 kW à 120 fer/min. */
function energyData(): GameData {
  const d = fixtureData();
  d.machines.push(
    { id: GEN, name: 'Dynamo', era: 'test', kind: 'generator' },
    { id: DRILL, name: 'Foreuse électrique', era: 'test', kind: 'extractor', extracts: ['minerai'] },
  );
  d.balance.machines[GEN] = { bufferCapacity: 0, outputKw: 10, inputCapacity: 3 };
  d.balance.machines[DRILL] = { ratePerMin: 120, bufferCapacity: 1000, powerKw: 10 };
  d.balance.energy = { fuels: { verre: 2 } };
  return d;
}

/** Monde 8×8 : minerai sur toute la ligne 0. */
function world(): WorldState {
  return wireAll(handWorld({ width: 8, height: 8 }, Array.from({ length: 8 }, (_, x) => ({ x, y: 0, k: 1 }))));
}

function place(w: WorldState, d: GameData, machine: string, x: number, y: number, dir: 0 | 1 | 2 | 3 = 2): MachineState {
  expect(applyCommand(w, { type: 'placeMachine', machine, x, y, dir }, d)).toEqual({ ok: true });
  return w.machines[w.machines.length - 1]!;
}

const produced = (m: MachineState): number => m.buffer.reduce((s, b) => s + b.count, 0);
const run = (w: WorldState, d: GameData, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, d);
};

describe('energy — données (F2.2)', () => {
  it('énergie d’un combustible = burnS · TICK_RATE · outputKw', () => {
    const d = energyData();
    expect(fuelEnergy(d, d.balance.machines[GEN]!, 'verre')).toBe(VERRE_ENERGY);
    expect(fuelEnergy(d, d.balance.machines[GEN]!, 'fer')).toBe(0);
  });

  it.each<[string, (f: Record<string, any>) => void, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['fichier absent', (f) => delete f.energyBalance, /energy\.json/],
    ['combustible inconnu', (f) => (f.energyBalance.fuels.bois = 3), /« bois »/],
    ['durée non multiple d’un tick', (f) => (f.energyBalance.fuels.verre = 0.01), /burnS/],
    ['générateur sans combustible', (f) => {
      f.machines.push({ id: GEN, name: 'D', era: 'test', kind: 'generator' });
      f.machineBalance[GEN] = { outputKw: 10, inputCapacity: 2 };
    }, /aucun combustible/],
    ['générateur sans puissance', (f) => {
      f.energyBalance.fuels.verre = 2;
      f.machines.push({ id: GEN, name: 'D', era: 'test', kind: 'generator' });
      f.machineBalance[GEN] = { inputCapacity: 2 };
    }, /outputKw/],
    ['powerKw nul', (f) => (f.machineBalance[MACHINE].powerKw = 0), /powerKw/],
    ['outputKw hors générateur', (f) => (f.machineBalance[MACHINE].outputKw = 5), /outputKw réservé/],
  ])('refuse : %s', (_name, mutate, msg) => {
    const f = fixtureFiles() as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    f.energyBalance = { fuels: {} };
    mutate(f);
    expect(() => buildGameData(f as unknown as GameDataFiles)).toThrow(msg);
  });

  it('vraies données : générateur et machines électriques débloqués à la suite des recherches existantes', () => {
    const d = buildGameData(realFiles());
    const ids = d.research.map((r) => r.id);
    expect(ids.slice(0, 5)).toEqual(['scierie', 'four', 'terre-cuite', 'usine', 'commerce']);
    const w = createWorld(d, { size: { width: 16, height: 16 } });
    w.research.done = ids.slice(0, 5);
    for (const m of ['machine-a-vapeur', 'extracteur-electrique', 'scierie-electrique']) {
      expect(isMachineLocked(w, d, m)).toBe(true);
    }
    w.research.done = ids;
    for (const m of ['machine-a-vapeur', 'extracteur-electrique', 'scierie-electrique']) {
      expect(isMachineLocked(w, d, m)).toBe(false);
    }
    // Plus rapides que les versions artisanales ; seules les nouvelles consomment.
    const bal = d.balance.machines;
    expect(bal['extracteur-electrique']!.ratePerMin).toBeGreaterThan(bal.extracteur!.ratePerMin!);
    const dur = (machine: string): number => d.recipes.find((r) => r.machine === machine && r.outputs[0]?.item === 'planche')!.durationS;
    expect(dur('scierie-electrique')).toBeLessThan(dur('scierie'));
    for (const id of ['extracteur', 'scierie', 'four', 'usine', 'labo', 'comptoir']) expect(bal[id]!.powerKw).toBeUndefined();
    expect(Object.keys(d.balance.energy.fuels).sort()).toEqual(['bois', 'charbon-de-bois', 'coke', 'houille', 'tourbe']);
  });
});

describe('energy — simulation (F2.2)', () => {
  it('les machines artisanales tournent sans aucun générateur', () => {
    const d = energyData();
    const w = world();
    const m = place(w, d, MACHINE, 1, 0);
    run(w, d, 100);
    expect(produced(m)).toBe(3); // tampon de la fixture plein, comme avant F2.2
    expect(w.power).toEqual({ capacityKw: 0, demandKw: 0, suppliedKw: 0 });
  });

  it('une machine électrique sans énergie ne produit rien, mais sa demande est affichée', () => {
    const d = energyData();
    const w = world();
    const m = place(w, d, DRILL, 1, 0);
    run(w, d, 200);
    expect(produced(m)).toBe(0);
    expect(w.power).toEqual({ capacityKw: 0, demandKw: 10, suppliedKw: 0 });
  });

  it('combustion : un verre fait tourner la foreuse 40 ticks à pleine charge, puis plus rien', () => {
    const d = energyData();
    const w = world();
    const g = place(w, d, GEN, 1, 2);
    g.input = [{ item: 'verre', count: 1 }];
    const m = place(w, d, DRILL, 1, 0);
    run(w, d, 40);
    expect(g.input).toEqual([]);
    expect(g.progress).toBe(0);
    expect(produced(m)).toBe(4); // 120/min = 1 objet / 10 ticks
    run(w, d, 100);
    expect(produced(m)).toBe(4);
    expect(w.power.capacityKw).toBe(0);
  });

  it('aucun combustible brûlé sans demande', () => {
    const d = energyData();
    const w = world();
    const g = place(w, d, GEN, 1, 2);
    g.input = [{ item: 'verre', count: 3 }];
    run(w, d, 1000);
    expect(g.input).toEqual([{ item: 'verre', count: 3 }]);
    expect(g.progress).toBe(0);
    expect(w.power).toEqual({ capacityKw: 10, demandKw: 0, suppliedKw: 0 });
    // Foreuse au tampon plein : plus de demande, plus de combustion.
    d.balance.machines[DRILL]!.bufferCapacity = 2;
    const m = place(w, d, DRILL, 1, 0);
    run(w, d, 1000);
    expect(produced(m)).toBe(2);
    expect(w.power.demandKw).toBe(0);
    const left = g.input.reduce((s, b) => s + b.count, 0) * VERRE_ENERGY + g.progress;
    expect(left).toBe(3 * VERRE_ENERGY - 10 * 20); // 2 objets = 20 ticks de travail à 10 kW
  });

  it('charge partielle : la moitié de la demande fait durer le combustible deux fois plus', () => {
    const d = energyData();
    d.balance.machines[DRILL]!.powerKw = 5;
    const w = world();
    const g = place(w, d, GEN, 1, 2);
    g.input = [{ item: 'verre', count: 1 }];
    const m = place(w, d, DRILL, 1, 0);
    run(w, d, 79);
    expect(g.progress).toBeGreaterThan(0);
    run(w, d, 1);
    expect(g.progress).toBe(0);
    expect(produced(m)).toBe(8);
  });

  it('sous-production : les machines ralentissent en proportion (½ → moitié du débit)', () => {
    const d = energyData();
    const w = world();
    const g = place(w, d, GEN, 1, 2);
    g.progress = 1_000_000; // réserve ample
    const a = place(w, d, DRILL, 1, 0);
    const b = place(w, d, DRILL, 3, 0);
    run(w, d, 400);
    expect(w.power).toEqual({ capacityKw: 10, demandKw: 20, suppliedKw: 10 });
    expect(produced(a)).toBe(20); // 400 ticks à ½ = 200 ticks de travail = 20 objets
    expect(produced(b)).toBe(20);
    expect(g.progress).toBe(1_000_000 - 400 * 10);
    // Un tiers : q = ⌊10 · 1024 / 30⌋.
    const c = place(w, d, DRILL, 5, 0);
    const before = [a, b, c].map(produced);
    run(w, d, 3 * POWER_SCALE);
    const q = Math.floor((10 * POWER_SCALE) / 30);
    for (const [i, m] of [a, b, c].entries()) {
      const worked = Math.floor((3 * POWER_SCALE * q) / POWER_SCALE);
      expect(Math.abs(produced(m) - before[i]! - worked / 10)).toBeLessThanOrEqual(1);
    }
  });

  it('indépendant de l’ordre des machines', () => {
    const d = energyData();
    const build = (order: number[]): Record<number, number> => {
      const w = world();
      const g = place(w, d, GEN, 0, 4);
      g.progress = 1_000_000;
      for (const x of order) place(w, d, DRILL, x, 0);
      run(w, d, 777);
      return Object.fromEntries(w.machines.filter((m) => m.machine === DRILL).map((m) => [m.x, produced(m)]));
    };
    expect(build([1, 3, 5])).toEqual(build([5, 1, 3]));
  });

  it('générateur nourri par tapis : n’accepte que les combustibles, dans la limite de son entrée', () => {
    const d = energyData();
    d.balance.energy = { fuels: { fer: 2 } };
    const w = world();
    // Foreuse artisanale (fer) → tapis → générateur.
    place(w, d, MACHINE, 0, 0, 2);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(0, 1, 2, 3) }, d).ok).toBe(true);
    const g = place(w, d, GEN, 0, 4, 1);
    run(w, d, 600);
    expect(g.input).toEqual([{ item: 'fer', count: 3 }]); // inputCapacity 3, rien ne brûle sans demande
    d.balance.energy = { fuels: { verre: 2 } };
    g.input = [];
    run(w, d, 200);
    expect(g.input).toEqual([]); // le fer n'est plus un combustible : refusé
  });

  it('déterministe : une partie clonée en cours de route évolue à l’identique', () => {
    const d = energyData();
    const w = world();
    const g = place(w, d, GEN, 1, 2);
    g.input = [{ item: 'verre', count: 3 }];
    place(w, d, DRILL, 1, 0);
    place(w, d, DRILL, 4, 0);
    run(w, d, 57);
    const copy = clone(w);
    run(w, d, 300);
    run(copy, d, 300);
    expect(copy).toEqual(w);
  });

  it('vraies données : scierie électrique deux fois plus rapide que l’artisanale quand l’énergie suffit', () => {
    const d = buildGameData(realFiles());
    const w = createWorld(d, { size: { width: 16, height: 16 } });
    w.research.done = d.research.map((r) => r.id);
    w.gold = 1_000_000;
    wireAll(w);
    const g = place(w, d, 'machine-a-vapeur', 1, 1);
    g.progress = 1_000_000;
    const e = place(w, d, 'scierie-electrique', 5, 5);
    const a = place(w, d, 'scierie', 9, 9);
    for (const m of [e, a]) {
      m.recetteId = m.machine === 'scierie' ? 'planches' : 'planches-electriques';
      m.input = [{ item: 'bois', count: 5 }];
    }
    run(w, d, 40); // 2 s : 1 cycle artisanal, 2 cycles électriques
    expect(produced(a)).toBe(2);
    expect(produced(e)).toBe(4);
    expect(w.power.demandKw).toBe(d.balance.machines['scierie-electrique']!.powerKw);
  });
});
