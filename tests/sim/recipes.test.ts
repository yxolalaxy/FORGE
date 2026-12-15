/** Machines multi-recettes : choix, entrées, sorties alternées, plans, anciennes parties. */
import { describe, expect, it } from 'vitest';
import { BELT_UNITS_PER_TILE, storedCount, TILE_MACHINE } from '../../src/core/types';
import type { MachineState, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { captureBlueprint } from '../../src/sim/blueprint';
import { offerToCrafter } from '../../src/sim/crafters';
import { applyCommand, buildGameData, createWorld, step } from '../../src/sim/index';
import { beltItemCount, injectItems, placeLine, segmentOf } from '../fixtures/belts';
import { handWorld, lineCells } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const DATA = buildGameData(realFiles(true));

function place(w: WorldState, machine: string, x = 3, y = 1): MachineState {
  expect(applyCommand(w, { type: 'placeMachine', machine, x, y, dir: 1 }, DATA)).toEqual({ ok: true });
  return w.machines[w.machines.length - 1]!;
}

function world(): WorldState {
  const w = handWorld({ width: 16, height: 6 });
  w.research.done = DATA.research.map((r) => r.id);
  w.gold = 1_000_000;
  return w;
}

const feed = (m: MachineState, item: string): boolean => offerToCrafter(m, item, DATA.balance.machines[m.machine]!, DATA);

describe('sim — machines multi-recettes', () => {
  it('à la pose : la 1re recette débloquée', () => {
    expect(place(world(), 'four').recetteId).toBe('charbon-de-bois');
    const w = world();
    w.research.done = ['four', 'cuve'];
    expect(place(w, 'four').recetteId).toBe('charbon-de-bois');
  });

  it('verre : deux tapis, tampons de 2 × la quantité, objet hors recette laissé sur le tapis', () => {
    const w = world();
    const m = place(w, 'four');
    expect(applyCommand(w, { type: 'setRecipe', x: m.x, y: m.y, recipe: 'verre' }, DATA)).toEqual({ ok: true });
    expect(['sable', 'sable', 'sable', 'sable', 'sable'].map((i) => feed(m, i))).toEqual([true, true, true, true, false]);
    expect([feed(m, 'potasse'), feed(m, 'chaux'), feed(m, 'bois')]).toEqual([true, true, false]);
    for (let t = 0; t < 200; t += 1) step(w, DATA);
    expect(m.buffer).toEqual([{ item: 'verre', count: 1 }]);
    // Les deux cases de la face arrière nourrissent la machine.
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    placeLine(w, lineCells(0, 2, 1, 3), DATA);
    for (const [y, item] of [[1, 'sable'], [2, 'potasse']] as const) injectItems(w, segmentOf(w, 0, y), [item], [3 * BELT_UNITS_PER_TILE]);
    for (let t = 0; t < 5; t += 1) step(w, DATA);
    expect(beltItemCount(w)).toBe(0);
    expect(m.input).toEqual(expect.arrayContaining([expect.objectContaining({ item: 'potasse' })]));
  });

  it('changer de recette : progression à 0, tampons rendus au stock', () => {
    const w = world();
    const m = place(w, 'four');
    m.input = [{ item: 'bois', count: 3 }];
    m.buffer = [{ item: 'cendres', count: 2 }];
    m.progress = 7;
    expect(applyCommand(w, { type: 'setRecipe', x: m.x, y: m.y, recipe: 'chaux' }, DATA)).toEqual({ ok: true });
    expect(m).toMatchObject({ recetteId: 'chaux', progress: 0, input: [], buffer: [] });
    expect(w.reserve).toEqual({ bois: 3, cendres: 2 });
    expect(storedCount(w, DATA, 'bois')).toBe(3);
  });

  it('recette d’une autre machine ou pas débloquée : refusée', () => {
    const w = world();
    const m = place(w, 'four');
    const f = place(w, 'forge', 8, 1);
    w.research.done = [];
    expect(applyCommand(w, { type: 'setRecipe', x: m.x, y: m.y, recipe: 'planches' }, DATA)).toEqual({ ok: false, reason: 'locked' });
    // Recette avancée : attend sa recherche au labo.
    expect(applyCommand(w, { type: 'setRecipe', x: f.x, y: f.y, recipe: 'tuyau' }, DATA)).toEqual({ ok: false, reason: 'locked' });
  });

  it('plusieurs extrants : ils sortent en alternance', () => {
    const w = world();
    const m = place(w, 'four');
    placeLine(w, lineCells(5, 1, 1, 8), DATA);
    m.buffer = [{ item: 'charbon-de-bois', count: 2 }, { item: 'cendres', count: 2 }];
    for (let t = 0; t < 200; t += 1) step(w, DATA);
    const out = [...w.belts[segmentOf(w, 5, 1)]!.items];
    expect(out).toEqual(['charbon-de-bois', 'cendres', 'charbon-de-bois', 'cendres']);
  });

  it('le plan copie la recette', () => {
    const w = world();
    const m = place(w, 'four');
    applyCommand(w, { type: 'setRecipe', x: m.x, y: m.y, recipe: 'chaux' }, DATA);
    const plan = captureBlueprint(w, { x: 3, y: 1 }, { x: 4, y: 2 })!;
    expect(applyCommand(w, { type: 'pasteBlueprint', blueprint: plan, x: 9, y: 1 }, DATA)).toEqual({ ok: true });
    expect(w.machines[1]!.recetteId).toBe('chaux');
  });

  it('une ancienne sauvegarde (`recipe`) se charge et garde sa recette', () => {
    const w = createWorld(DATA, { size: { width: 16, height: 16 }, seed: 1 });
    w.machines.push({ id: w.nextEntityId++, machine: 'four', x: 1, y: 1, dir: 1, progress: 0, input: [], buffer: [], recetteId: 'briques' });
    w.tiles[1 * 16 + 1] = TILE_MACHINE;
    const text = encodeSave(w, { x: 0, y: 0, zoom: 1 }).replace('"recetteId"', '"recipe"');
    expect(decodeSave(text)?.world.machines[0]).toMatchObject({ recetteId: 'briques' });
  });
});
