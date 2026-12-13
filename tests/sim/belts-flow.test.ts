/**
 * F1.2 — débit des tapis (critère 3), mouvement, accumulation, saturation et
 * jonctions. Tout passe par applyCommand + step.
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
import {
  BELT_UNITS_PER_TILE,
  TICKS_PER_MINUTE,
  type GameData,
  type GameDataFiles,
  type WorldState,
} from '../../src/core/types';
import { applyCommand, buildGameData, checkBelts, step } from '../../src/sim/index';
import { beltItemCount, bufferCount, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { clone, fixtureData, handWorld, lineCells, MACHINE } from '../fixtures/gameData';

const U = BELT_UNITS_PER_TILE;
const REAL: GameData = buildGameData(
  clone({ eras, items, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance }) as GameDataFiles,
);

/**
 * Extracteur en (0, 1) sortie est, ligne de `len` cases (1..len, 1) vers l'est.
 * `realData` : extracteur réel sur une forêt.
 */
function lineWorld(data: GameData, len: number, real = false): WorldState {
  const w = handWorld({ width: len + 2, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
  if (real) w.depositResources = ['foret'];
  const machine = real ? 'extracteur' : MACHINE;
  expect(applyCommand(w, { type: 'placeMachine', machine, x: 0, y: 1, dir: 1 }, data)).toEqual({ ok: true });
  placeLine(w, lineCells(1, 1, 1, len), data);
  return w;
}

describe('sim/belts — critère 3 : débit d’un extracteur sur un tapis libre', () => {
  it.each([
    ['fixture r = 60', fixtureData(), 60, false],
    ['fixture r = 7 (non diviseur)', fixtureData({ ratePerMin: 7 }), 7, false],
    ['fixture r = 37 (premier)', fixtureData({ ratePerMin: 37 }), 37, false],
  ] as const)('%s : après 1 200 ticks, r objets sur le tapis, tampon vide', (_l, data, r, real) => {
    const w = lineWorld(data, 20, real);
    for (let t = 0; t < TICKS_PER_MINUTE; t += 1) step(w, data);
    expect(beltItemCount(w)).toBe(r);
    expect(bufferCount(w)).toBe(0);
    expect(checkBelts(w)).toEqual([]);
  });

  it('vraies données (data/balance : speed 10, spacing 40 ; extracteur r de machines.json)', () => {
    const r = REAL.balance.machines['extracteur']!.ratePerMin;
    expect(REAL.balance.belts).toEqual({ speed: 10, spacing: 40 });
    const w = lineWorld(REAL, 20, true);
    for (let t = 0; t < TICKS_PER_MINUTE; t += 1) step(w, REAL);
    expect(beltItemCount(w)).toBe(r);
    expect(bufferCount(w)).toBe(0);
    expect(w.belts[0]!.items.every((i) => i === 'bois')).toBe(true);
    expect(checkBelts(w)).toEqual([]);
  });

  it('l’objet produit au tick 1 200 sort au même tick (ordre production → tapis)', () => {
    const data = fixtureData();
    const w = lineWorld(data, 20);
    for (let t = 0; t < TICKS_PER_MINUTE - 1; t += 1) step(w, data);
    expect(beltItemCount(w)).toBe(59);
    step(w, data);
    expect(beltItemCount(w)).toBe(60);
    expect(w.belts[0]!.gaps.at(-1)).toBeGreaterThanOrEqual(data.balance.belts.spacing);
    expect(w.belts[0]!.tailGap).toBe(0); // entré en queue ce tick, pas encore bougé
  });
});

describe('sim/belts — mouvement', () => {
  it('objet seul : avance exactement de speed par tick depuis la queue', () => {
    const data = fixtureData();
    const { speed } = data.balance.belts;
    const w = lineWorld(data, 20);
    const len = 20 * U;
    // r = 60 : premier objet produit et posé au tick 20
    for (let t = 0; t < 20; t += 1) step(w, data);
    expect(w.belts[0]!.gaps).toEqual([len]);
    for (let n = 1; n <= 19; n += 1) {
      step(w, data);
      expect(w.belts[0]!.gaps[0]).toBe(len - speed * n);
    }
  });

  it('vitesse lue dans les données : speed 7 → 7 unités par tick', () => {
    const data = fixtureData({}, { speed: 7, spacing: 21 });
    const w = lineWorld(data, 20);
    for (let t = 0; t < 20; t += 1) step(w, data);
    const g = w.belts[0]!.gaps[0]!;
    step(w, data);
    step(w, data);
    expect(w.belts[0]!.gaps[0]).toBe(g - 14);
  });

  it('step ne change ni revision, ni tiles/next des segments, ni la géométrie', () => {
    const data = fixtureData();
    const w = lineWorld(data, 6);
    placeLine(w, [{ x: 3, y: 0, dir: 2 }], data);
    const rev = w.revision;
    const shape = w.belts.map((s) => ({ tiles: [...s.tiles], next: s.next }));
    const tiles = [...w.tiles];
    const dirs = [...w.beltDirs];
    for (let t = 0; t < 500; t += 1) step(w, data);
    expect(w.revision).toBe(rev);
    expect(w.belts.map((s) => ({ tiles: s.tiles, next: s.next }))).toEqual(shape);
    expect(w.tiles).toEqual(tiles);
    expect(w.beltDirs).toEqual(dirs);
  });

  it('un tapis sans fournisseur ne fait rien (aucun objet créé)', () => {
    const data = fixtureData();
    const w = handWorld({ width: 8, height: 2 });
    placeLine(w, lineCells(0, 0, 1, 8), data);
    for (let t = 0; t < 100; t += 1) step(w, data);
    expect(beltItemCount(w)).toBe(0);
    expect(w.tick).toBe(100);
  });
});

describe('sim/belts — ligne bloquée', () => {
  it('objets en tête à écarts [0, spacing, …] ; puis tampon plein et progress plafonné', () => {
    const data = fixtureData();
    const { spacing } = data.balance.belts;
    const cap = data.balance.machines[MACHINE]!.bufferCapacity;
    const w = lineWorld(data, 2);
    for (let t = 0; t < 3000; t += 1) {
      step(w, data);
      expect(checkBelts(w)).toEqual([]);
    }
    const seg = w.belts[0]!;
    const n = seg.items.length;
    expect(n).toBeGreaterThan(1);
    expect(seg.gaps).toEqual([0, ...new Array<number>(n - 1).fill(spacing)]);
    expect(seg.tailGap).toBeLessThan(spacing); // plus de place en queue
    expect(n).toBe(Math.floor((2 * U) / spacing) + 1);
    expect(bufferCount(w)).toBe(cap);
    expect(w.machines[0]!.progress).toBe(TICKS_PER_MINUTE);
  });

  it('vraies données : ligne de 3 cases bloquée, écarts de 40, tampon plein (bufferCapacity)', () => {
    const w = lineWorld(REAL, 3, true);
    for (let t = 0; t < 6000; t += 1) step(w, REAL);
    const seg = w.belts[0]!;
    expect(seg.gaps[0]).toBe(0);
    expect(seg.gaps.slice(1).every((g) => g === 40)).toBe(true);
    expect(bufferCount(w)).toBe(REAL.balance.machines['extracteur']!.bufferCapacity);
    expect(checkBelts(w)).toEqual([]);
  });

  it('démolir la case de tête libère la file, qui avance puis se re-bloque', () => {
    const data = fixtureData();
    const w = lineWorld(data, 4);
    for (let t = 0; t < 3000; t += 1) step(w, data);
    const before = beltItemCount(w);
    expect(applyCommand(w, { type: 'removeTile', x: 4, y: 1 }, data)).toEqual({ ok: true });
    const lost = before - beltItemCount(w);
    // case de tête pleine : décalages 0, 30, 60, 90 et la tête à 120
    expect(lost).toBe(U / data.balance.belts.spacing + 1);
    expect(checkBelts(w)).toEqual([]);
    for (let t = 0; t < 3000; t += 1) step(w, data);
    const seg = w.belts[0]!;
    expect(seg.tiles).toHaveLength(3);
    expect(seg.gaps).toEqual([0, ...new Array<number>(seg.gaps.length - 1).fill(data.balance.belts.spacing)]);
    expect(seg.items).toHaveLength((3 * U) / data.balance.belts.spacing + 1);
  });
});

/**
 * Ligne (1..len, 1) vers l'est nourrie par un extracteur saturé (1 objet/tick,
 * gros tampon), coupée en 3 segments par deux entrées latérales vides.
 */
function saturatedLine(data: GameData): { w: WorldState; last: number } {
  const w = handWorld({ width: 80, height: 3 }, [{ x: 0, y: 1, k: 1 }]);
  expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 }, data)).toEqual({ ok: true });
  placeLine(w, lineCells(1, 1, 1, 78), data);
  placeLine(w, [{ x: 6, y: 0, dir: 2 }, { x: 12, y: 2, dir: 0 }], data);
  const line = [segmentOf(w, 1, 1), segmentOf(w, 6, 1), segmentOf(w, 12, 1)];
  expect(new Set(line).size).toBe(3);
  expect(w.belts[line[0]!]!.next).toBe(line[1]);
  expect(w.belts[line[1]!]!.next).toBe(line[2]);
  return { w, last: line[2]! };
}

describe('sim/belts — tapis saturé : 1 objet / ceil(spacing / speed) ticks, jonctions comprises', () => {
  it.each([
    ['fixture 10/30 → 3 ticks', { speed: 10, spacing: 30 }],
    ['vraies valeurs 10/40 → 4 ticks', { speed: 10, spacing: 40 }],
    ['7/30 (non multiple) → 5 ticks', { speed: 7, spacing: 30 }],
    ['speed > spacing 50/30 → 1 tick', { speed: 50, spacing: 30 }],
  ] as const)('%s', (_l, belts) => {
    const data = fixtureData({ ratePerMin: TICKS_PER_MINUTE, bufferCapacity: 1000 }, belts);
    const period = Math.ceil(belts.spacing / belts.speed);
    const { w, last } = saturatedLine(data);
    for (let t = 0; t < 200; t += 1) step(w, data);
    const window = 60 * period;
    const arrivals: number[] = [];
    let prev = w.belts[last]!.items.length;
    for (let t = 0; t < window; t += 1) {
      step(w, data);
      const n = w.belts[last]!.items.length;
      arrivals.push(n - prev);
      prev = n;
    }
    expect(arrivals.reduce((a, b) => a + b, 0)).toBe(window / period);
    // régulier : exactement un objet par période
    for (let i = 0; i + period <= arrivals.length; i += period) {
      expect(arrivals.slice(i, i + period).reduce((a, b) => a + b, 0)).toBe(1);
    }
    expect(checkBelts(w)).toEqual([]);
  });

  it('jonction : le tapis amont a priorité sur la machine qui sort sur la même case', () => {
    const data = fixtureData({ ratePerMin: TICKS_PER_MINUTE, bufferCapacity: 5 });
    const w = handWorld({ width: 80, height: 3 }, [
      { x: 0, y: 1, k: 1 },
      { x: 10, y: 0, k: 1 },
    ]);
    applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 }, data);
    placeLine(w, lineCells(1, 1, 1, 78), data);
    // 2e extracteur au-dessus de (10,1), sortie sud : la case (10,1) a 2 fournisseurs
    applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 10, y: 0, dir: 2 }, data);
    expect(checkBelts(w)).toEqual([]);
    const junction = segmentOf(w, 10, 1);
    expect(w.belts[junction]!.tiles[0]).toBe(1 * 80 + 10);
    for (let t = 0; t < 200; t += 1) step(w, data);
    const side = w.machines[1]!;
    const upstream = w.machines[0]!;
    const total = (m: typeof side) => m.buffer.reduce((a, s) => a + s.count, 0);
    // régime établi : l'amont est saturé (tampon ≥ 4 : il ne sort qu'un objet par
    // période) et l'extracteur latéral ne place plus rien (une sortie laisserait
    // son tampon à 4 après le tick)
    const n0 = w.belts[junction]!.items.length;
    let upstreamOut = 0;
    for (let t = 0; t < 300; t += 1) {
      step(w, data);
      if (total(upstream) === 4) upstreamOut += 1;
      expect(total(upstream)).toBeGreaterThanOrEqual(4);
      expect(total(side)).toBe(5);
    }
    expect(upstreamOut).toBe(100);
    expect(w.belts[junction]!.items.length - n0).toBe(100); // débit saturé intact
    expect(checkBelts(w)).toEqual([]);
  });

  it('entrée latérale d’un tapis saturé dans une ligne vide : débit transmis intégralement', () => {
    const data = fixtureData({ ratePerMin: TICKS_PER_MINUTE, bufferCapacity: 1000 });
    const w = handWorld({ width: 40, height: 4 }, [{ x: 5, y: 0, k: 1 }]);
    applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 5, y: 0, dir: 2 }, data);
    placeLine(w, lineCells(5, 1, 2, 2), data); // (5,1) puis (5,2) vers le sud
    placeLine(w, lineCells(0, 3, 1, 40), data); // ligne du bas vers l'est, (5,2) y entre
    expect(checkBelts(w)).toEqual([]);
    for (let t = 0; t < 100; t += 1) step(w, data);
    const last = segmentOf(w, 39, 3);
    const n0 = w.belts[last]!.items.length;
    for (let t = 0; t < 150; t += 1) step(w, data);
    expect(w.belts[last]!.items.length - n0).toBe(50);
  });
});

describe('sim/belts — invariants à chaque tick d’un scénario mixte', () => {
  it('checkBelts vide après chaque commande et chaque tick', () => {
    const data = fixtureData({ ratePerMin: 300, bufferCapacity: 4 });
    const w = handWorld({ width: 16, height: 8 }, [
      { x: 0, y: 1, k: 1 },
      { x: 4, y: 0, k: 1 },
      { x: 9, y: 7, k: 1 },
    ]);
    const cmds: Array<[number, Parameters<typeof applyCommand>[1]]> = [
      [0, { type: 'placeMachine', machine: MACHINE, x: 0, y: 1, dir: 1 }],
      [0, { type: 'placeBelts', cells: lineCells(1, 1, 1, 12) }],
      [10, { type: 'placeMachine', machine: MACHINE, x: 4, y: 0, dir: 2 }],
      [50, { type: 'placeBelts', cells: [{ x: 12, y: 1, dir: 2 }, ...lineCells(12, 2, 2, 4)] }],
      [120, { type: 'placeBelts', cells: [{ x: 12, y: 6, dir: 3 }, ...lineCells(11, 6, 3, 5)] }],
      [200, { type: 'removeTile', x: 8, y: 1 }],
      [260, { type: 'placeBelts', cells: [{ x: 8, y: 1, dir: 1 }] }],
      [300, { type: 'placeBelts', cells: [{ x: 7, y: 6, dir: 0 }, ...lineCells(7, 5, 0, 4)] }],
      [301, { type: 'placeBelts', cells: [{ x: 7, y: 1, dir: 1 }] }], // identique : sans effet
      [350, { type: 'placeMachine', machine: MACHINE, x: 9, y: 7, dir: 0 }],
      [400, { type: 'placeBelts', cells: [{ x: 7, y: 2, dir: 1 }] }], // crée une boucle partielle
      [450, { type: 'removeTile', x: 4, y: 0 }],
      [500, { type: 'removeTile', x: 12, y: 4 }],
      [550, { type: 'placeTile', x: 12, y: 4 }],
    ];
    let c = 0;
    for (let t = 0; t < 800; t += 1) {
      while (c < cmds.length && cmds[c]![0] === t) {
        applyCommand(w, cmds[c]![1], data);
        expect(checkBelts(w)).toEqual([]);
        c += 1;
      }
      step(w, data);
      expect(checkBelts(w)).toEqual([]);
    }
    expect(c).toBe(cmds.length);
    expect(beltItemCount(w)).toBeGreaterThan(0);
  });
});

describe('sim/belts — un seul écart modifié par segment et par tick (file libre)', () => {
  it('file libre de 100 objets : seul gaps[0] change, tailGap compense', () => {
    const data = fixtureData();
    const w = handWorld({ width: 50, height: 1 });
    placeLine(w, lineCells(0, 0, 1, 50), data);
    const pos: number[] = [];
    for (let k = 0; k < 100; k++) pos.push(50 * U - 100 - 50 * k);
    injectItems(w, 0, new Array<string>(100).fill('fer'), pos);
    const before = [...w.belts[0]!.gaps];
    const tail = w.belts[0]!.tailGap;
    step(w, data);
    const after = w.belts[0]!.gaps;
    const changed = after.map((g, k) => (g !== before[k] ? k : -1)).filter((k) => k >= 0);
    expect(changed).toEqual([0]);
    expect(after[0]).toBe(before[0]! - data.balance.belts.speed);
    expect(w.belts[0]!.tailGap).toBe(tail + data.balance.belts.speed);
  });

  it('file compressée en tête puis objet mobile : seul l’écart de l’objet mobile change', () => {
    const data = fixtureData();
    const { spacing, speed } = data.balance.belts;
    const w = handWorld({ width: 50, height: 1 });
    placeLine(w, lineCells(0, 0, 1, 50), data);
    const len = 50 * U;
    const pos: number[] = [];
    for (let k = 0; k < 60; k++) pos.push(len - spacing * k); // compressés en tête
    pos.push(len - spacing * 59 - 500); // un mobile loin derrière
    for (let k = 1; k <= 10; k++) pos.push(len - spacing * 59 - 500 - spacing * k); // collés au mobile
    injectItems(w, 0, new Array<string>(pos.length).fill('fer'), pos);
    for (let t = 0; t < 3; t++) {
      const before = [...w.belts[0]!.gaps];
      step(w, data);
      const changed = w.belts[0]!.gaps.map((g, k) => (g !== before[k] ? k : -1)).filter((k) => k >= 0);
      expect(changed).toEqual([60]);
      expect(w.belts[0]!.gaps[60]).toBe(before[60]! - speed);
    }
    expect(checkBelts(w)).toEqual([]);
  });

  it('budget réparti : la tête arrive, le reste du budget fait avancer l’objet suivant', () => {
    const data = fixtureData();
    const w = handWorld({ width: 4, height: 1 });
    placeLine(w, lineCells(0, 0, 1, 4), data);
    injectItems(w, 0, ['fer', 'verre'], [4 * U - 4, 4 * U - 4 - 100]); // tête à 4 de la fin
    step(w, data);
    // tête : 4 → 0 (budget 10 − 4 = 6), suivant : 100 → 94
    expect(w.belts[0]!.gaps).toEqual([0, 94]);
  });
});
