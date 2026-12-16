/** Archipel (archipel.md, étape 1) : géométrie, ponts, emplacements réservés, départ. */
import { describe, expect, it } from 'vitest';
import { NEW_GAME_GRID_SIZE, TILE_MACHINE } from '../../src/core/types';
import type { GameData } from '../../src/core/types';
import { archipelagoLand, buildArchipelago, centreOf } from '../../src/sim/archipelago';
import { applyCommand, buildGameData, createIslandQuery, createWorld } from '../../src/sim/index';
import { depositAt } from '../../src/sim/terrain';
import carte from '../../data/carte.json';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const DEF = REAL.island!;
const T = DEF.tailleParcelle;
const LAND = archipelagoLand(DEF);
const owner = (x: number, y: number): number => (x < 0 || y < 0 || x >= LAND.largeur || y >= LAND.hauteur ? -1 : LAND.owner[y * LAND.largeur + x]!);
const indexOf = (id: string): number => DEF.emplacements.findIndex((e) => e.id === id);

function newGame() {
  const world = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 1_000_000 });
  const island = createIslandQuery(world, REAL)!;
  return { world, island };
}

describe('archipel — géométrie', () => {
  it('grille rectangulaire de 17 × 15 zones de 20 cases', () => {
    expect([LAND.largeur, LAND.hauteur]).toEqual([340, 300]);
    expect([REAL.map!.largeur, REAL.map!.hauteur]).toEqual([340, 300]);
  });

  it('centres des emplacements de la spec', () => {
    const at = (id: string) => centreOf(DEF, DEF.emplacements[indexOf(id)]!);
    expect(at('1')).toEqual({ x: 50, y: 150 });
    expect(at('4')).toEqual({ x: 290, y: 150 });
    expect(at('centre')).toEqual({ x: 170, y: 150 });
    expect(at('A')).toEqual({ x: 20, y: 20 });
    expect(at('B')).toEqual({ x: 20, y: 280 });
  });

  it('21 zones par île hors rivages ; rivages d’environ 55 cases de terre', () => {
    for (const e of DEF.emplacements.filter((m) => m.zones === 5)) {
      const k = indexOf(e.id);
      let zones = 0;
      for (let zy = 0; zy < 5; zy += 1) {
        for (let zx = 0; zx < 5; zx += 1) {
          let cells = 0;
          for (let y = 0; y < T; y += 1) for (let x = 0; x < T; x += 1) if (owner((e.coin[0] + zx) * T + x, (e.coin[1] + zy) * T + y) === k) cells += 1;
          const corner = (zx === 0 || zx === 4) && (zy === 0 || zy === 4);
          if (corner) expect(cells, `rivage ${e.id} ${zx},${zy}`).toBeGreaterThan(20);
          if (corner) expect(cells).toBeLessThan(80);
          else if (cells > 0) zones += 1;
        }
      }
      expect(zones, `île ${e.id}`).toBe(21);
    }
  });

  it('chaque pont relie deux terres et couvre 20 cases de mer (l’annexe, davantage)', () => {
    for (const b of DEF.ponts) {
      const horizontal = b.x[1] - b.x[0] > b.y[1] - b.y[0];
      const length = horizontal ? b.x[1] - b.x[0] + 1 : b.y[1] - b.y[0] + 1;
      if (b.vers === 'A') expect(length).toBeGreaterThanOrEqual(20);
      else expect(length).toBe(20);
      for (let y = b.y[0]; y <= b.y[1]; y += 1) for (let x = b.x[0]; x <= b.x[1]; x += 1) expect(owner(x, y), `pont ${b.de}→${b.vers} (${x}, ${y})`).toBe(-1);
      const ends = horizontal
        ? [[b.x[0] - 1, b.y[0]], [b.x[0] - 1, b.y[1]], [b.x[1] + 1, b.y[0]], [b.x[1] + 1, b.y[1]]]
        : [[b.x[0], b.y[0] - 1], [b.x[1], b.y[0] - 1], [b.x[0], b.y[1] + 1], [b.x[1], b.y[1] + 1]];
      const islands = new Set(ends.map(([x, y]) => owner(x!, y!)));
      expect(islands.has(-1), `pont ${b.de}→${b.vers}`).toBe(false);
      expect(islands).toEqual(new Set([indexOf(b.de), indexOf(b.vers)]));
    }
  });

  it('côte irrégulière : même graine → même carte ; autre graine → autre côte', () => {
    const again = buildGameData(realFiles(true)).map!;
    expect(again.terrain).toEqual(REAL.map!.terrain);
    expect(again.zone).toEqual(REAL.map!.zone);
    const other = archipelagoLand({ ...DEF, graine: DEF.graine + 1 });
    expect([...other.owner]).not.toEqual([...LAND.owner]);
    // Jamais plus de 3 cases retirées : un disque de rayon 47 reste entier.
    const c = centreOf(DEF, DEF.emplacements[0]!);
    for (let y = c.y - 47; y < c.y + 47; y += 1) {
      for (let x = Math.max(0, c.x - 47); x < c.x + 47; x += 1) if (Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) <= 47) expect(owner(x, y)).toBe(0);
    }
  });

  it('les terrains viennent de carte.json', () => {
    expect(() => buildArchipelago(DEF, {}, REAL.eras)).toThrow(/terrain/);
    expect(buildArchipelago(DEF, carte.terrains as Parameters<typeof buildArchipelago>[1], REAL.eras).terrains.length).toBeGreaterThan(3);
  });
});

describe('archipel — partie neuve', () => {
  it('seule la zone de départ est défrichée, ses voisines sont repérées', () => {
    const { world, island } = newGame();
    const { layout } = island;
    const cleared = layout.parcels.flatMap((_, i) => (island.stateOf(i) === 'defrichee' ? [i] : []));
    expect(cleared).toEqual([layout.depart]);
    const spotted = layout.parcels.flatMap((_, i) => (island.stateOf(i) === 'reperee' ? [i] : [])).sort((a, b) => a - b);
    expect(spotted).toEqual([...layout.zones.voisines[layout.depart]!].sort((a, b) => a - b));
    expect(world.island!.parcels.length).toBe(layout.parcels.length);
  });

  it('la zone de départ contient du bois, de la pierre et de l’argile', () => {
    const { world, island } = newGame();
    const found = new Set<string>();
    const z = island.layout.depart;
    for (let y = 0; y < world.grid.height; y += 1) {
      for (let x = 0; x < world.grid.width; x += 1) {
        if (island.parcelAt(x, y) !== z) continue;
        const d = depositAt(world, REAL, x, y);
        if (d > 0) found.add(world.depositResources[d - 1]!);
      }
    }
    expect([...found].sort()).toEqual(['foret', 'glaisiere', 'roche']);
  });

  it('îles 1 à 3 faites, les autres emplacements réservés', () => {
    const { island } = newGame();
    const isles = new Map<string, { ere: string | null; reservee: boolean }>();
    for (const p of island.layout.parcels) if (p.ile !== undefined) isles.set(p.ile, { ere: p.ere, reservee: p.reservee === true });
    expect(isles.get('1')).toEqual({ ere: 'artisanat', reservee: false });
    expect(isles.get('2')).toEqual({ ere: 'fer', reservee: false });
    expect(isles.get('3')).toEqual({ ere: 'industrielle', reservee: false });
    expect(isles.get('A')).toEqual({ ere: 'fer', reservee: false });
    for (const id of ['4', '5', '6', 'centre', 'B']) expect(isles.get(id), id).toEqual({ ere: null, reservee: true });
  });

  it('un emplacement réservé : aucun contenu, refuse défrichage et pose, même repéré de force', () => {
    const { world, island } = newGame();
    const index = island.layout.parcels.findIndex((p) => p.ile === '4' && !p.rivage);
    const p = island.layout.parcels[index]!;
    expect(p.obstacles).toEqual([]);
    expect(p.repere).toBeUndefined();
    expect(p.gisement).toBeNull();
    expect(island.stateOf(index)).toBe('cachee');
    const at = { x: island.originX + p.centre!.x, y: island.originY + p.centre!.y };
    expect(applyCommand(world, { type: 'clearParcel', ...at }, REAL).ok).toBe(false);
    world.island!.parcels[index] = 'reperee';
    expect(applyCommand(world, { type: 'clearParcel', ...at }, REAL).ok).toBe(false);
    expect(applyCommand(world, { type: 'placeMachine', machine: 'extracteur', ...at, dir: 0 }, REAL).ok).toBe(false);
    expect(world.tiles[at.y * world.grid.width + at.x] ?? 0).not.toBe(TILE_MACHINE);
    // L'admin ne défriche pas non plus les emplacements réservés.
    world.admin = { unlimitedPower: false };
    applyCommand(world, { type: 'adminClearIsland' }, REAL);
    expect(island.stateOf(index)).not.toBe('defrichee');
  });

  it('un rivage se défriche gratuitement avec sa première voisine', () => {
    const { world, island } = newGame();
    const { layout } = island;
    const rivage = layout.parcels.findIndex((p) => p.ile === '1' && p.rivage);
    const next = layout.zones.voisines[rivage]!.find((o) => !layout.parcels[o]!.rivage)!;
    expect(island.stateOf(rivage)).not.toBe('defrichee');
    world.island!.parcels[next] = 'reperee';
    world.pieces = { rivet: 100 };
    world.machines.push({ id: world.nextEntityId++, machine: 'entrepot', x: 0, y: 0, dir: 0, progress: 0, buffer: [{ item: 'planche', count: 100 }, { item: 'hache', count: 1 }], input: [], recetteId: null });
    const c = layout.parcels[next]!.centre!;
    expect(applyCommand(world, { type: 'clearParcel', x: island.originX + c.x, y: island.originY + c.y }, REAL)).toEqual({ ok: true });
    expect(island.stateOf(rivage)).toBe('defrichee');
    expect(layout.parcels[rivage]!.obstacles).toEqual([]);
  });
});
