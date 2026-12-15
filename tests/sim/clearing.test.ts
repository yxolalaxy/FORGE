/** Outils et défrichage (ile.md, étape 6). */
import { describe, expect, it } from 'vitest';
import { NEW_GAME_GRID_SIZE, TILE_MACHINE } from '../../src/core/types';
import type { GameData, ItemStack, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createWorld } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));

/** Partie neuve avec un entrepôt garni et une zone repérée de l'île 1. */
function game(stock: ItemStack[], rivets = 10) {
  const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 1_000_000 });
  world.machines.push({ id: world.nextEntityId++, machine: 'entrepot', x: 0, y: 0, dir: 0, progress: 0, buffer: stock, input: [], recetteId: null });
  world.tiles[0] = TILE_MACHINE;
  world.pieces = { rivet: rivets };
  const island = createIslandQuery(world, REAL)!;
  const index = island.layout.parcels.findIndex((p, i) => p.ile === '1' && !p.rivage && island.stateOf(i) === 'reperee');
  const p = island.layout.parcels[index]!;
  const cmd = { type: 'clearParcel' as const, x: island.originX + p.centre!.x, y: island.originY + p.centre!.y };
  return { world, island, index, cmd };
}

const stockOf = (w: WorldState, item: string): number => w.machines[0]!.buffer.find((s) => s.item === item)?.count ?? 0;
const full = (): ItemStack[] => [{ item: 'planche', count: 45 }, { item: 'hache', count: 1 }];

describe('défrichage', () => {
  it('consomme objets et pièces, garde l’outil, repère les voisines', () => {
    const { world, island, index, cmd } = game(full());
    const before = world.island!.parcels.filter((s) => s === 'cachee').length;
    expect(applyCommand(world, cmd, REAL)).toEqual({ ok: true });
    expect(island.stateOf(index)).toBe('defrichee');
    expect(stockOf(world, 'planche')).toBe(5);
    expect(stockOf(world, 'hache')).toBe(1);
    expect(world.pieces?.rivet).toBe(0);
    expect(world.island!.parcels.filter((s) => s === 'cachee').length).toBeLessThan(before);
    expect(applyCommand(world, cmd, REAL)).toEqual({ ok: false, reason: 'notSpotted' });
  });

  it('refuse sans effet quand l’outil, les objets ou les pièces manquent', () => {
    const cases = [
      [game([{ item: 'planche', count: 45 }]), 'missingTool'],
      [game([{ item: 'hache', count: 1 }]), 'notEnoughItems'],
      [game(full(), 9), 'notEnoughPieces'],
    ] as const;
    for (const [g, reason] of cases) {
      const before = structuredClone(g.world);
      expect(applyCommand(g.world, g.cmd, REAL)).toEqual({ ok: false, reason });
      expect(g.world).toEqual(before);
    }
  });

  it('`consomme: true` retire l’outil', () => {
    const data = structuredClone(REAL);
    data.island!.iles.find((r) => r.emplacement === '1')!.coutDefrichage.consomme = true;
    const { world, cmd } = game(full());
    expect(applyCommand(world, cmd, data)).toEqual({ ok: true });
    expect(stockOf(world, 'hache')).toBe(0);
  });

  it('l’état tient après rechargement', () => {
    const { world, cmd } = game(full());
    applyCommand(world, cmd, REAL);
    const loaded = decodeSave(encodeSave(world, { x: 0, y: 0, zoom: 1 }));
    expect(loaded?.world.island).toEqual(world.island);
  });
});
