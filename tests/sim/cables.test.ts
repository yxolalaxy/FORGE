/** Câbles : pose, retrait, or, réseaux indépendants, une seule sorte de source. */
import { describe, expect, it } from 'vitest';
import { NATURE_WATER, NEW_GAME_GRID_SIZE, TILE_BELT } from '../../src/core/types';
import type { GameData, MachineState, TileCoord, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createPowerQuery, createWorld, natureAt, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { clone, handWorld, lineCells } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles());
const PRICE = REAL.balance.economy.cableCost;

/** Monde 24×12, forêt sur la ligne 1, tout recherché. */
function world(admin = false): WorldState {
  const w: WorldState = handWorld({ width: 24, height: 12 }, Array.from({ length: 24 }, (_, x) => ({ x, y: 1, k: 1 })));
  w.depositResources = ['foret'];
  w.gold = 1_000_000;
  w.research.done = REAL.research.map((r) => r.id);
  if (admin) w.admin = { unlimitedPower: false };
  return w;
}

function place(w: WorldState, machine: string, x: number, y: number): MachineState {
  expect(applyCommand(w, { type: 'placeMachine', machine, x, y, dir: 2 }, REAL)).toEqual({ ok: true });
  return w.machines[w.machines.length - 1]!;
}

/** Ligne horizontale ou verticale de cases, bornes comprises. */
function line(x0: number, y0: number, x1: number, y1: number): TileCoord[] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + Math.sign(x1 - x0) * i, y: y0 + Math.sign(y1 - y0) * i }));
}

const lay = (w: WorldState, cells: TileCoord[]) => applyCommand(w, { type: 'placeCables', cells }, REAL);
const cut = (w: WorldState, cells: TileCoord[]) => applyCommand(w, { type: 'removeCables', cells }, REAL);
const run = (w: WorldState, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, REAL);
};
const made = (m: MachineState): number => m.buffer.reduce((s, b) => s + b.count, 0);

describe('câbles — pose et retrait', () => {
  it('payés à la case (doublons et cases déjà câblées gratuits), remboursés de moitié', () => {
    const w = world();
    expect(lay(w, [...line(0, 0, 4, 0), { x: 0, y: 0 }]).ok).toBe(true);
    expect(w.gold).toBe(1_000_000 - 5 * PRICE);
    expect(lay(w, line(0, 0, 4, 0)).ok).toBe(true);
    expect(w.gold).toBe(1_000_000 - 5 * PRICE);
    expect(cut(w, line(0, 0, 1, 0)).ok).toBe(true);
    expect(w.gold).toBe(1_000_000 - 5 * PRICE + Math.floor((2 * PRICE) / 2));
    expect(cut(w, line(0, 0, 1, 0))).toEqual({ ok: false, reason: 'empty' });
  });

  it('refus sans aucun effet : tracé vide, hors grille, or insuffisant', () => {
    const w = world();
    w.gold = 3 * PRICE - 1;
    const before = clone(w);
    expect(lay(w, [])).toEqual({ ok: false, reason: 'emptyPath' });
    expect(lay(w, [{ x: 24, y: 0 }])).toEqual({ ok: false, reason: 'outOfBounds' });
    expect(lay(w, line(0, 0, 2, 0))).toEqual({ ok: false, reason: 'notEnoughGold' });
    expect(w).toEqual(before);
  });

  it('passent sous les tapis et les machines sans les gêner, et ne bloquent rien', () => {
    const w = world();
    applyCommand(w, { type: 'placeBelts', cells: lineCells(0, 5, 1, 4) }, REAL);
    place(w, 'labo', 5, 5);
    expect(lay(w, line(0, 5, 7, 5)).ok).toBe(true);
    expect(w.tiles[5 * 24]).toBe(TILE_BELT);
    expect(w.tiles[5 * 24 + 7]).toBe(0);
    place(w, 'labo', 7, 5);
    expect(applyCommand(w, { type: 'removeTile', x: 5, y: 5 }, REAL).ok).toBe(true);
    expect(w.cables[5 * 24 + 5]).toBe(1);
  });

  it('passent sous l’eau', () => {
    const w = createWorld(REAL, { seed: 1, size: NEW_GAME_GRID_SIZE, natural: true });
    let found: TileCoord | null = null;
    for (let y = 2488; y < 2512 && !found; y += 1) {
      for (let x = 2488; x < 2512; x += 1) if (natureAt(w, REAL, x, y) === NATURE_WATER) found = { x, y };
    }
    expect(lay(w, [found!]).ok).toBe(true);
  });
});

describe('câbles — réseaux', () => {
  it('sans câble, une machine électrique s’arrête ; reliée à une source, elle tourne', () => {
    const w = world();
    const m = place(w, 'extracteur-electrique', 1, 1);
    place(w, 'eolienne', 1, 4);
    run(w, 200);
    expect(made(m)).toBe(0);
    expect(w.power).toEqual({ capacityKw: 0, demandKw: 15, suppliedKw: 0 });
    lay(w, line(1, 1, 1, 4));
    run(w, 200);
    expect(made(m)).toBe(10);
    cut(w, [{ x: 1, y: 2 }]);
    const before = made(m);
    run(w, 200);
    expect(made(m)).toBe(before);
  });

  it('chaque réseau a sa propre offre, demande et son ralentissement', () => {
    const w = world();
    // Réseau A : roue (30 kW) pour 4 extracteurs (60 kW). Réseau B : éolienne (45 kW) pour 1.
    const a = [0, 2, 4, 6].map((x) => place(w, 'extracteur-electrique', x, 1));
    const b = place(w, 'extracteur-electrique', 12, 1);
    w.machines.push({ id: w.nextEntityId++, machine: 'roue-a-eau', x: 0, y: 3, dir: 0, progress: 0, input: [], buffer: [], recetteId: null });
    w.tiles[3 * 24] = 2;
    place(w, 'eolienne', 12, 3);
    lay(w, [...line(0, 3, 0, 1), ...line(0, 1, 6, 1)]);
    lay(w, line(12, 3, 12, 1));
    run(w, 200);
    const nets = createPowerQuery(w, REAL).networks();
    expect(nets.map((n) => [n.source, n.demandKw, n.capacityKw, n.suppliedKw])).toEqual([
      ['roue-a-eau', 60, 30, 30],
      ['eolienne', 15, 45, 15],
    ]);
    expect(a.map(made)).toEqual([5, 5, 5, 5]);
    expect(made(b)).toBe(10);
    expect(w.power).toEqual({ capacityKw: 75, demandKw: 75, suppliedKw: 45 });
  });

  it('refuse de mêler deux sortes de sources : en tirant un câble ou en posant une source', () => {
    const w = world();
    place(w, 'eolienne', 0, 5);
    place(w, 'panneau-solaire', 10, 5);
    place(w, 'eolienne', 0, 7);
    expect(lay(w, line(0, 5, 0, 7)).ok).toBe(true);
    expect(lay(w, line(8, 5, 10, 5)).ok).toBe(true);
    const before = clone(w);
    // Jonction des deux réseaux, même sans toucher directement les sources.
    expect(lay(w, line(0, 6, 8, 5 + 1))).toEqual({ ok: false, reason: 'mixedSources' });
    expect(w).toEqual(before);
    expect(applyCommand(w, { type: 'placeMachine', machine: 'machine-a-vapeur', x: 9, y: 5, dir: 0 }, REAL)).toEqual({
      ok: false,
      reason: 'mixedSources',
    });
    expect(applyCommand(w, { type: 'placeMachine', machine: 'panneau-solaire', x: 9, y: 5, dir: 0 }, REAL).ok).toBe(true);
  });

  it('l’énergie illimitée du mode admin alimente aussi les machines non câblées', () => {
    const w = world(true);
    const m = place(w, 'extracteur-electrique', 1, 1);
    applyCommand(w, { type: 'adminSetUnlimitedPower', enabled: true }, REAL);
    run(w, 200);
    expect(made(m)).toBe(10);
  });

  it('sauvegarde d’avant les câbles : se charge, les machines électriques attendent un câble ; puis déterministe', () => {
    const w = world();
    place(w, 'extracteur-electrique', 1, 1);
    place(w, 'eolienne', 1, 3);
    const text = JSON.parse(encodeSave(w, { x: 0, y: 0, zoom: 1 })) as { world: { cables?: unknown } };
    delete text.world.cables;
    const loaded = decodeSave(JSON.stringify(text))!.world;
    expect(loaded.cables).toEqual({});
    run(loaded, 100);
    expect(made(loaded.machines[0]!)).toBe(0);
    lay(loaded, line(1, 1, 1, 3));
    const copy = decodeSave(encodeSave(loaded, { x: 0, y: 0, zoom: 1 }))!.world;
    run(loaded, 300);
    run(copy, 300);
    expect(copy).toEqual(loaded);
  });
});
