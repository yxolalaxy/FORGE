/** Trouvailles (ile.md, étape 11). */
import { describe, expect, it } from 'vitest';
import { NEW_GAME_GRID_SIZE } from '../../src/core/types';
import type { GameData } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createWorld, drawTrouvaille, grantTrouvaille, nextPage } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));

describe('trouvailles', () => {
  it('une ruine donne sa trouvaille, jamais deux fois la même', () => {
    const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0 });
    const island = createIslandQuery(world, REAL)!;
    const index = island.layout.parcels.findIndex((p) => p.speciale === 'ruine');
    const p = island.layout.parcels[index]!;
    expect(island.findAt(index)).toBe(true);
    world.island!.parcels[index] = 'defrichee';
    const at = { x: island.originX + p.centre!.x, y: island.originY + p.centre!.y };
    expect(applyCommand(world, { type: 'searchRuin', ...at }, REAL)).toEqual({ ok: true });
    const [id, page] = Object.keys(world.trouvailles!);
    expect(page).toBe('page-1');
    expect(REAL.trouvailles!.find((t) => t.id === id)?.sources).toContain('ruine');
    expect(world.decouvertes![id!]).toEqual({ parcelle: index, date: 0 });
    expect(island.findAt(index)).toBe(false);

    world.tick = 50;
    grantTrouvaille(world, id!, 3);
    expect(world.trouvailles![id!]).toBe(1);
    expect(world.decouvertes![id!]).toEqual({ parcelle: index, date: 0 });
    const loaded = decodeSave(encodeSave(world, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(loaded.trouvailles).toEqual(world.trouvailles);
    expect(loaded.decouvertes).toEqual(world.decouvertes);
  });

  it('ne tire plus un objet déjà trouvé', () => {
    const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0 });
    for (let id = drawTrouvaille(world, REAL, 'epave', 0); id !== null; id = drawTrouvaille(world, REAL, 'epave', 0)) {
      expect(world.trouvailles?.[id]).toBeUndefined();
      grantTrouvaille(world, id, 0);
    }
    const wrecked = REAL.trouvailles!.filter((t) => t.type === 'objet' && t.sources.includes('epave'));
    expect(Object.keys(world.trouvailles!).sort()).toEqual(wrecked.map((t) => t.id).sort());
  });

  it('ne donne les pages du journal que dans l’ordre, sur une île de leur ère ou plus avancée', () => {
    const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0 });
    expect(nextPage(world, REAL, 'epave', 'artisanat')).toBe('page-1');
    expect(nextPage(world, REAL, 'epave', 'fer')).toBe('page-1');
    grantTrouvaille(world, 'page-1', 0);
    expect(nextPage(world, REAL, 'ruine', 'artisanat')).toBe('page-2');
    grantTrouvaille(world, 'page-2', 0);
    expect(nextPage(world, REAL, 'ruine', 'artisanat')).toBeNull();
    expect(nextPage(world, REAL, 'ruine', 'fer')).toBe('page-3');
    expect(nextPage(world, REAL, 'obstacle', 'fer')).toBeNull();
    expect(nextPage(world, REAL, 'ruine', null)).toBeNull();
  });
});
