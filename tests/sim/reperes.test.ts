/** Repères (ile.md, étape 10) et outils du mode admin. */
import { describe, expect, it } from 'vitest';
import { NATURE_OBSTACLE, NEW_GAME_GRID_SIZE, isResearchHidden, parcelReperes } from '../../src/core/types';
import type { GameData } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld, missingTools } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const fresh = (admin = false) => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, admin, gold: 0 });
const parcelOf = (w: ReturnType<typeof fresh>, id: string) => {
  const island = createIslandQuery(w, REAL)!;
  const index = island.layout.parcels.findIndex((p) => parcelReperes(p).some((r) => r.id === id));
  const p = island.layout.parcels[index]!;
  const at = parcelReperes(p).find((r) => r.id === id)!;
  // Autour du coin du bloc : 6 × 6 cases.
  const corner = { x: island.originX + p.x + at.x - 2, y: island.originY + p.y + at.y - 2 };
  const cells = Array.from({ length: 36 }, (_, i) => ({ x: corner.x + (i % 6), y: corner.y + Math.floor(i / 6) }));
  return { island, index, block: () => cells.filter((c) => island.repereAt(c.x, c.y)) };
};

describe('repères', () => {
  it('place les repères des îles, sur la terre', () => {
    const { island } = parcelOf(fresh(), 'grange');
    const placed = island.layout.parcels.flatMap((p) => parcelReperes(p).map(() => p));
    expect(placed).toHaveLength(REAL.reperes!.filter((r) => r.ile !== undefined).length);
    expect(placed.some((p) => p.mer)).toBe(false);
    // Zone de départ : les 5 maisons obligatoires.
    const start = island.layout.parcels[island.layout.depart]!;
    expect(parcelReperes(start).map((r) => r.id).sort()).toEqual(['cabane-bucheron', 'cabane-naufrage', 'cabane-outilleur', 'echoppe', 'grange']);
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
    expect(cells.length).toBe(4);
    expect(cells).toHaveLength(4);
    expect(createTerrain(w, REAL).natureAt(cells[0]!.x, cells[0]!.y)).toBe(NATURE_OBSTACLE);
    expect(w.reperes).toEqual({});
    expect(applyCommand(w, { type: 'visitRepere', ...cells[3]! }, REAL)).toEqual({ ok: true });
    expect(isResearchHidden(w, REAL, 'niveau-3')).toBe(false);
    expect(applyCommand(w, { type: 'selectResearch', research: 'niveau-3' }, REAL)).toEqual({ ok: true });
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))?.world.reperes).toEqual({ 'forge-forgeron': 1 });
  });

  it('nomme l’outil manquant ; le mode admin les donne tous', () => {
    const w = fresh(true);
    const island = createIslandQuery(w, REAL)!;
    const index = w.island!.parcels.indexOf('reperee');
    const p = island.layout.parcels[index]!;
    const at = { x: island.originX + p.centre!.x, y: island.originY + p.centre!.y };
    expect(applyCommand(w, { type: 'clearParcel', ...at }, REAL)).toEqual({ ok: false, reason: 'missingTool' });
    expect(missingTools(w, REAL, at.x, at.y, true)).toHaveLength(1);
    expect(applyCommand(w, { type: 'adminSetTools', enabled: true }, REAL)).toEqual({ ok: true });
    expect(missingTools(w, REAL, at.x, at.y, true)).toEqual([]);
    expect(applyCommand(w, { type: 'clearParcel', ...at }, REAL)).not.toEqual({ ok: false, reason: 'missingTool' });
    expect(applyCommand(fresh(), { type: 'adminSetTools', enabled: true }, REAL)).toEqual({ ok: false, reason: 'adminDisabled' });
  });
});
