/** Repères (ile.md, étape 10) et outils du mode admin. */
import { describe, expect, it } from 'vitest';
import { NATURE_OBSTACLE, NEW_GAME_GRID_SIZE, isResearchHidden } from '../../src/core/types';
import type { GameData } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld, missingTools } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const fresh = (admin = false) => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, admin, gold: 0 });
const parcelOf = (w: ReturnType<typeof fresh>, id: string) => {
  const island = createIslandQuery(w, REAL)!;
  const index = island.layout.parcels.findIndex((p) => p.repere?.id === id);
  const t = island.layout.tailleParcelle;
  const p = island.layout.parcels[index]!;
  const corner = { x: island.originX + p.x * t, y: island.originY + p.y * t };
  const cells = Array.from({ length: t * t }, (_, i) => ({ x: corner.x + (i % t), y: corner.y + Math.floor(i / t) }));
  return { island, index, block: () => cells.filter((c) => island.repereAt(c.x, c.y)) };
};

describe('repères', () => {
  it('place les dix repères, sur la terre', () => {
    const { island } = parcelOf(fresh(), 'grange');
    const placed = island.layout.parcels.filter((p) => p.repere);
    expect(placed).toHaveLength(REAL.reperes!.length);
    expect(placed.some((p) => p.mer)).toBe(false);
  });

  it('le forgeron caché apparaît au défrichage ; la visite révèle le niveau 3', () => {
    const w = fresh();
    const { index, block } = parcelOf(w, 'forge-forgeron');
    expect(w.island!.parcels[index]).toBe('cachee');
    expect(block()).toEqual([]);
    w.research.done = REAL.research.filter((r) => r.id !== 'niveau-3').map((r) => r.id);
    expect(isResearchHidden(w, REAL, 'niveau-3')).toBe(true);
    expect(applyCommand(w, { type: 'selectResearch', research: 'niveau-3' }, REAL)).toEqual({ ok: false, reason: 'researchLocked' });

    w.island!.parcels[index] = 'defrichee';
    const cells = block();
    expect(cells).toHaveLength(4);
    expect(createTerrain(w, REAL).natureAt(cells[0]!.x, cells[0]!.y)).toBe(NATURE_OBSTACLE);
    expect(w.reperes).toEqual({});
    expect(applyCommand(w, { type: 'visitRepere', ...cells[3]! }, REAL)).toEqual({ ok: true });
    expect(isResearchHidden(w, REAL, 'niveau-3')).toBe(false);
    expect(applyCommand(w, { type: 'selectResearch', research: 'niveau-3' }, REAL)).toEqual({ ok: true });
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))?.world.reperes).toEqual({ 'forge-forgeron': 1 });
  });

  it('ancienne sauvegarde : le bloc évite les constructions, la recherche acquise reste visible', () => {
    const w = fresh();
    const before = parcelOf(w, 'grange').block();
    delete w.reperes;
    const at = before[0]!.y * w.grid.width + before[0]!.x;
    w.tiles[at] = 1;
    w.research.done = ['stockage'];
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
    const after = parcelOf(loaded, 'grange').block();
    expect(after).toHaveLength(4);
    expect(after).not.toContainEqual(before[0]);
    expect(isResearchHidden(loaded, REAL, 'stockage')).toBe(false);
  });

  it('nomme l’outil manquant ; le mode admin les donne tous', () => {
    const w = fresh(true);
    const island = createIslandQuery(w, REAL)!;
    const index = w.island!.parcels.indexOf('reperee');
    const p = island.layout.parcels[index]!;
    const at = { x: island.originX + p.x * 12, y: island.originY + p.y * 12 };
    expect(applyCommand(w, { type: 'clearParcel', ...at }, REAL)).toEqual({ ok: false, reason: 'missingTool' });
    expect(missingTools(w, REAL, at.x, at.y, true)).toHaveLength(1);
    expect(applyCommand(w, { type: 'adminSetTools', enabled: true }, REAL)).toEqual({ ok: true });
    expect(missingTools(w, REAL, at.x, at.y, true)).toEqual([]);
    expect(applyCommand(w, { type: 'clearParcel', ...at }, REAL)).not.toEqual({ ok: false, reason: 'missingTool' });
    expect(applyCommand(fresh(), { type: 'adminSetTools', enabled: true }, REAL)).toEqual({ ok: false, reason: 'adminDisabled' });
  });
});
