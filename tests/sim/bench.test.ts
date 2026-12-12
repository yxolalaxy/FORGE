import { describe, expect, it } from 'vitest';
import { TILE_EMPTY } from '../../src/core/types';
import { applyCommand, benchPlaceCommands, createWorld } from '../../src/sim/index';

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
