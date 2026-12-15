/** Île en parcelles (ile.md, étape 4) : grille, brouillard, construction limitée. */
import { describe, expect, it } from 'vitest';
import { NATURE_OBSTACLE, NATURE_WATER, NEW_GAME_GRID_SIZE, TILE_BELT, TILE_BLOCK } from '../../src/core/types';
import type { Blueprint, Command, GameData, IslandDef, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createWorld, depositAt, islandLayout, natureAt } from '../../src/sim/index';
import { extractableResource } from '../../src/sim/terrain';
import { costLines } from '../../src/ui/researchTree';
import { decodeSave, encodeSave } from '../../src/save/index';
import { isBeltPlaceable, extendBeltPath } from '../../src/input/beltPath';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const DEF = REAL.island as IslandDef;
const T = DEF.tailleParcelle;
const LAYOUT = islandLayout(REAL)!;
/** Case de départ (zone de départ, île 1). */
const C = REAL.map!.depart.x;
const CY = REAL.map!.depart.y;
/** Rangée de la zone de départ libre sur ses 3 dernières cases à l'est (bord du brouillard). */
const FY = ((): number => {
  const w = createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true });
  for (let y = CY - 8; y < CY + 8; y += 1) if ([T - 3, T - 2, T - 1, T, T + 1].every((x) => natureAt(w, REAL, x, y) === 0)) return y;
  throw new Error('aucune rangée libre');
})();
/** Une case de mer, hors de toute île. */
const SEA = { x: 10, y: 100 };

const newGame = (admin = false): WorldState =>
  createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, admin, gold: 1_000_000 });

const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};

describe('grille de zones', () => {
  it('même graine = même carte', () => {
    expect(buildGameData(realFiles(true)).map).toEqual(REAL.map);
  });

  it('gisements et obstacles tirés dans la table de leur île ; icône du gisement', () => {
    for (const p of LAYOUT.parcels) {
      const isle = DEF.iles.find((i) => i.emplacement === p.ile);
      if (p.mer || isle === undefined) continue;
      expect(p.ere).toBe(isle.ere);
      expect(p.obstacles.length).toBeLessThanOrEqual(isle.nombreObstacles.max);
      for (const o of p.obstacles) expect(isle.obstacles.map((r) => r.type)).toContain(o.type);
      if (p.speciale !== null || p.repere !== undefined || p.rivage) continue;
      if (p.gisement !== null) expect(isle.gisements.map((g) => g.ressource)).toContain(p.gisement);
      expect(p.icone).toBe(DEF.icones[p.gisement ?? ''] ?? DEF.icones.defaut);
    }
  });

  it('refuse une icône sans défaut et une île sans coût de défrichage', () => {
    const files = realFiles();
    delete (files.island as { icones: Record<string, string> }).icones.defaut;
    delete (files.islandBalance as { coutDefrichage: Record<string, unknown> }).coutDefrichage['2'];
    expect(() => buildGameData(files)).toThrow(/defaut[\s\S]*coutDefrichage\.2/);
  });
});

describe('état de départ', () => {
  it('sans l’option (bancs d’essai) : pas d’île, tout reste constructible', () => {
    const w = createWorld(REAL, { size: NEW_GAME_GRID_SIZE, natural: true });
    expect(w.island).toBeUndefined();
    expect(createIslandQuery(w, REAL)).toBeNull();
  });

  it('la mer est de l’eau', () => {
    const w = newGame();
    expect(natureAt(w, REAL, SEA.x, SEA.y)).toBe(NATURE_WATER);
  });
});

describe('construction limitée aux parcelles défrichées', () => {
  /** Première case à l'est de la zone de départ (zone repérée). */
  const fogX = (w: WorldState): number => w.island!.x + T;

  it('tapis : accepté au départ, refusé dans le brouillard et en mer, tout ou rien', () => {
    const w = newGame();
    expect(run(w, { type: 'placeBelts', cells: [{ x: C, y: CY, dir: 1 }] })).toBe('ok');
    const x = fogX(w);
    const before = JSON.stringify(w);
    expect(run(w, { type: 'placeBelts', cells: [{ x: x - 1, y: FY, dir: 1 }, { x, y: FY, dir: 1 }] })).toBe('notCleared');
    expect(run(w, { type: 'placeBelts', cells: [{ ...SEA, dir: 1 }] })).toBe('sea');
    expect(JSON.stringify(w)).toBe(before);
  });

  it('machine : toute l’emprise doit être défrichée', () => {
    const w = newGame(true);
    expect(run(w, { type: 'adminUnlockResearch' })).toBe('ok');
    const big = REAL.machines.find((m) => (m.size ?? 1) >= 2)!;
    expect(run(w, { type: 'placeMachine', machine: big.id, x: fogX(w) - 1, y: FY, dir: 1 })).toBe('notCleared');
    expect(run(w, { type: 'placeMachine', machine: big.id, ...SEA, dir: 1 })).toBe('sea');
  });

  it('bloc, splitter, souterrain, câbles, démolition : refusés hors des parcelles défrichées', () => {
    const w = newGame(true);
    expect(run(w, { type: 'adminUnlockResearch' })).toBe('ok');
    const x = fogX(w);
    expect(run(w, { type: 'placeTile', x, y: FY })).toBe('notCleared');
    expect(run(w, { type: 'removeTile', x, y: FY })).toBe('notCleared');
    expect(run(w, { type: 'placeSplitter', x, y: FY, dir: 1 })).toBe('notCleared');
    expect(run(w, { type: 'placeTunnel', from: { x: x - 2, y: FY }, to: { x: x + 1, y: FY } })).toBe('notCleared');
    expect(run(w, { type: 'placeCables', cells: [{ x: x - 1, y: FY }, { x, y: FY }] })).toBe('notCleared');
    expect(run(w, { type: 'removeCables', cells: [{ x, y: FY }] })).toBe('notCleared');
    expect(run(w, { type: 'removeArea', from: { x, y: FY }, to: { x: x + 3, y: FY + 3 } })).toBe('notCleared');
    // Une zone à cheval ne démolit que la partie défrichée.
    expect(run(w, { type: 'placeTile', x: C, y: FY })).toBe('ok');
    expect(run(w, { type: 'removeArea', from: { x: C, y: FY }, to: { x: x + 3, y: FY } })).toBe('ok');
    expect(w.tiles[FY * w.grid.width + C] ?? 0).toBe(0);
  });

  it('plan collé : refusé s’il déborde dans le brouillard, monde intact', () => {
    const w = newGame();
    const plan: Blueprint = { blocks: [], belts: [{ x: 0, y: 0, dir: 1 }, { x: 1, y: 0, dir: 1 }], splitters: [], tunnels: [], machines: [] };
    const before = JSON.stringify(w);
    expect(run(w, { type: 'pasteBlueprint', blueprint: plan, x: fogX(w) - 1, y: FY })).toBe('notCleared');
    expect(JSON.stringify(w)).toBe(before);
    expect(run(w, { type: 'pasteBlueprint', blueprint: plan, x: C, y: FY })).toBe('ok');
    expect(w.tiles[FY * w.grid.width + C + 1]).toBe(TILE_BELT);
  });

  it('admin : tout défricher ouvre le brouillard (pas la mer ni les emplacements réservés) ; refusé hors admin', () => {
    const plain = newGame();
    expect(run(plain, { type: 'adminClearIsland' })).toBe('adminDisabled');
    const w = newGame(true);
    expect(run(w, { type: 'adminClearIsland' })).toBe('ok');
    expect(run(w, { type: 'adminClearIsland' })).toBe('empty');
    LAYOUT.parcels.forEach((p, i) => expect(w.island!.parcels[i]).toBe(p.mer || p.reservee ? 'cachee' : 'defrichee'));
    expect(run(w, { type: 'placeTile', x: fogX(w), y: FY })).not.toBe('notCleared');
    expect(run(w, { type: 'placeTile', ...SEA })).toBe('sea');
  });
});

describe('aperçu et sauvegarde', () => {
  it('un tracé de tapis s’arrête au bord du brouillard (case bloquée en rouge)', () => {
    const w = newGame();
    const q = createIslandQuery(w, REAL)!;
    const x = w.island!.x + T;
    expect(isBeltPlaceable(w, x, FY, undefined, q.buildable)).toBe(false);
    expect(isBeltPlaceable(w, x - 1, FY, undefined, q.buildable)).toBe(true);
    const r = extendBeltPath([{ x: x - 2, y: FY }], { x: x + 2, y: FY }, w, undefined, (cx, cy) => isBeltPlaceable(w, cx, cy, undefined, q.buildable));
    expect(r.path).toHaveLength(2);
    expect(r.blocked).toEqual({ x, y: FY });
  });

  it('l’état de l’île est sauvegardé et relu ; un état inconnu rend la sauvegarde illisible', () => {
    const w = newGame(true);
    run(w, { type: 'adminClearIsland' });
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(loaded?.world.island).toEqual(w.island);
    const bad = JSON.parse(encodeSave(w, { x: 0, y: 0, zoom: 1 })) as { world: { island: { parcels: string[] } } };
    bad.world.island.parcels[0] = 'brumeuse';
    expect(decodeSave(JSON.stringify(bad))).toBeNull();
  });
});

describe('obstacles des parcelles', () => {
  /** Première case à obstacle d'une parcelle défrichée. */
  const find = (w: WorldState): { x: number; y: number } => {
    const q = createIslandQuery(w, REAL)!;
    for (let y = CY - T; y < CY + T; y += 1) {
      for (let x = 0; x < T; x += 1) {
        if (q.buildable(x, y) && !q.repereAt(x, y) && natureAt(w, REAL, x, y) === NATURE_OBSTACLE) return { x, y };
      }
    }
    throw new Error('aucun obstacle');
  };

  it('bloque les tapis ; se retire avec l’outil et donne 2 à 5 pièces', () => {
    const w = newGame();
    const at = find(w);
    expect(run(w, { type: 'placeBelts', cells: [{ ...at, dir: 1 }] })).toBe('occupied');
    expect(run(w, { type: 'removeArea', from: at, to: at })).toBe('empty');
    expect(run(w, { type: 'removeTile', ...at })).toBe('missingTool');
    w.machines.push({ id: w.nextEntityId++, machine: 'entrepot', x: 0, y: 0, dir: 0, progress: 0, buffer: [{ item: 'hache', count: 1 }], input: [], recetteId: null });
    expect(run(w, { type: 'removeTile', ...at })).toBe('ok');
    const gained = Object.values(w.pieces ?? {}).reduce((a, b) => a + b, 0);
    expect(gained).toBeGreaterThanOrEqual(2);
    expect(gained).toBeLessThanOrEqual(5);
    expect(natureAt(w, REAL, at.x, at.y)).toBe(0);
    expect(run(w, { type: 'undo' })).toBe('nothingToUndo');
  });

  it('une sauvegarde d’avant les obstacles n’en fait pas apparaître sous une construction', () => {
    const w = newGame();
    const at = find(w);
    const i = at.y * w.grid.width + at.x;
    delete w.obstacles;
    w.tiles[i] = TILE_BLOCK;
    const loaded = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(loaded?.world.cleared?.[i]).toBe(1);
  });
});

describe('contenu des zones spéciales', () => {
  const of = (type: string): number => LAYOUT.parcels.findIndex((p) => p.speciale === type);
  /** Coin de la zone (origine de son contenu) et une case sûre de la zone. */
  const origin = (w: WorldState, z: number) => ({ x: w.island!.x + LAYOUT.parcels[z]!.x, y: w.island!.y + LAYOUT.parcels[z]!.y });
  const inside = (w: WorldState, z: number) => ({ x: w.island!.x + LAYOUT.parcels[z]!.centre!.x, y: w.island!.y + LAYOUT.parcels[z]!.centre!.y });

  it('gisement : visible dès le repérage, extrait seulement après sa recherche', () => {
    const w = newGame();
    const index = of('gisement');
    const at = { x: origin(w, index).x + T / 2, y: origin(w, index).y + T / 2 };
    const def = REAL.machines.find((m) => m.id === 'extracteur')!;
    const query = createIslandQuery(w, REAL)!;
    // Île 2, derrière le pont : repérée de force.
    w.island!.parcels[index] = 'reperee';
    expect(depositAt(w, REAL, at.x, at.y)).toBeGreaterThan(0);
    expect(extractableResource(w, REAL, def, at.x, at.y, 1)).toBeUndefined();
    expect(query.marker(index)).toBe('');
    w.research.done.push('siderurgie');
    expect(extractableResource(w, REAL, def, at.x, at.y, 1)).toBe('mine-fer');
    expect(query.marker(index)).toBe('');
  });

  it('ruine : une seule fouille, des pièces et un coût de recherche baissé', () => {
    const w = newGame();
    const index = of('ruine');
    const at = inside(w, index);
    expect(run(w, { type: 'searchRuin', ...at })).toBe('empty');
    w.island!.parcels[index] = 'defrichee';
    const before = costLines(w, REAL, 'siderurgie').map((c) => c.need);
    expect(run(w, { type: 'searchRuin', ...at })).toBe('ok');
    expect(w.pieces).toEqual({ rivet: 25, engrenage: 8 });
    expect(costLines(w, REAL, 'siderurgie').map((c) => c.need)).toEqual(before.map((n) => Math.ceil(n / 2)));
    expect(run(w, { type: 'searchRuin', ...at })).toBe('empty');
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))?.world.fragments).toEqual({ siderurgie: 50 });
  });

  it('rivière : de l’eau d’un bord à l’autre de la zone', () => {
    const w = newGame();
    const at = origin(w, of('riviere'));
    for (let dx = 0; dx < T; dx += 1) {
      const wet = Array.from({ length: T }, (_, dy) => natureAt(w, REAL, at.x + dx, at.y + dy)).filter((n) => n === NATURE_WATER);
      expect(wet.length).toBeGreaterThan(0);
    }
  });
});
