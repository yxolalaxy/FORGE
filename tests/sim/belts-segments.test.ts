/**
 * F1.2 — segmentation canonique : formes de base, fusion / découpe
 * déterministes, conservation de la position des objets.
 */
import { describe, expect, it } from 'vitest';
import { BELT_UNITS_PER_TILE, type BeltCell, type Command, type WorldState } from '../../src/core/types';
import {
  applyCommand as apply,
  checkBelts,
  findSegmentStartingAt,
  rebuildBelts,
  step as stepSim,
} from '../../src/sim/index';
import { absItems, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { clone, DATA, handWorld, lineCells, MACHINE } from '../fixtures/gameData';

const U = BELT_UNITS_PER_TILE;
const SP = DATA.balance.belts.spacing;
const applyCommand = (w: WorldState, c: Command) => apply(w, c, DATA);
const W = 8;
const idx = (x: number, y: number) => y * W + x;
const blank = (): WorldState => handWorld({ width: W, height: 6 }, [{ x: 2, y: 0, k: 1 }]);

describe('sim/belts — checkBelts', () => {
  it('monde vide : []', () => {
    expect(checkBelts(blank())).toEqual([]);
  });

  it('détecte des invariants violés (auto-contrôle)', () => {
    const w = blank();
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const a = clone(w);
    a.belts[0]!.tailGap += 1;
    expect(checkBelts(a).length).toBeGreaterThan(0);
    const b = clone(w);
    b.belts = [];
    expect(checkBelts(b).length).toBeGreaterThan(0);
    const c = clone(w);
    c.beltDirs[idx(5, 5)] = 2; // sens hors tapis
    expect(checkBelts(c).length).toBeGreaterThan(0);
    const d = clone(w);
    d.belts[0]!.items.push('fer'); // items/gaps de longueurs différentes
    expect(checkBelts(d).length).toBeGreaterThan(0);
    const e = clone(w);
    e.belts[0]!.next = 0;
    expect(checkBelts(e).length).toBeGreaterThan(0);
  });
});

describe('sim/belts — formes de base', () => {
  it('ligne droite = 1 segment, cases dans le sens d’avance, next −1', () => {
    const w = blank();
    placeLine(w, lineCells(5, 2, 3, 4), DATA); // vers l'ouest : 5,4,3,2
    expect(w.belts).toEqual([
      { tiles: [idx(5, 2), idx(4, 2), idx(3, 2), idx(2, 2)], next: -1, items: [], gaps: [], tailGap: 4 * U },
    ]);
  });

  it('coin (L) = 1 segment', () => {
    const w = blank();
    placeLine(w, [...lineCells(0, 1, 1, 3), ...lineCells(2, 2, 2, 2)].map((c, i) => (i === 2 ? { ...c, dir: 2 } : c)), DATA);
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 1), idx(1, 1), idx(2, 1), idx(2, 2), idx(2, 3)]]);
  });

  it('U = 1 segment', () => {
    const w = blank();
    const cells: BeltCell[] = [
      { x: 0, y: 1, dir: 1 },
      { x: 1, y: 1, dir: 2 },
      { x: 1, y: 2, dir: 3 },
      { x: 0, y: 2, dir: 3 },
    ];
    placeLine(w, cells, DATA);
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 1), idx(1, 1), idx(1, 2), idx(0, 2)]]);
    expect(w.belts[0]!.next).toBe(-1);
  });

  it('jonction latérale = 3 segments avec les bons next', () => {
    const w = blank();
    placeLine(w, lineCells(0, 2, 1, 5), DATA);
    placeLine(w, [{ x: 2, y: 1, dir: 2 }], DATA);
    // triés par tiles[0] : (2,1)=10, (0,2)=16, (2,2)=18
    expect(w.belts.map((s) => [s.tiles, s.next])).toEqual([
      [[idx(2, 1)], 2],
      [[idx(0, 2), idx(1, 2)], 2],
      [[idx(2, 2), idx(3, 2), idx(4, 2)], -1],
    ]);
    expect(findSegmentStartingAt(w, idx(2, 2))).toBe(2);
    expect(findSegmentStartingAt(w, idx(3, 2))).toBe(-1);
  });

  it('tapis face à face : 2 segments, next −1 des deux côtés', () => {
    const w = blank();
    placeLine(w, [{ x: 1, y: 1, dir: 1 }, { x: 2, y: 1, dir: 3 }], DATA);
    expect(w.belts.map((s) => [s.tiles, s.next])).toEqual([
      [[idx(1, 1)], -1],
      [[idx(2, 1)], -1],
    ]);
  });

  it('tapis qui pointe vers un bloc, une machine ou le bord : next −1', () => {
    const w = blank();
    applyCommand(w, { type: 'placeTile', x: 4, y: 4 });
    placeLine(w, [{ x: 3, y: 4, dir: 1 }, { x: 7, y: 0, dir: 1 }, { x: 0, y: 5, dir: 2 }], DATA);
    expect(w.belts.every((s) => s.next === -1)).toBe(true);
    expect(w.belts).toHaveLength(3);
  });

  it('boucle fermée = 1 segment, next = lui-même, début = plus petit index', () => {
    const w = blank();
    // posée en commençant par la plus grande case
    placeLine(
      w,
      [
        { x: 3, y: 3, dir: 0 },
        { x: 3, y: 2, dir: 3 },
        { x: 2, y: 2, dir: 2 },
        { x: 2, y: 3, dir: 1 },
      ],
      DATA,
    );
    expect(w.belts).toEqual([
      { tiles: [idx(2, 2), idx(2, 3), idx(3, 3), idx(3, 2)], next: 0, items: [], gaps: [], tailGap: 4 * U },
    ]);
  });

  it('boucle avec une entrée latérale : la case d’entrée commence le segment', () => {
    const w = blank();
    placeLine(
      w,
      [
        { x: 2, y: 2, dir: 2 },
        { x: 2, y: 3, dir: 1 },
        { x: 3, y: 3, dir: 0 },
        { x: 3, y: 2, dir: 3 },
        { x: 4, y: 3, dir: 3 }, // entre en (3,3)
      ],
      DATA,
    );
    expect(w.belts.map((s) => [s.tiles, s.next])).toEqual([
      [[idx(3, 3), idx(3, 2), idx(2, 2), idx(2, 3)], 0],
      [[idx(4, 3)], 0],
    ]);
  });

  it('extracteur devant le milieu d’une ligne la coupe ; le démolir la recoud', () => {
    const w = blank();
    placeLine(w, lineCells(0, 1, 1, 6), DATA);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 2, y: 0, dir: 2 })).toEqual({ ok: true });
    expect(w.belts.map((s) => [s.tiles, s.next])).toEqual([
      [[idx(0, 1), idx(1, 1)], 1],
      [[idx(2, 1), idx(3, 1), idx(4, 1), idx(5, 1)], -1],
    ]);
    expect(checkBelts(w)).toEqual([]);
    expect(applyCommand(w, { type: 'removeTile', x: 2, y: 0 })).toEqual({ ok: true });
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 1), idx(1, 1), idx(2, 1), idx(3, 1), idx(4, 1), idx(5, 1)]]);
    expect(checkBelts(w)).toEqual([]);
  });

  it('machine sans définition : reste un fournisseur pour la segmentation, ni production ni sortie', () => {
    const w = blank();
    placeLine(w, lineCells(0, 1, 1, 6), DATA);
    applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 2, y: 0, dir: 2 });
    w.machines[0]!.buffer = [{ item: 'fer', count: 2 }];
    w.machines[0]!.machine = 'disparue';
    rebuildBelts(w);
    expect(w.belts).toHaveLength(2);
    expect(checkBelts(w)).toEqual([]);
    for (let i = 0; i < 50; i += 1) stepSim(w, DATA);
    expect(w.machines[0]!.buffer).toEqual([{ item: 'fer', count: 2 }]);
    expect(w.belts.every((s) => s.items.length === 0)).toBe(true);
  });
});

describe('sim/belts — fusion, découpe, migration des objets', () => {
  it('fusion de deux lignes bout à bout : objets conservés, écart < spacing toléré puis ré-espacé', () => {
    const w = blank();
    placeLine(w, lineCells(0, 2, 1, 3), DATA); // A : (0..2, 2)
    placeLine(w, lineCells(3, 2, 1, 3), DATA); // B : (3..5, 2)
    placeLine(w, [{ x: 3, y: 1, dir: 2 }], DATA); // entrée latérale sur (3,2) : A et B séparés
    const a = segmentOf(w, 0, 2);
    const b = segmentOf(w, 3, 2);
    expect(a).not.toBe(b);
    injectItems(w, a, ['fer'], [3 * U - 5]); // près de la tête de A, case (2,2) décalage 115
    injectItems(w, b, ['verre'], [10]); // queue de B, case (3,2) décalage 10
    const before = absItems(w);
    expect(applyCommand(w, { type: 'removeTile', x: 3, y: 1 })).toEqual({ ok: true });
    expect(w.belts).toHaveLength(1);
    expect(checkBelts(w)).toEqual([]);
    expect(absItems(w)).toEqual(before);
    const seg = w.belts[0]!;
    expect(seg.items).toEqual(['verre', 'fer']);
    expect(seg.gaps).toEqual([6 * U - (3 * U + 10), 15]); // 15 < spacing : toléré
    // Algorithme figé : l'objet derrière suit la tête (écarts relatifs) ; un
    // écart < spacing ne bouge pas tant que la tête reste dans le segment.
    for (let i = 0; i < 100; i += 1) {
      stepSim(w, DATA);
      expect(checkBelts(w)).toEqual([]);
    }
    expect(w.belts[0]!.gaps).toEqual([0, 15]);
    // Le ré-espacement se fait au transfert : segment aval (6..7, 2) séparé par
    // une entrée latérale en (6,1).
    placeLine(w, [{ x: 6, y: 2, dir: 1 }, { x: 7, y: 2, dir: 1 }, { x: 6, y: 1, dir: 2 }], DATA);
    for (let i = 0; i < 100; i += 1) {
      stepSim(w, DATA);
      expect(checkBelts(w)).toEqual([]);
    }
    const down = w.belts[segmentOf(w, 6, 2)]!;
    expect(down.items).toEqual(['verre', 'fer']);
    expect(down.gaps).toEqual([0, SP]);
  });

  it('égalité de position à la fusion : ordre ancien segment puis ancien index (écart 0)', () => {
    const w = blank();
    placeLine(w, lineCells(0, 2, 1, 3), DATA);
    placeLine(w, lineCells(3, 2, 1, 3), DATA);
    placeLine(w, [{ x: 3, y: 1, dir: 2 }], DATA);
    const a = segmentOf(w, 0, 2);
    const b = segmentOf(w, 3, 2);
    injectItems(w, a, ['fer'], [3 * U]); // p absolu fusionné = 360
    injectItems(w, b, ['verre'], [0]); // p absolu fusionné = 360 aussi
    applyCommand(w, { type: 'removeTile', x: 3, y: 1 });
    expect(checkBelts(w)).toEqual([]);
    const seg = w.belts[0]!;
    // A (index 1, tiles[0]=16) vs B (index 2) : ancien segment d'index faible d'abord
    expect(seg.items).toEqual(a < b ? ['fer', 'verre'] : ['verre', 'fer']);
    expect(seg.gaps).toEqual([6 * U - 3 * U, 0]);
  });

  it('découpe par réorientation au milieu : objets à la même position', () => {
    const w = blank();
    placeLine(w, lineCells(0, 3, 1, 6), DATA);
    injectItems(w, 0, ['fer', 'verre', 'fer', 'verre'], [6 * U, 4 * U + 70, 2 * U + 5, 40]);
    const before = absItems(w);
    // (3,3) tourne vers le nord : [0..3] puis [4,5] seul
    applyCommand(w, { type: 'placeBelts', cells: [{ x: 3, y: 3, dir: 0 }] });
    expect(w.belts.map((s) => s.tiles)).toEqual([[idx(0, 3), idx(1, 3), idx(2, 3), idx(3, 3)], [idx(4, 3), idx(5, 3)]]);
    expect(checkBelts(w)).toEqual([]);
    expect(absItems(w)).toEqual(before);
  });

  it('démolition au milieu : objets de la case perdus, les autres gardés, file continue jusqu’au trou', () => {
    const w = blank();
    placeLine(w, lineCells(0, 3, 1, 6), DATA);
    injectItems(w, 0, ['fer', 'verre', 'fer', 'verre', 'fer'], [5 * U + 60, 4 * U + 60, 3 * U + 60, 2 * U + 100, 2 * U + 10]);
    const before = absItems(w);
    applyCommand(w, { type: 'removeTile', x: 2, y: 3 });
    expect(checkBelts(w)).toEqual([]);
    expect(absItems(w)).toEqual(before.filter((x) => x.tile !== idx(2, 3)));
    for (let i = 0; i < 200; i += 1) stepSim(w, DATA);
    // la partie aval (3..5) a ses objets en tête
    const down = w.belts[segmentOf(w, 3, 3)]!;
    expect(down.gaps).toEqual([0, SP, SP]);
    expect(checkBelts(w)).toEqual([]);
  });

  it('même géométrie posée dans des ordres différents → belts égaux', () => {
    const cells: BeltCell[] = [
      ...lineCells(0, 1, 1, 5),
      { x: 5, y: 1, dir: 2 },
      ...lineCells(5, 2, 2, 3),
      { x: 3, y: 0, dir: 2 },
      { x: 7, y: 4, dir: 3 },
      { x: 6, y: 4, dir: 3 },
      // petite boucle
      { x: 0, y: 4, dir: 1 },
      { x: 1, y: 4, dir: 2 },
      { x: 1, y: 5, dir: 3 },
      { x: 0, y: 5, dir: 0 },
    ];
    const one = blank();
    placeLine(one, cells, DATA);
    const rev = blank();
    for (const c of [...cells].reverse()) placeLine(rev, [c], DATA);
    const shuffled = blank();
    const order = [7, 2, 13, 0, 11, 5, 9, 1, 12, 3, 8, 6, 10, 4, 14, 15, 16].filter((i) => i < cells.length);
    expect(new Set(order).size).toBe(cells.length);
    for (const i of order) placeLine(shuffled, [cells[i]!], DATA);
    // avec un détour : poser d'abord dans un autre sens puis réorienter
    const detour = blank();
    placeLine(detour, cells.map((c) => ({ ...c, dir: ((c.dir + 2) % 4) as 0 | 1 | 2 | 3 })), DATA);
    placeLine(detour, cells, DATA);
    expect(rev.belts).toEqual(one.belts);
    expect(shuffled.belts).toEqual(one.belts);
    expect(detour.belts).toEqual(one.belts);
    expect(detour.beltDirs).toEqual(one.beltDirs);
  });
});
