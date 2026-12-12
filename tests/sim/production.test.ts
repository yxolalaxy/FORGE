/**
 * Production des extracteurs : débit exact en entiers, tampon borné,
 * reprise après vidage, revision inchangée, forme canonique du tampon.
 */
import { describe, expect, it } from 'vitest';
import { TICKS_PER_MINUTE, TILE_MACHINE } from '../../src/core/types';
import type { GameData, MachineState, WorldState } from '../../src/core/types';
import { applyCommand, step } from '../../src/sim/index';
import { clone, DATA, fixtureData, handWorld, MACHINE } from '../fixtures/gameData';

const total = (m: MachineState | undefined): number => (m?.buffer ?? []).reduce((s, b) => s + b.count, 0);

/** Monde 4×2 avec minerai en (0,0) et (1,0), sable en (2,0) ; un extracteur en (0,0). */
function setup(data: GameData): WorldState {
  const w = handWorld({ width: 4, height: 2 }, [
    { x: 0, y: 0, k: 1 },
    { x: 1, y: 0, k: 1 },
    { x: 2, y: 0, k: 2 },
  ]);
  expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 0, dir: 1 }, data)).toEqual({ ok: true });
  return w;
}

function run(w: WorldState, data: GameData, n: number): void {
  for (let i = 0; i < n; i++) step(w, data);
}

describe('sim/world — production des extracteurs', () => {
  it('r = 60, cap ≥ 60 : exactement 60 objets en 1 200 ticks', () => {
    const data = fixtureData({ ratePerMin: 60, bufferCapacity: 1000 });
    const w = setup(data);
    run(w, data, TICKS_PER_MINUTE);
    expect(w.machines[0]?.buffer).toEqual([{ item: 'fer', count: 60 }]);
    expect(w.machines[0]?.progress).toBe(0);
    expect(w.tick).toBe(1200);
  });

  it('r = 60 : premier objet au tick 20 exactement (pas avant)', () => {
    const data = fixtureData({ ratePerMin: 60, bufferCapacity: 1000 });
    const w = setup(data);
    run(w, data, 19);
    expect(total(w.machines[0])).toBe(0);
    run(w, data, 1);
    expect(total(w.machines[0])).toBe(1);
  });

  it.each([7, 1, 13, 30, 599, 1199, 1200])('r = %s (cap énorme) : exactement r objets en 1 200 ticks, et 2r en 2 400', (r) => {
    const data = fixtureData({ ratePerMin: r, bufferCapacity: 100_000 });
    const w = setup(data);
    run(w, data, TICKS_PER_MINUTE);
    expect(total(w.machines[0])).toBe(r);
    expect(w.machines[0]?.progress).toBe(0);
    run(w, data, TICKS_PER_MINUTE);
    expect(total(w.machines[0])).toBe(2 * r);
  });

  it('r = 7 : production cumulée = floor(7·t / 1200) à chaque tick', () => {
    const data = fixtureData({ ratePerMin: 7, bufferCapacity: 1000 });
    const w = setup(data);
    for (let t = 1; t <= 1200; t++) {
      step(w, data);
      expect(total(w.machines[0])).toBe(Math.floor((7 * t) / 1200));
      expect(Number.isInteger(w.machines[0]?.progress)).toBe(true);
    }
  });

  it('fixture (r = 60, cap = 3) : tampon plafonné à 3, progress ≤ 1200', () => {
    const w = setup(DATA);
    for (let t = 0; t < 2400; t++) {
      step(w, DATA);
      const m = w.machines[0];
      expect(total(m)).toBeLessThanOrEqual(3);
      expect(m?.progress).toBeGreaterThanOrEqual(0);
      expect(m?.progress).toBeLessThanOrEqual(TICKS_PER_MINUTE);
    }
    expect(w.machines[0]?.buffer).toEqual([{ item: 'fer', count: 3 }]);
    expect(w.machines[0]?.progress).toBe(TICKS_PER_MINUTE);
  });

  it('reprise immédiate après vidage simulé', () => {
    const w = setup(DATA);
    run(w, DATA, 2000);
    const m = w.machines[0]!;
    m.buffer = []; // simule un tapis (F1.2) qui vide le tampon
    step(w, DATA);
    expect(m.buffer).toEqual([{ item: 'fer', count: 1 }]);
    expect(m.progress).toBe(60);
    // retire un objet d'une pile de 3 : reprise au tick suivant
    run(w, DATA, 200);
    expect(total(m)).toBe(3);
    m.buffer[0]!.count = 2;
    step(w, DATA);
    expect(total(m)).toBe(3);
  });

  it('step ne change ni revision, ni tiles, ni deposits, ni nextEntityId', () => {
    const w = setup(DATA);
    const rev = w.revision;
    const tiles = [...w.tiles];
    const dep = [...w.deposits];
    run(w, DATA, 500);
    expect(w.revision).toBe(rev);
    expect(w.tiles).toEqual(tiles);
    expect(w.deposits).toEqual(dep);
    expect(w.nextEntityId).toBe(2);
    expect(w.tiles[0]).toBe(TILE_MACHINE);
  });

  it('forme canonique : une seule pile, jamais de pile à 0, tampon vide = []', () => {
    const data = fixtureData({ ratePerMin: 60, bufferCapacity: 50 });
    const w = setup(data);
    expect(w.machines[0]?.buffer).toEqual([]);
    run(w, data, 19);
    expect(w.machines[0]?.buffer).toEqual([]);
    for (let t = 0; t < 1200; t++) {
      step(w, data);
      const buf = w.machines[0]?.buffer ?? [];
      expect(buf.length).toBeLessThanOrEqual(1);
      for (const s of buf) expect(s.count).toBeGreaterThanOrEqual(1);
    }
  });

  it('plusieurs machines : indépendantes, mises à jour dans l’ordre', () => {
    const data = fixtureData({ ratePerMin: 60, bufferCapacity: 1000 });
    const w = setup(data);
    run(w, data, 100);
    applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 1, y: 0, dir: 3 }, data);
    run(w, data, 100);
    expect(total(w.machines[0])).toBe(10);
    expect(total(w.machines[1])).toBe(5);
  });

  it('démolition : le tampon est perdu, aucune production fantôme', () => {
    const w = setup(DATA);
    run(w, DATA, 100);
    applyCommand(w, { type: 'removeTile', x: 0, y: 0 }, DATA);
    expect(w.machines).toEqual([]);
    run(w, DATA, 100);
    expect(w.machines).toEqual([]);
  });

  it('machine dont la définition a disparu : ignorée sans plantage', () => {
    const w = setup(DATA);
    const empty: GameData = { ...DATA, machines: [], balance: { ...DATA.balance, machines: {} } };
    const before = clone(w.machines);
    run(w, empty, 100);
    expect(w.machines).toEqual(before);
    expect(w.tick).toBe(100);
  });

  it('sauvegarde puis chargement JSON en cours de production : continue à l’identique', () => {
    const data = fixtureData({ ratePerMin: 7, bufferCapacity: 1000 });
    const a = setup(data);
    run(a, data, 333);
    const b = clone(a);
    expect(b).toStrictEqual(a);
    run(a, data, 1000);
    run(b, data, 1000);
    expect(b).toStrictEqual(a);
  });

  it('step ne modifie pas les données', () => {
    const before = clone(DATA);
    const w = setup(DATA);
    run(w, DATA, 2000);
    expect(DATA).toStrictEqual(before);
  });
});
