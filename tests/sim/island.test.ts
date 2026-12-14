/** Île en parcelles (ile.md, étape 4) : grille, brouillard, construction limitée. */
import { describe, expect, it } from 'vitest';
import { NATURE_OBSTACLE, NATURE_WATER, NEW_GAME_GRID_SIZE, TILE_BELT, TILE_BLOCK } from '../../src/core/types';
import type { Blueprint, Command, GameData, IslandDef, ParcelState, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, buildIsland, createIslandQuery, createWorld, depositAt, islandLayout, natureAt } from '../../src/sim/index';
import { extractableResource } from '../../src/sim/terrain';
import { costLines } from '../../src/ui/researchTree';
import { decodeSave, encodeSave } from '../../src/save/index';
import { isBeltPlaceable, extendBeltPath } from '../../src/input/beltPath';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const DEF = REAL.island as IslandDef;
const T = DEF.tailleParcelle;
/** Centre de la grille = centre de la parcelle de départ. */
const C = NEW_GAME_GRID_SIZE.width / 2;

const newGame = (admin = false): WorldState =>
  createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, admin, gold: 1_000_000 });

const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};

/** Parcelles (coordonnées de parcelle) de la vue de départ. */
const start = DEF.speciales.find((s) => s.type === 'depart')!;

describe('grille de parcelles', () => {
  it('même graine = même île ; autre graine = autre côte', () => {
    expect(buildIsland(DEF)).toEqual(buildIsland(structuredClone(DEF)));
    const other = buildIsland({ ...DEF, graine: DEF.graine + 1 });
    expect(other.parcels.map((p) => p.mer)).not.toEqual(buildIsland(DEF).parcels.map((p) => p.mer));
  });

  it('taille², spéciales à leur place, mer seulement sur l’anneau extérieur', () => {
    const layout = buildIsland(DEF);
    const n = DEF.taille;
    const outer = (n - 1) / 2;
    expect(layout.parcels).toHaveLength(n * n);
    expect(layout.parcels[layout.depart]).toMatchObject({ x: start.x, y: start.y, speciale: 'depart', mer: false, icone: DEF.icones.depart });
    expect(layout.parcels[layout.pasDeTir]).toMatchObject({ x: outer, y: outer, speciale: 'pasDeTir', anneau: 0 });
    const sea = layout.parcels.filter((p) => p.mer);
    expect(sea.length).toBeGreaterThan(0);
    for (const p of sea) {
      expect(p.anneau).toBe(outer);
      expect(Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y))).toBeGreaterThan(1);
    }
    // Gisements et obstacles tirés dans la table de leur anneau.
    for (const p of layout.parcels) {
      const ring = DEF.anneaux.find((r) => r.anneau === p.anneau);
      if (p.mer || p.speciale !== null || ring === undefined) continue;
      expect(ring.gisements.map((g) => g.ressource)).toContain(p.gisement);
      expect(p.obstacles.length).toBeLessThanOrEqual(ring.nombreObstacles.max);
      for (const o of p.obstacles) expect(ring.obstacles.map((r) => r.type)).toContain(o.type);
      expect(p.ere).toBe(ring.ere);
      expect(p.icone).toBe(DEF.icones[p.gisement!] ?? DEF.icones.defaut);
    }
  });

  it('refuse une mer impossible et une icône sans défaut', () => {
    const files = realFiles();
    const island = files.island as { mer: { chance: number }; icones: Record<string, string> };
    island.mer.chance = 1;
    delete island.icones.defaut;
    expect(() => buildGameData(files)).toThrow(/mer\.chance[\s\S]*defaut/);
  });
});

describe('état de départ', () => {
  it('départ et voisines défrichés, anneau suivant repéré, reste caché ; départ au centre de la carte', () => {
    const w = newGame();
    const island = w.island!;
    const layout = islandLayout(REAL)!;
    expect(island.parcels).toHaveLength(DEF.taille ** 2);
    expect(island.x + start.x * T + T / 2).toBe(C);
    expect(island.y + start.y * T + T / 2).toBe(C);
    layout.parcels.forEach((p, i) => {
      const d = Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y));
      const want: ParcelState = p.mer ? 'cachee' : d <= 1 ? 'defrichee' : d === 2 ? 'reperee' : 'cachee';
      expect(island.parcels[i]).toBe(want);
    });
  });

  it('sans l’option (bancs d’essai) : pas d’île, tout reste constructible', () => {
    const w = createWorld(REAL, { size: NEW_GAME_GRID_SIZE, natural: true });
    expect(w.island).toBeUndefined();
    expect(createIslandQuery(w, REAL)).toBeNull();
  });

  it('la mer est de l’eau, autour de l’île comme dans ses parcelles de mer', () => {
    const w = newGame();
    expect(natureAt(w, REAL, w.island!.x - 1, C)).toBe(NATURE_WATER);
    const sea = islandLayout(REAL)!.parcels.find((p) => p.mer)!;
    expect(natureAt(w, REAL, w.island!.x + sea.x * T + 3, w.island!.y + sea.y * T + 3)).toBe(NATURE_WATER);
  });
});

describe('construction limitée aux parcelles défrichées', () => {
  /** Première case à l'est du territoire défriché (parcelle repérée). */
  const fogX = (w: WorldState): number => w.island!.x + (start.x + 2) * T;

  it('tapis : accepté au départ, refusé dans le brouillard et en mer, tout ou rien', () => {
    const w = newGame();
    expect(run(w, { type: 'placeBelts', cells: [{ x: C, y: C, dir: 1 }] })).toBe('ok');
    const x = fogX(w);
    const before = JSON.stringify(w);
    expect(run(w, { type: 'placeBelts', cells: [{ x: x - 1, y: C, dir: 1 }, { x, y: C, dir: 1 }] })).toBe('notCleared');
    expect(run(w, { type: 'placeBelts', cells: [{ x: w.island!.x - 1, y: C, dir: 1 }] })).toBe('sea');
    expect(JSON.stringify(w)).toBe(before);
  });

  it('machine : toute l’emprise doit être défrichée', () => {
    const w = newGame(true);
    expect(run(w, { type: 'adminUnlockResearch' })).toBe('ok');
    const big = REAL.machines.find((m) => (m.size ?? 1) >= 2)!;
    expect(run(w, { type: 'placeMachine', machine: big.id, x: fogX(w) - 1, y: C, dir: 1 })).toBe('notCleared');
    expect(run(w, { type: 'placeMachine', machine: big.id, x: w.island!.x - 1, y: C, dir: 1 })).toBe('sea');
  });

  it('bloc, splitter, souterrain, câbles, démolition : refusés hors des parcelles défrichées', () => {
    const w = newGame(true);
    expect(run(w, { type: 'adminUnlockResearch' })).toBe('ok');
    const x = fogX(w);
    expect(run(w, { type: 'placeTile', x, y: C })).toBe('notCleared');
    expect(run(w, { type: 'removeTile', x, y: C })).toBe('notCleared');
    expect(run(w, { type: 'placeSplitter', x, y: C, dir: 1 })).toBe('notCleared');
    expect(run(w, { type: 'placeTunnel', from: { x: x - 2, y: C }, to: { x: x + 1, y: C } })).toBe('notCleared');
    expect(run(w, { type: 'placeCables', cells: [{ x: x - 1, y: C }, { x, y: C }] })).toBe('notCleared');
    expect(run(w, { type: 'removeCables', cells: [{ x, y: C }] })).toBe('notCleared');
    expect(run(w, { type: 'removeArea', from: { x, y: C }, to: { x: x + 3, y: C + 3 } })).toBe('notCleared');
    // Une zone à cheval ne démolit que la partie défrichée.
    expect(run(w, { type: 'placeTile', x: C, y: C })).toBe('ok');
    expect(run(w, { type: 'removeArea', from: { x: C, y: C }, to: { x: x + 3, y: C } })).toBe('ok');
    expect(w.tiles[C * w.grid.width + C] ?? 0).toBe(0);
  });

  it('plan collé : refusé s’il déborde dans le brouillard, monde intact', () => {
    const w = newGame();
    const plan: Blueprint = { blocks: [], belts: [{ x: 0, y: 0, dir: 1 }, { x: 1, y: 0, dir: 1 }], splitters: [], tunnels: [], machines: [] };
    const before = JSON.stringify(w);
    expect(run(w, { type: 'pasteBlueprint', blueprint: plan, x: fogX(w) - 1, y: C })).toBe('notCleared');
    expect(JSON.stringify(w)).toBe(before);
    expect(run(w, { type: 'pasteBlueprint', blueprint: plan, x: C, y: C })).toBe('ok');
    expect(w.tiles[C * w.grid.width + C + 1]).toBe(TILE_BELT);
  });

  it('admin : tout défricher ouvre le brouillard (pas la mer) ; refusé hors admin', () => {
    const plain = newGame();
    expect(run(plain, { type: 'adminClearIsland' })).toBe('adminDisabled');
    const w = newGame(true);
    expect(run(w, { type: 'adminClearIsland' })).toBe('ok');
    expect(run(w, { type: 'adminClearIsland' })).toBe('empty');
    const layout = islandLayout(REAL)!;
    // Au-delà du fleuve : seulement une fois le pont réparé.
    layout.parcels.forEach((p, i) => expect(w.island!.parcels[i]).toBe(p.mer || p.rive ? 'cachee' : 'defrichee'));
    expect(run(w, { type: 'placeTile', x: fogX(w), y: C })).not.toBe('notCleared');
    expect(run(w, { type: 'placeTile', x: w.island!.x - 1, y: C })).toBe('sea');
  });
});

describe('aperçu et sauvegarde', () => {
  it('un tracé de tapis s’arrête au bord du brouillard (case bloquée en rouge)', () => {
    const w = newGame();
    const q = createIslandQuery(w, REAL)!;
    const x = w.island!.x + (start.x + 2) * T;
    expect(isBeltPlaceable(w, x, C, undefined, q.buildable)).toBe(false);
    expect(isBeltPlaceable(w, x - 1, C, undefined, q.buildable)).toBe(true);
    const r = extendBeltPath([{ x: x - 2, y: C }], { x: x + 2, y: C }, w, undefined, (cx, cy) => isBeltPlaceable(w, cx, cy, undefined, q.buildable));
    expect(r.path).toHaveLength(2);
    expect(r.blocked).toEqual({ x, y: C });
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
    for (let y = w.island!.y; y < w.grid.height; y += 1) {
      for (let x = w.island!.x; x < w.grid.width; x += 1) {
        const q = createIslandQuery(w, REAL)!;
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

describe('contenu des parcelles spéciales', () => {
  const of = (type: string) => DEF.speciales.find((s) => s.type === type)!;
  const origin = (w: WorldState, s: { x: number; y: number }) => ({ x: w.island!.x + s.x * T, y: w.island!.y + s.y * T });
  const clear = (w: WorldState, s: { x: number; y: number }): void => {
    w.island!.parcels[s.y * DEF.taille + s.x] = 'defrichee';
  };

  it('gisement : visible dès le repérage, extrait seulement après sa recherche', () => {
    const w = newGame();
    const s = of('gisement');
    const at = { x: origin(w, s).x + T / 2, y: origin(w, s).y + T / 2 };
    const def = REAL.machines.find((m) => m.id === 'extracteur')!;
    const index = s.y * DEF.taille + s.x;
    const query = createIslandQuery(w, REAL)!;
    expect(w.island!.parcels[index]).toBe('reperee');
    expect(depositAt(w, REAL, at.x, at.y)).toBeGreaterThan(0);
    expect(extractableResource(w, REAL, def, at.x, at.y, 1)).toBeUndefined();
    expect(query.marker(index)).toBe('');
    w.research.done.push('siderurgie');
    expect(extractableResource(w, REAL, def, at.x, at.y, 1)).toBe('mine-fer');
    expect(query.marker(index)).toBe('');
  });

  it('ruine : une seule fouille, des pièces et un coût de recherche baissé', () => {
    const w = newGame();
    const s = of('ruine');
    const at = origin(w, s);
    expect(run(w, { type: 'searchRuin', ...at })).toBe('empty');
    clear(w, s);
    const before = costLines(w, REAL, 'siderurgie').map((c) => c.need);
    expect(run(w, { type: 'searchRuin', ...at })).toBe('ok');
    expect(w.pieces).toEqual({ rivet: 25, engrenage: 8 });
    expect(costLines(w, REAL, 'siderurgie').map((c) => c.need)).toEqual(before.map((n) => Math.ceil(n / 2)));
    expect(run(w, { type: 'searchRuin', ...at })).toBe('empty');
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))?.world.fragments).toEqual({ siderurgie: 50 });
  });

  it('rivière : de l’eau d’un bord à l’autre de la parcelle', () => {
    const w = newGame();
    const at = origin(w, of('riviere'));
    for (let dx = 0; dx < T; dx += 1) {
      const wet = Array.from({ length: T }, (_, dy) => natureAt(w, REAL, at.x + dx, at.y + dy)).filter((n) => n === NATURE_WATER);
      expect(wet.length).toBeGreaterThan(0);
    }
  });
});
