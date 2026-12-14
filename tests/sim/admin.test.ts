/** Mode admin : commandes réservées, énergie illimitée, vitesse du runner. */
import { describe, expect, it } from 'vitest';
import { TICK_MS } from '../../src/core/types';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createSimRunner, createWorld, MAX_SPEED, MAX_TICKS_PER_FRAME, step } from '../../src/sim/index';
import { clone } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const size = { width: 16, height: 16 };
const COMMANDS: Command[] = [
  { type: 'adminAddGold', amount: 500 },
  { type: 'adminUnlockResearch' },
  { type: 'adminSetUnlimitedPower', enabled: true },
];

/** Monde admin avec une scierie électrique approvisionnée et un générateur vide. */
function powered(): WorldState {
  const w: WorldState = createWorld(REAL, { size, admin: true, gold: 1_000_000 });
  applyCommand(w, { type: 'adminUnlockResearch' }, REAL);
  for (const [machine, x] of [['machine-a-vapeur', 1], ['scierie-electrique', 5]] as const) {
    expect(applyCommand(w, { type: 'placeMachine', machine, x, y: 1, dir: 1 }, REAL).ok).toBe(true);
  }
  const saw = w.machines[1]!;
  saw.recetteId = 'planches-electriques';
  saw.input = [{ item: 'bois', count: 5 }];
  return w;
}

describe('sim — mode admin', () => {
  it('refuse toute commande admin dans une partie normale, sans aucun effet', () => {
    const w = createWorld(REAL, { size });
    const before = clone(w);
    for (const cmd of COMMANDS) expect(applyCommand(w, cmd, REAL)).toEqual({ ok: false, reason: 'adminDisabled' });
    expect(w).toEqual(before);
    expect('admin' in w).toBe(false);
  });

  it('ajoute de l’or (montant entier positif seulement) et débloque tout', () => {
    const w = createWorld(REAL, { size, admin: true });
    for (const cmd of COMMANDS) expect(applyCommand(w, cmd, REAL)).toEqual({ ok: true });
    expect(w.gold).toBe(REAL.balance.economy.startingGold + 500);
    expect(w.research).toEqual({ done: REAL.research.map((r) => r.id), active: null, progress: {} });
    expect(w.admin).toEqual({ unlimitedPower: true });
    for (const amount of [0, -1, 1.5, Number.NaN]) {
      expect(applyCommand(w, { type: 'adminAddGold', amount }, REAL)).toEqual({ ok: false, reason: 'invalidAmount' });
    }
    expect(w.gold).toBe(REAL.balance.economy.startingGold + 500);
  });

  it('énergie illimitée : la machine électrique tourne sans combustible', () => {
    const w = powered();
    for (let i = 0; i < 40; i += 1) step(w, REAL);
    expect(w.machines[1]!.buffer).toEqual([]);
    applyCommand(w, { type: 'adminSetUnlimitedPower', enabled: true }, REAL);
    w.machines[0]!.input = [{ item: 'bois', count: 3 }];
    for (let i = 0; i < 40; i += 1) step(w, REAL);
    expect(w.machines[1]!.buffer[0]?.count).toBe(4);
    expect(w.machines[0]!.input).toEqual([{ item: 'bois', count: 3 }]);
    expect(w.power.suppliedKw).toBe(w.power.demandKw);
    const copy = clone(w);
    for (let i = 0; i < 100; i += 1) {
      step(w, REAL);
      step(copy, REAL);
    }
    expect(copy).toEqual(w);
  });

  it('vitesse : même pas fixe, plus de ticks, plafond proportionnel', () => {
    const fast = powered();
    const slow = clone(fast);
    const a = createSimRunner(fast, REAL);
    const b = createSimRunner(slow, REAL);
    a.setSpeed(20);
    expect(a.advance(TICK_MS)).toBe(20);
    for (let i = 0; i < 20; i += 1) expect(b.advance(TICK_MS)).toBe(1);
    expect(fast).toEqual(slow);
    expect(a.advance(60_000)).toBe(MAX_TICKS_PER_FRAME * 20);
    expect(a.alpha()).toBeLessThan(1);
    a.setSpeed(MAX_SPEED + 1);
    a.setSpeed(0);
    a.setSpeed(2.5);
    expect(a.advance(TICK_MS)).toBe(20);
    a.setSpeed(1);
    expect(a.advance(60_000)).toBe(MAX_TICKS_PER_FRAME);
  });
});

describe('sim — mode admin : commandes clients', () => {
  it('propose une commande sans comptoir, puis l’honore et verse la prime', () => {
    const w = createWorld(REAL, { size, admin: true });
    step(w, REAL); // première cotation du marché
    expect(applyCommand(w, { type: 'adminOrder', action: 'complete' }, REAL)).toEqual({ ok: false, reason: 'noOrder' });
    expect(applyCommand(w, { type: 'adminOrder', action: 'offer' }, REAL)).toEqual({ ok: true });
    const reward = w.orders!.offers[0]!.reward;
    const gold = w.gold;
    expect(applyCommand(w, { type: 'adminOrder', action: 'complete' }, REAL)).toEqual({ ok: true });
    expect(w.gold).toBe(gold + reward);
    expect(w.orders).toMatchObject({ offers: [], active: null, completed: 1, streak: 1 });
  });

  it('refuse hors mode admin', () => {
    const w = createWorld(REAL, { size });
    expect(applyCommand(w, { type: 'adminOrder', action: 'offer' }, REAL)).toEqual({ ok: false, reason: 'adminDisabled' });
    expect(w.orders).toBeUndefined();
  });
});
