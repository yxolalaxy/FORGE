/** Tout se paie en or : prix, remboursement, capital de départ, aucun blocage. */
import { describe, expect, it } from 'vitest';
import { NEW_GAME_GRID_SIZE, TILE_EMPTY } from '../../src/core/types';
import type { GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld, isMachineLocked, machinePrice, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { clone, handWorld, lineCells } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const cost = (id: string): number => REAL.balance.machines[id]!.cost!;
const START = REAL.balance.economy.startingGold;

/** Monde 16×8 : forêt sur la ligne 1. */
function world(gold: number): WorldState {
  const w: WorldState = handWorld({ width: 16, height: 8 }, Array.from({ length: 16 }, (_, x) => ({ x, y: 1, k: 1 })));
  w.depositResources = ['foret'];
  w.gold = gold;
  w.pieces = { rivet: 1_000 };
  return w;
}

const place = (w: WorldState, machine: string, x: number, y: number) =>
  applyCommand(w, { type: 'placeMachine', machine, x, y, dir: 1 }, REAL);
const remove = (w: WorldState, x: number, y: number) => applyCommand(w, { type: 'removeTile', x, y }, REAL);

/** Extracteur en (0, 1) → tapis → comptoir en (4, 1), puis `ticks` pas. */
function produceAndSell(w: WorldState, ticks: number): void {
  expect(place(w, 'extracteur', 0, 1).ok).toBe(true);
  expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(1, 1, 1, 3) }, REAL).ok).toBe(true);
  expect(place(w, 'comptoir', 4, 1).ok).toBe(true);
  for (let i = 0; i < ticks; i += 1) step(w, REAL);
}

describe('or — prix et remboursement', () => {
  it('chaque machine a un prix dans les données ; le comptoir est gratuit et libre dès le début', () => {
    for (const m of REAL.machines) expect(REAL.balance.machines[m.id]!.cost, m.id).toBeGreaterThanOrEqual(0);
    expect(cost('comptoir')).toBe(0);
    expect(isMachineLocked(world(0), REAL, 'comptoir')).toBe(false);
  });

  it('poser débite le prix ; démolir rend la moitié de ce qui a été payé, niveaux compris', () => {
    const w = world(100_000);
    w.research.done = REAL.research.map((r) => r.id);
    expect(place(w, 'scierie', 3, 3).ok).toBe(true);
    expect([w.gold, w.machines[0]!.paid]).toEqual([100_000 - cost('scierie'), cost('scierie')]);
    applyCommand(w, { type: 'upgradeMachine', x: 3, y: 3 }, REAL);
    const paid = cost('scierie') + REAL.balance.machines.scierie!.levels![0]!.cost;
    expect(remove(w, 3, 3).ok).toBe(true);
    expect(w.gold).toBe(100_000 - paid + Math.floor(paid / 2));
  });

  it('refuse sans effet quand l’or manque ; les tapis restent gratuits', () => {
    const w = world(cost('labo') - 1);
    const before = clone(w);
    expect(place(w, 'labo', 3, 3)).toEqual({ ok: false, reason: 'notEnoughGold' });
    expect(w).toEqual(before);
    expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(0, 5, 1, 8) }, REAL).ok).toBe(true);
    expect(w.gold).toBe(cost('labo') - 1);
  });
});

describe('or — aucun blocage', () => {
  it('partie neuve : le capital paie une première chaîne de vente et un labo', () => {
    const w = createWorld(REAL, { size: NEW_GAME_GRID_SIZE, natural: true });
    expect(w.gold).toBe(START);
    expect(START).toBeGreaterThanOrEqual(2 * cost('extracteur') + cost('labo') + cost('scierie') + cost('comptoir'));
  });

  it('à 0 or sans production : extracteur de secours offert, puis les ventes rapportent', () => {
    const w = world(0);
    expect(machinePrice(w, REAL, 'extracteur')).toBe(0);
    produceAndSell(w, 600);
    expect(w.machines[0]!.paid).toBeUndefined();
    expect(w.gold).toBeGreaterThan(0);
  });

  it('un seul extracteur de secours, et il ne rapporte rien à la démolition', () => {
    const w = world(0);
    expect(place(w, 'extracteur', 0, 1).ok).toBe(true);
    expect(place(w, 'extracteur', 2, 1)).toEqual({ ok: false, reason: 'notEnoughGold' });
    expect(remove(w, 0, 1).ok).toBe(true);
    expect([w.gold, w.tiles[16]]).toEqual([0, TILE_EMPTY]);
    expect(place(w, 'extracteur', 2, 1).ok).toBe(true);
  });

  it('un extracteur amélioré (qui exige de l’énergie) ne compte pas comme production', () => {
    const w = world(100_000);
    w.research.done = REAL.research.map((r) => r.id);
    place(w, 'extracteur', 0, 1);
    applyCommand(w, { type: 'upgradeMachine', x: 0, y: 1 }, REAL);
    w.gold = 0;
    expect(place(w, 'extracteur', 2, 1).ok).toBe(true);
  });
});

describe('or — sauvegardes d’avant l’or payant', () => {
  it('se chargent, reçoivent le capital une seule fois, sans remboursement des machines déjà là', () => {
    const w = world(0);
    w.research.done = ['scierie', 'four', 'terre-cuite', 'usine', 'commerce'];
    place(w, 'extracteur', 0, 1);
    delete w.grantedStartingGold;
    w.gold = 7;
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(loaded.research.done).toContain('commerce');
    expect(applyCommand(loaded, { type: 'claimStartingGold' }, REAL)).toEqual({ ok: true });
    expect(applyCommand(loaded, { type: 'claimStartingGold' }, REAL)).toEqual({ ok: false, reason: 'alreadyGranted' });
    expect(loaded.gold).toBe(7 + START);
    remove(loaded, 0, 1);
    expect(loaded.gold).toBe(7 + START);
  });

  it('une partie neuve ne peut pas réclamer le capital', () => {
    const w = createWorld(REAL, { size: { width: 8, height: 8 } });
    expect(applyCommand(w, { type: 'claimStartingGold' }, REAL)).toEqual({ ok: false, reason: 'alreadyGranted' });
  });
});
