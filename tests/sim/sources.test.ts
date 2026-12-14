/** Sources d'énergie (renouvelables, combustibles) et rivières. */
import { describe, expect, it } from 'vitest';
import { NATURE_NONE, NATURE_WATER, NEW_GAME_GRID_SIZE, TILE_EMPTY } from '../../src/core/types';
import type { GameData, MachineState, WorldState } from '../../src/core/types';
import {
  applyCommand,
  buildGameData,
  createWorld,
  depositAt,
  generatorAvailable,
  isMachineLocked,
  natureAt,
  offerToGenerator,
} from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { handWorld } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const SOURCES = ['roue-a-eau', 'eolienne', 'machine-a-vapeur', 'panneau-solaire', 'centrale-charbon'];
const RENEWABLE = ['roue-a-eau', 'eolienne', 'panneau-solaire'];
const center = NEW_GAME_GRID_SIZE.width / 2;

const newGame = (seed: number, data = REAL): WorldState =>
  createWorld(data, { seed, size: NEW_GAME_GRID_SIZE, natural: true, gold: 1_000_000 });

/** Cases d'eau à une distance ≤ r du centre. */
function waterNear(w: WorldState, r: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let y = center - r; y <= center + r; y += 1) {
    for (let x = center - r; x <= center + r; x += 1) if (natureAt(w, REAL, x, y) === NATURE_WATER) out.push([x, y]);
  }
  return out;
}

const blank = (id: string): MachineState => ({ id: 1, machine: id, x: 0, y: 0, dir: 0, progress: 0, input: [], buffer: [], recetteId: null });

describe('sources d’énergie', () => {
  it('cinq sources, chacune à débloquer, plus puissante = plus chère, couleurs distinctes', () => {
    const w = createWorld(REAL, { size: { width: 8, height: 8 } });
    let cost = 0;
    let out = 0;
    for (const id of SOURCES) {
      const bal = REAL.balance.machines[id]!;
      expect(isMachineLocked(w, REAL, id), id).toBe(true);
      expect(bal.cost!).toBeGreaterThan(cost);
      expect(bal.outputKw!).toBeGreaterThan(out);
      cost = bal.cost!;
      out = bal.outputKw!;
    }
    expect(new Set(SOURCES.map((id) => REAL.machines.find((m) => m.id === id)!.color)).size).toBe(SOURCES.length);
  });

  it('renouvelables : pleine puissance sans combustible, et n’en acceptent aucun', () => {
    for (const id of RENEWABLE) {
      const bal = REAL.balance.machines[id]!;
      const m = blank(id);
      expect(generatorAvailable(m, bal), id).toBe(bal.outputKw);
      expect(offerToGenerator(m, 'bois', bal, REAL)).toBe(false);
    }
  });

  it('la centrale n’accepte que le charbon de bois', () => {
    const bal = REAL.balance.machines['centrale-charbon']!;
    const m = blank('centrale-charbon');
    expect(generatorAvailable(m, bal)).toBe(0);
    expect(offerToGenerator(m, 'bois', bal, REAL)).toBe(false);
    expect(offerToGenerator(m, 'charbon-de-bois', bal, REAL)).toBe(true);
    expect(generatorAvailable(m, bal)).toBe(bal.outputKw);
  });
});

describe('rivières', () => {
  it('déterministes, et de l’eau près du départ sur 100 graines, avec une place pour la roue', () => {
    const reach = REAL.balance.worldgen.nature!.river!.startDistance + 3;
    for (let seed = 1; seed <= 100; seed += 1) {
      const w = newGame(seed);
      const water = waterNear(w, reach);
      expect(water.length, `graine ${seed}`).toBeGreaterThan(0);
      w.research.done = REAL.research.map((r) => r.id);
      const ok = water.some(([x, y]) =>
        [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
          applyCommand(w, { type: 'placeMachine', machine: 'roue-a-eau', x: x + dx!, y: y + dy!, dir: 0 }, REAL).ok,
        ),
      );
      expect(ok, `graine ${seed}`).toBe(true);
    }
    expect(waterNear(newGame(5), 20)).toEqual(waterNear(newGame(5), 20));
  });

  it('jamais sur un gisement', () => {
    const w = newGame(3);
    for (const [x, y] of waterNear(w, 30)) expect(depositAt(w, REAL, x, y)).toBe(0);
  });

  it('la roue exige l’eau ; rien ne se construit sur l’eau, qui ne se retire pas', () => {
    const w = newGame(1);
    w.research.done = REAL.research.map((r) => r.id);
    const [x, y] = waterNear(w, 12)[0]!;
    const before = w.revision;
    expect(applyCommand(w, { type: 'placeTile', x, y }, REAL)).toEqual({ ok: false, reason: 'occupied' });
    expect(applyCommand(w, { type: 'placeBelts', cells: [{ x, y, dir: 1 }] }, REAL)).toEqual({ ok: false, reason: 'occupied' });
    expect(applyCommand(w, { type: 'placeMachine', machine: 'eolienne', x, y, dir: 0 }, REAL)).toEqual({ ok: false, reason: 'occupied' });
    expect(applyCommand(w, { type: 'removeTile', x, y }, REAL)).toEqual({ ok: false, reason: 'water' });
    expect(w.revision).toBe(before);
    const dry = handWorld();
    dry.research.done = w.research.done;
    dry.gold = 1_000_000;
    expect(applyCommand(dry, { type: 'placeMachine', machine: 'roue-a-eau', x: 1, y: 1, dir: 0 }, REAL)).toEqual({
      ok: false,
      reason: 'noWater',
    });
  });

  it('sauvegarde d’avant les rivières : aucune eau sous les constructions et les tapis', () => {
    const files = realFiles() as unknown as { worldgen: { nature: { river?: unknown } } };
    delete files.worldgen.nature.river;
    const dry = buildGameData(files as never);
    const old = newGame(2, dry);
    // Cases qui deviendraient de l'eau avec les rivières : on y construit « avant ».
    const wet = waterNear(newGame(2), 12).filter(([x, y]) => natureAt(old, dry, x, y) === NATURE_NONE);
    expect(wet.length).toBeGreaterThan(3);
    const [[bx, by], ...belts] = wet.slice(0, 4) as [[number, number], ...Array<[number, number]>];
    expect(applyCommand(old, { type: 'placeTile', x: bx, y: by }, dry).ok).toBe(true);
    expect(applyCommand(old, { type: 'placeBelts', cells: belts.map(([x, y]) => ({ x, y, dir: 1 as const })) }, dry).ok).toBe(true);
    delete old.rivers;
    const loaded = decodeSave(encodeSave(old, { x: 0, y: 0, zoom: 1 }))!.world;
    for (const [x, y] of wet.slice(0, 4)) {
      expect(natureAt(loaded, REAL, x, y)).toBe(NATURE_NONE);
      expect(loaded.tiles[y * NEW_GAME_GRID_SIZE.width + x]).not.toBe(TILE_EMPTY);
    }
    const [x, y] = wet[4]!;
    expect(natureAt(loaded, REAL, x, y)).toBe(NATURE_WATER);
  });
});
