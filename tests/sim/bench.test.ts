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
import { DEPOSIT_NONE, TICK_MS, TILE_BELT, TILE_EMPTY, TILE_MACHINE } from '../../src/core/types';
import type { Command, GameData, GameDataFiles, WorldState } from '../../src/core/types';
import {
  applyCommand as apply,
  BENCH_BELT_PREWARM_TICKS,
  benchBeltCommands,
  benchExtractorCommands,
  benchPlaceCommands,
  buildGameData,
  checkBelts,
  createSimRunner,
  createWorld as create,
  step,
} from '../../src/sim/index';
import { clone, DATA, fixtureData, handWorld, MACHINE } from '../fixtures/gameData';

const createWorld = () => create(DATA);
const applyCommand = (w: WorldState, c: Command) => apply(w, c, DATA);
const REAL: GameData = buildGameData(clone({ eras, items, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance }) as GameDataFiles);

const G = { width: 64, height: 64 };

describe('sim/bench — benchPlaceCommands', () => {
  it('1 000 commandes placeTile, dans la grille, entières, sans doublon', () => {
    const cmds = benchPlaceCommands(G, 1000);
    expect(cmds).toHaveLength(1000);
    const keys = new Set<string>();
    for (const c of cmds) {
      expect(c.type).toBe('placeTile');
      expect(Number.isInteger(c.x) && Number.isInteger(c.y)).toBe(true);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThan(64);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThan(64);
      keys.add(`${c.x},${c.y}`);
    }
    expect(keys.size).toBe(1000);
  });

  it('déterministe : deux appels donnent la même liste', () => {
    expect(benchPlaceCommands(G, 1000)).toEqual(benchPlaceCommands(G, 1000));
    expect(benchPlaceCommands(G, 4096)).toEqual(benchPlaceCommands(G, 4096));
  });

  it('damier : les 1 000 premières cases ont (x + y) pair, ordre ligne par ligne', () => {
    const cmds = benchPlaceCommands(G, 1000);
    expect(cmds.every((c) => (c.x + c.y) % 2 === 0)).toBe(true);
    expect(cmds.slice(0, 3)).toEqual([
      { type: 'placeTile', x: 0, y: 0 },
      { type: 'placeTile', x: 2, y: 0 },
      { type: 'placeTile', x: 4, y: 0 },
    ]);
    const idx = cmds.map((c) => c.y * 64 + c.x);
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });

  it('appliquées : toutes acceptées → 1 000 cases occupées, revision 1 000', () => {
    const w = createWorld();
    for (const c of benchPlaceCommands(w.grid, 1000)) {
      expect(applyCommand(w, c)).toEqual({ ok: true });
    }
    expect(w.tiles.filter((t) => t !== TILE_EMPTY)).toHaveLength(1000);
    expect(w.revision).toBe(1000);
    expect(w.tick).toBe(0);
  });

  it('au-delà du damier : complète avec les cases impaires, toutes acceptées', () => {
    const w = createWorld();
    const cmds = benchPlaceCommands(w.grid, 3000);
    expect(cmds).toHaveLength(3000);
    expect(cmds.slice(0, 2048).every((c) => (c.x + c.y) % 2 === 0)).toBe(true);
    expect(cmds.slice(2048).every((c) => (c.x + c.y) % 2 === 1)).toBe(true);
    for (const c of cmds) expect(applyCommand(w, c).ok).toBe(true);
    expect(w.tiles.filter((t) => t !== TILE_EMPTY)).toHaveLength(3000);
  });

  it('count > width·height : plafonné, grille pleine', () => {
    const cmds = benchPlaceCommands(G, 100_000);
    expect(cmds).toHaveLength(4096);
    expect(new Set(cmds.map((c) => `${c.x},${c.y}`)).size).toBe(4096);
    expect(benchPlaceCommands({ width: 3, height: 2 }, 7)).toHaveLength(6);
  });

  it('count ≤ 0, NaN, Infinity → []; non entier → floor', () => {
    expect(benchPlaceCommands(G, 0)).toEqual([]);
    expect(benchPlaceCommands(G, -5)).toEqual([]);
    expect(benchPlaceCommands(G, NaN)).toEqual([]);
    expect(benchPlaceCommands(G, 10.9)).toHaveLength(10);
    expect(benchPlaceCommands(G, 0.5)).toEqual([]);
  });

  it('grille non carrée 5×3 : 15 cases distinctes et valides', () => {
    const cmds = benchPlaceCommands({ width: 5, height: 3 }, 15);
    expect(new Set(cmds.map((c) => c.y * 5 + c.x)).size).toBe(15);
    expect(cmds.every((c) => c.x < 5 && c.y < 3)).toBe(true);
  });
});

describe('sim/bench — benchExtractorCommands', () => {
  it('vraies données : toutes acceptées, sur gisements, dir = est, ligne par ligne', () => {
    const w = create(REAL, { seed: 1 });
    const cmds = benchExtractorCommands(w, REAL, 300);
    const available = w.deposits.filter((d) => d !== DEPOSIT_NONE).length;
    expect(cmds).toHaveLength(Math.min(300, available));
    const idx = cmds.map((c) => c.y * w.grid.width + c.x);
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    expect(new Set(idx).size).toBe(idx.length);
    for (const c of cmds) {
      expect(c.type).toBe('placeMachine');
      expect(c.dir).toBe(1);
      expect(c.machine).toBe('extracteur');
      expect(apply(w, c, REAL)).toEqual({ ok: true });
    }
    expect(w.machines).toHaveLength(cmds.length);
    expect(w.tiles.filter((t) => t === TILE_MACHINE)).toHaveLength(cmds.length);
  });

  it('count énorme : une commande par case de gisement exploitable', () => {
    const w = create(REAL, { seed: 2 });
    const cmds = benchExtractorCommands(w, REAL, 1e9);
    expect(cmds).toHaveLength(w.deposits.filter((d) => d !== DEPOSIT_NONE).length);
  });

  it('déterministe et sans effet sur le monde', () => {
    const w = create(REAL, { seed: 3 });
    const before = clone(w);
    expect(benchExtractorCommands(w, REAL, 300)).toEqual(benchExtractorCommands(w, REAL, 300));
    expect(w).toStrictEqual(before);
  });

  it('ignore les cases occupées et les gisements incompatibles (fixture)', () => {
    const w = handWorld({ width: 4, height: 2 }, [
      { x: 0, y: 0, k: 1 },
      { x: 1, y: 0, k: 2 }, // sable : la foreuse ne l'exploite pas
      { x: 2, y: 0, k: 1 },
      { x: 3, y: 1, k: 1 },
    ]);
    apply(w, { type: 'placeTile', x: 2, y: 0 }, DATA);
    expect(benchExtractorCommands(w, DATA, 10)).toEqual([
      { type: 'placeMachine', machine: MACHINE, x: 0, y: 0, dir: 1 },
      { type: 'placeMachine', machine: MACHINE, x: 3, y: 1, dir: 1 },
    ]);
  });

  it('count ≤ 0, NaN → []', () => {
    const w = create(REAL);
    expect(benchExtractorCommands(w, REAL, 0)).toEqual([]);
    expect(benchExtractorCommands(w, REAL, -3)).toEqual([]);
    expect(benchExtractorCommands(w, REAL, NaN)).toEqual([]);
  });

  it('fixture avec production : extracteurs du banc produisent', () => {
    const data = fixtureData();
    const w = create(data, { size: { width: 16, height: 16 }, seed: 4 });
    const cmds = benchExtractorCommands(w, data, 50);
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) expect(apply(w, c, data).ok).toBe(true);
    expect(w.tiles.filter((t) => t !== TILE_EMPTY)).toHaveLength(cmds.length);
  });
});

describe('sim/bench — benchBeltCommands (?benchb=N)', () => {
  it('16 boucles, vraies données, graine par défaut : une placeBelts par boucle, toutes acceptées', () => {
    const w = create(REAL);
    const before = clone(w);
    const cmds = benchBeltCommands(w, REAL, 16);
    expect(w).toStrictEqual(before); // ne touche pas le monde fourni
    const belts = cmds.filter((c) => c.type === 'placeBelts');
    expect(belts).toHaveLength(16);
    // placeBelts d'abord, puis extracteurs
    expect(cmds.slice(0, 16).every((c) => c.type === 'placeBelts')).toBe(true);
    expect(cmds.slice(16).every((c) => c.type === 'placeMachine' && c.dir === 0)).toBe(true);
    for (const c of belts) expect(c.type === 'placeBelts' && c.cells.length).toBe(2 * 64 + 2);
    for (const c of cmds) expect(apply(w, c, REAL)).toEqual({ ok: true });
    expect(w.tiles.filter((t) => t === TILE_BELT)).toHaveLength(16 * (2 * 64 + 2));
    expect(w.machines.length).toBe(cmds.length - 16);
    expect(w.machines.length).toBeGreaterThan(0);
    expect(checkBelts(w)).toEqual([]);
  });

  it('boucle j : cycle de 2w + 2 cases, chaque case pointe vers la suivante', () => {
    const w = create(REAL);
    const [first] = benchBeltCommands(w, REAL, 1);
    expect(first?.type).toBe('placeBelts');
    if (first?.type !== 'placeBelts') return;
    const cells = first.cells;
    const DX = [0, 1, 0, -1];
    const DY = [-1, 0, 1, 0];
    for (let i = 0; i < cells.length; i++) {
      const a = cells[i]!;
      const b = cells[(i + 1) % cells.length]!;
      expect([a.x + DX[a.dir]!, a.y + DY[a.dir]!]).toEqual([b.x, b.y]);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeLessThanOrEqual(2);
    }
  });

  it(`après BENCH_BELT_PREWARM_TICKS (${BENCH_BELT_PREWARM_TICKS}) via le runner : ≥ 4 000 objets, checkBelts vide`, () => {
    const w = create(REAL);
    const runner = createSimRunner(w, REAL);
    for (const c of benchBeltCommands(w, REAL, 16)) runner.enqueue(c);
    for (let i = 0; i < BENCH_BELT_PREWARM_TICKS + 1; i++) runner.advance(TICK_MS);
    expect(w.tick).toBe(BENCH_BELT_PREWARM_TICKS + 1);
    const count = w.belts.reduce((n, s) => n + s.items.length, 0);
    expect(count).toBeGreaterThanOrEqual(4000);
    expect(checkBelts(w)).toEqual([]);
    // la plupart des objets encore en mouvement : au moins un segment a de la place en queue
    const capacity = w.belts.reduce((n, s) => n + Math.floor((s.tiles.length * 120) / REAL.balance.belts.spacing), 0);
    expect(count).toBeLessThan(capacity);

    // mesure informative (non bloquante) du coût d'un tick
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) step(w, REAL);
    const ms = (performance.now() - t0) / 100;
    expect(Number.isFinite(ms)).toBe(true);
    if (ms > 2) console.warn(`[info] step benchb=16 : ${ms.toFixed(3)} ms/tick`);
  });

  it('au plus floor(height / 4) boucles ; rings ≤ 0, NaN → []', () => {
    const w = create(REAL);
    expect(benchBeltCommands(w, REAL, 100).filter((c) => c.type === 'placeBelts')).toHaveLength(16);
    expect(benchBeltCommands(w, REAL, 0)).toEqual([]);
    expect(benchBeltCommands(w, REAL, -2)).toEqual([]);
    expect(benchBeltCommands(w, REAL, NaN)).toEqual([]);
    const small = create(REAL, { size: { width: 10, height: 9 } });
    expect(benchBeltCommands(small, REAL, 16).filter((c) => c.type === 'placeBelts')).toHaveLength(2);
  });

  it('déterministe ; boucle sur case occupée omise (fixture)', () => {
    const w = create(REAL, { seed: 5 });
    expect(benchBeltCommands(w, REAL, 16)).toEqual(benchBeltCommands(w, REAL, 16));
    const v = handWorld({ width: 8, height: 8 });
    apply(v, { type: 'placeTile', x: 3, y: 0 }, DATA);
    const cmds = benchBeltCommands(v, DATA, 2);
    expect(cmds).toHaveLength(1);
    for (const c of cmds) expect(apply(v, c, DATA)).toEqual({ ok: true });
    expect(checkBelts(v)).toEqual([]);
  });
});
