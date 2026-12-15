/** F2.3 — niveaux 2 et 3 : prix, débit ×2 et ×4, énergie, recherche. */
import { describe, expect, it } from 'vitest';
import type { GameData, MachineState, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld, step } from '../../src/sim/index';
import { clone, handWorld } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());

/** Monde riche, tout recherché, forêt en (1, 1). */
function world(): WorldState {
  const w: WorldState = handWorld({ width: 16, height: 16 }, [{ x: 1, y: 1, k: 1 }]);
  w.depositResources = ['foret'];
  w.gold = 1_000_000;
  w.pieces = { rivet: 1_000 };
  w.research.done = REAL.research.map((r) => r.id);
  return w;
}

function place(w: WorldState, machine: string, x: number, y: number): MachineState {
  expect(applyCommand(w, { type: 'placeMachine', machine, x, y, dir: 1 }, REAL)).toEqual({ ok: true });
  return w.machines[w.machines.length - 1]!;
}

const upgrade = (w: WorldState, x: number, y: number) => applyCommand(w, { type: 'upgradeMachine', x, y }, REAL);
const run = (w: WorldState, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, REAL);
};
/** Alimente tout sans combustible ni câble (règle du mode admin). */
const powerAll = (w: WorldState): void => {
  w.admin = { unlimitedPower: true };
};

describe('niveaux — commande upgradeMachine', () => {
  it('débite le prix du niveau, le mémorise, et plafonne au niveau 3', () => {
    const w = world();
    const m = place(w, 'scierie', 3, 3);
    const [two, three] = REAL.balance.machines.scierie!.levels!;
    let gold = w.gold;
    const paid = m.paid ?? 0;
    expect(upgrade(w, 3, 3)).toEqual({ ok: true });
    expect([m.level, w.gold]).toEqual([2, gold - two!.cost]);
    gold = w.gold;
    expect(upgrade(w, 3, 3)).toEqual({ ok: true });
    expect([m.level, w.gold, m.paid]).toEqual([3, gold - three!.cost, paid + two!.cost + three!.cost]);
    expect(upgrade(w, 3, 3)).toEqual({ ok: false, reason: 'noUpgrade' });
  });

  it('refuse sans effet : case vide, labo, niveau non recherché, or insuffisant', () => {
    const w = world();
    place(w, 'labo', 2, 2);
    place(w, 'scierie', 3, 3);
    expect(upgrade(w, 4, 4)).toEqual({ ok: false, reason: 'empty' });
    expect(upgrade(w, 2, 2)).toEqual({ ok: false, reason: 'noUpgrade' });
    w.research.done = w.research.done.filter((id) => id !== 'niveau-2');
    const before = clone(w);
    expect(upgrade(w, 3, 3)).toEqual({ ok: false, reason: 'locked' });
    expect(w).toEqual(before);
    w.research.done.push('niveau-2');
    w.gold = REAL.balance.machines.scierie!.levels![0]!.cost - 1;
    expect(upgrade(w, 3, 3)).toEqual({ ok: false, reason: 'notEnoughGold' });
    expect(w.machines[1]!.level).toBeUndefined();
  });

  it('chaque niveau coûte plus cher et consomme plus que le précédent', () => {
    for (const bal of Object.values(REAL.balance.machines)) {
      let cost = 0;
      let power = bal.powerKw ?? 0;
      for (const level of bal.levels ?? []) {
        expect(level.cost).toBeGreaterThan(cost);
        expect(level.powerKw).toBeGreaterThan(power);
        cost = level.cost;
        power = level.powerKw;
      }
      if (bal.levels) expect(bal.levels.map((l) => l.speed)).toEqual([2, 4]);
    }
  });
});

describe('niveaux — débit et énergie', () => {
  it.each([[1, 5], [2, 10], [3, 20]])('extracteur niveau %i : %i bois en 10 s', (level, items) => {
    const w = world();
    const m = place(w, 'extracteur', 1, 1);
    for (let l = 1; l < level; l += 1) upgrade(w, 1, 1);
    REAL.balance.machines.extracteur!.bufferCapacity = 100;
    powerAll(w);
    run(w, 200);
    REAL.balance.machines.extracteur!.bufferCapacity = 10;
    expect(m.buffer[0]?.count).toBe(items);
  });

  it.each([[1, 2], [2, 4], [3, 8]])('scierie niveau %i : %i planches en 2 s', (level, planks) => {
    const w = world();
    const m = place(w, 'scierie', 3, 3);
    for (let l = 1; l < level; l += 1) upgrade(w, 3, 3);
    m.recetteId = 'planches';
    m.input = [{ item: 'bois', count: 5 }];
    powerAll(w);
    run(w, 40);
    expect(m.buffer[0]?.count).toBe(planks);
  });

  it('dès le niveau 2, une machine artisanale s’arrête sans énergie', () => {
    const w = world();
    const m = place(w, 'extracteur', 1, 1);
    upgrade(w, 1, 1);
    run(w, 400);
    expect(m.buffer).toEqual([]);
    expect(w.power.demandKw).toBe(REAL.balance.machines.extracteur!.levels![0]!.powerKw);
  });

  it('partie neuve : niveaux verrouillés par l’arbre ; le niveau 2 se cherche aussitôt (ères faites), le 3 après', () => {
    const w = createWorld(REAL, { size: { width: 16, height: 16 } });
    w.gold = 1_000_000;
    expect(applyCommand(w, { type: 'placeMachine', machine: 'labo', x: 0, y: 0, dir: 1 }, REAL).ok).toBe(true);
    expect(applyCommand(w, { type: 'upgradeMachine', x: 0, y: 0 }, REAL).ok).toBe(false);
    expect(applyCommand(w, { type: 'selectResearch', research: 'niveau-3' }, REAL)).toEqual({ ok: false, reason: 'researchLocked' });
    expect(applyCommand(w, { type: 'selectResearch', research: 'niveau-2' }, REAL)).toEqual({ ok: true });
    // Prérequis : seulement des recherches du labo (aucune machine à débloquer).
    for (const id of ['niveau-2', 'niveau-3']) {
      for (const need of REAL.research.find((r) => r.id === id)!.requires) expect(REAL.research.find((r) => r.id === need)!.unlocks).toEqual([]);
    }
  });
});
