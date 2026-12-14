/** Épaves (ile.md, étape 9). */
import { describe, expect, it } from 'vitest';
import { NATURE_NONE, NATURE_OBSTACLE, NEW_GAME_GRID_SIZE, TILE_MACHINE } from '../../src/core/types';
import type { GameData, ItemStack } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));

/** Partie neuve, entrepôt garni, épave `id` écrite à la main et défrichée. */
function game(id: string, stock: ItemStack[]) {
  const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0 });
  world.machines.push({ id: world.nextEntityId++, machine: 'entrepot', x: 0, y: 0, dir: 0, progress: 0, buffer: stock, input: [], recetteId: null });
  world.tiles[0] = TILE_MACHINE;
  const island = createIslandQuery(world, REAL)!;
  const index = island.layout.parcels.findIndex((p) => p.speciale === 'epave' && p.epave?.id === id);
  world.island!.parcels[index] = 'defrichee';
  const wreck = island.wreckOf(index)!;
  const [w, h] = wreck.def.taille;
  const cells = Array.from({ length: w * h }, (_, i) => ({ x: wreck.x + (i % w), y: wreck.y + Math.floor(i / w) }));
  return { world, island, cells, terrain: createTerrain(world, REAL) };
}

describe('épaves', () => {
  it('occupe toute son emprise, puis la libère et donne le butin des données', () => {
    const { world, island, cells, terrain } = game('navire-marchand', [{ item: 'hache', count: 1 }]);
    for (const c of cells) expect(terrain.natureAt(c.x, c.y)).toBe(NATURE_OBSTACLE);
    expect(applyCommand(world, { type: 'removeTile', ...cells.at(-1)! }, REAL)).toEqual({ ok: true });
    for (const c of cells) expect(terrain.natureAt(c.x, c.y)).toBe(NATURE_NONE);
    expect(island.wreckAt(cells[0]!.x, cells[0]!.y)).toBeNull();
    const loot = REAL.epaves!.find((e) => e.id === 'navire-marchand')!.butin;
    expect(Object.fromEntries(world.machines[0]!.buffer.map((s) => [s.item, s.count]))).toEqual({ hache: 1 });
    expect(world.pieces).toEqual(loot.pieces);
    const found = Object.keys(world.trouvailles!).map((id) => REAL.trouvailles!.find((t) => t.id === id)!);
    expect(loot.trouvaille).toBe(true);
    expect(found.filter((t) => t.type === 'objet').map((t) => t.sources.includes('epave'))).toEqual([true]);
    expect(decodeSave(encodeSave(world, { x: 0, y: 0, zoom: 1 }))?.world.trouvailles).toEqual(world.trouvailles);
  });

  it('refuse sans outil, sans rien changer', () => {
    const { world, island, cells } = game('barque', []);
    expect(applyCommand(world, { type: 'removeTile', ...cells[0]! }, REAL)).toEqual({ ok: false, reason: 'missingTool' });
    expect(island.wreckAt(cells[0]!.x, cells[0]!.y)).not.toBeNull();
    expect(world.pieces ?? {}).toEqual({});
  });

  it('le butin ne donne aucun objet produisible', () => {
    for (const e of REAL.epaves!) expect(Object.keys(e.butin)).not.toContain('ressources');
  });

  it('une ancienne sauvegarde ne fait pas apparaître d’épave sous une construction', () => {
    const { world, cells } = game('barque', []);
    delete world.epaves;
    world.tiles[cells[1]!.y * world.grid.width + cells[1]!.x] = 1;
    const loaded = decodeSave(encodeSave(world, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(createIslandQuery(loaded, REAL)!.wreckAt(cells[0]!.x, cells[0]!.y)).toBeNull();
  });
});
