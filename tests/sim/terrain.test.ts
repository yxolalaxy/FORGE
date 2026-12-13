/** Grande carte : terrain généré, stockage creux, décor bloquant puis retirable. */
import { describe, expect, it } from 'vitest';
import {
  NATURE_NONE,
  NATURE_WATER,
  NEW_GAME_GRID_SIZE,
  type GameData,
  type TileCoord,
} from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/index';
import { applyCommand, createTerrain, createWorld } from '../../src/sim/index';
import { fixtureData } from '../fixtures/gameData';

function natureData(): GameData {
  const data = fixtureData();
  data.balance.worldgen.nature = {
    lakes: 2, lakeMinSize: 10, lakeMaxSize: 20, bushes: 60,
    flowers: 0, rocks: 0, stumps: 0, trees: 0, boulders: 0, clearRadius: 3,
  };
  return data;
}

const DATA = natureData();
const newWorld = () => createWorld(DATA, { size: NEW_GAME_GRID_SIZE, seed: 7, natural: true });
const CENTER = NEW_GAME_GRID_SIZE.width / 2;

/** Première case à l'est du centre portant le décor voulu. */
function find(match: (nature: number) => boolean): TileCoord {
  const terrain = createTerrain(newWorld(), DATA);
  for (let y = CENTER; y < CENTER + 64; y += 1) {
    for (let x = CENTER; x < CENTER + 64; x += 1) if (match(terrain.natureAt(x, y))) return { x, y };
  }
  throw new Error('décor introuvable');
}

describe('sim/terrain — grande carte', () => {
  it('5000 × 5000 sans stocker les cases', () => {
    const world = newWorld();
    expect(world.grid).toEqual({ width: 5000, height: 5000 });
    expect(JSON.stringify(world).length).toBeLessThan(500);
  });

  it('même graine, même terrain ; le départ reste libre', () => {
    const a = createTerrain(newWorld(), DATA);
    const b = createTerrain(newWorld(), DATA);
    for (let d = 0; d < 200; d += 1) {
      expect(a.natureAt(d, 40)).toBe(b.natureAt(d, 40));
      expect(a.depositAt(d, 40)).toBe(b.depositAt(d, 40));
    }
    expect(a.natureAt(CENTER, CENTER)).toBe(NATURE_NONE);
  });

  it('l’eau bloque la construction et ne se retire pas', () => {
    const world = newWorld();
    const { x, y } = find((n) => n === NATURE_WATER);
    expect(applyCommand(world, { type: 'placeTile', x, y }, DATA)).toEqual({ ok: false, reason: 'occupied' });
    expect(applyCommand(world, { type: 'removeTile', x, y }, DATA)).toEqual({ ok: false, reason: 'water' });
    expect(createTerrain(world, DATA).natureAt(x, y)).toBe(NATURE_WATER);
  });

  it.each([
    ['un buisson', (n: number) => n !== NATURE_NONE && n !== NATURE_WATER],
  ])('%s bloque la construction jusqu’à son retrait', (_, match) => {
    const world = newWorld();
    const terrain = createTerrain(world, DATA);
    const { x, y } = find(match);
    const place = () => applyCommand(world, { type: 'placeBelts', cells: [{ x, y, dir: 1 }] }, DATA);
    expect(applyCommand(world, { type: 'placeTile', x, y }, DATA)).toEqual({ ok: false, reason: 'occupied' });
    expect(place()).toEqual({ ok: false, reason: 'occupied' });
    expect(applyCommand(world, { type: 'removeTile', x, y }, DATA)).toEqual({ ok: true });
    expect(terrain.natureAt(x, y)).toBe(NATURE_NONE);
    expect(place()).toEqual({ ok: true });
  });

  it('la sauvegarde garde les tapis et le décor retiré', () => {
    const world = newWorld();
    const { x, y } = find((n) => n !== NATURE_NONE && n !== NATURE_WATER);
    applyCommand(world, { type: 'removeTile', x, y }, DATA);
    applyCommand(world, { type: 'placeBelts', cells: [{ x: CENTER, y: CENTER, dir: 1 }] }, DATA);
    const loaded = decodeSave(encodeSave(world, { x: 0, y: 0, zoom: 1 }));
    expect(loaded?.world).toEqual(world);
  });
});
