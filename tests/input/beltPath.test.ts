/**
 * F1.2 — tracé de tapis pur (src/input/beltPath.ts) : extension du chemin,
 * arrêt avant obstacle, sens des cases.
 */
import { describe, expect, it } from 'vitest';
import { TILE_BELT, TILE_BLOCK, TILE_MACHINE, type TileCoord, type WorldState } from '../../src/core/types';
import { beltCellsFromPath, extendBeltPath, isBeltPlaceable } from '../../src/input/beltPath';
import { clone, handWorld } from '../fixtures/gameData';

function world(): WorldState {
  const w = handWorld({ width: 10, height: 8 });
  w.tiles[2 * 10 + 5] = TILE_BLOCK; // (5,2)
  w.tiles[6 * 10 + 2] = TILE_MACHINE; // (2,6)
  w.tiles[4 * 10 + 4] = TILE_BELT; // (4,4) tapis existant
  w.beltDirs[4 * 10 + 4] = 1;
  return w;
}

/** Étend le tracé point par point (comme un doigt qui glisse). */
function drag(w: WorldState, points: TileCoord[]): { path: TileCoord[]; blocked: TileCoord | null } {
  let path: TileCoord[] = [];
  let blocked: TileCoord | null = null;
  for (const p of points) ({ path, blocked } = extendBeltPath(path, p, w));
  return { path, blocked };
}

const xy = (s: string): TileCoord[] =>
  s.split(' ').map((p) => {
    const [x, y] = p.split(',').map(Number);
    return { x: x!, y: y! };
  });

describe('input/beltPath — isBeltPlaceable', () => {
  it('vide et tapis : oui ; bloc, machine, hors grille, non entier : non', () => {
    const w = world();
    expect(isBeltPlaceable(w, 0, 0)).toBe(true);
    expect(isBeltPlaceable(w, 4, 4)).toBe(true);
    expect(isBeltPlaceable(w, 5, 2)).toBe(false);
    expect(isBeltPlaceable(w, 2, 6)).toBe(false);
    expect(isBeltPlaceable(w, -1, 0)).toBe(false);
    expect(isBeltPlaceable(w, 10, 0)).toBe(false);
    expect(isBeltPlaceable(w, 0, 8)).toBe(false);
    expect(isBeltPlaceable(w, 0.5, 0)).toBe(false);
  });
});

describe('input/beltPath — extendBeltPath', () => {
  it('tracé droit, case par case', () => {
    const w = world();
    expect(drag(w, xy('0,0 1,0 2,0 3,0'))).toEqual({ path: xy('0,0 1,0 2,0 3,0'), blocked: null });
  });

  it('premier point sur un obstacle : tracé vide, obstacle signalé', () => {
    const w = world();
    expect(extendBeltPath([], { x: 5, y: 2 }, w)).toEqual({ path: [], blocked: { x: 5, y: 2 } });
  });

  it('saut rapide le long d’un axe : comblé', () => {
    const w = world();
    expect(drag(w, xy('0,0 4,0'))).toEqual({ path: xy('0,0 1,0 2,0 3,0 4,0'), blocked: null });
  });

  it('saut diagonal : comblé en L (axe x puis axe y), 4-connexe', () => {
    const w = world();
    const r = drag(w, xy('0,0 2,2'));
    expect(r.path).toEqual(xy('0,0 1,0 2,0 2,1 2,2'));
    for (let i = 1; i < r.path.length; i++) {
      const a = r.path[i - 1]!;
      const b = r.path[i]!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
    }
  });

  it('coin : droite puis bas', () => {
    const w = world();
    expect(drag(w, xy('0,1 1,1 2,1 2,2 2,3')).path).toEqual(xy('0,1 1,1 2,1 2,2 2,3'));
  });

  it('retour arrière : revenir sur une case du tracé le tronque après elle', () => {
    const w = world();
    expect(drag(w, xy('0,0 1,0 2,0 3,0 1,0')).path).toEqual(xy('0,0 1,0'));
    expect(drag(w, xy('0,0 3,0 0,0')).path).toEqual(xy('0,0'));
  });

  it('marche qui recoupe le tracé : tronquée à la case recoupée, jamais de doublon', () => {
    const w = world();
    // U puis on vise une case qui oblige la marche à repasser par (1,0)
    const r = drag(w, xy('0,0 1,0 1,1 0,1 0,2 2,0'));
    const keys = r.path.map((p) => `${p.x},${p.y}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(r.path.at(-1)).toEqual({ x: 2, y: 0 });
  });

  it('arrêt AVANT l’obstacle (bloc) : blocked = l’obstacle, tracé intact jusque-là', () => {
    const w = world();
    expect(drag(w, xy('2,2 8,2'))).toEqual({ path: xy('2,2 3,2 4,2'), blocked: { x: 5, y: 2 } });
  });

  it('arrêt avant une machine', () => {
    const w = world();
    expect(drag(w, xy('2,3 2,7'))).toEqual({ path: xy('2,3 2,4 2,5'), blocked: { x: 2, y: 6 } });
  });

  it('bord de grille : la cible hors grille est l’obstacle', () => {
    const w = world();
    expect(drag(w, xy('8,0 10,0'))).toEqual({ path: xy('8,0 9,0'), blocked: { x: 10, y: 0 } });
  });

  it('obstacle levé quand le doigt revient en deçà', () => {
    const w = world();
    expect(drag(w, xy('2,2 6,2 3,2'))).toEqual({ path: xy('2,2 3,2'), blocked: null });
  });

  it('départ et passage sur un tapis existant autorisés', () => {
    const w = world();
    expect(drag(w, xy('4,4 4,5')).path).toEqual(xy('4,4 4,5'));
    expect(drag(w, xy('2,4 6,4')).path).toEqual(xy('2,4 3,4 4,4 5,4 6,4'));
  });

  it('pur : ne modifie ni le tracé reçu ni le monde ; coordonnées copiées', () => {
    const w = world();
    const snap = clone(w);
    const path = xy('0,0 1,0');
    const before = clone(path);
    const r = extendBeltPath(path, { x: 3, y: 0 }, w);
    expect(path).toEqual(before);
    expect(w).toStrictEqual(snap);
    expect(r.path[0]).not.toBe(path[0]);
    const r2 = extendBeltPath(path, { x: 1, y: 0 }, w);
    expect(r2.path).not.toBe(path);
  });

  it('même case visée deux fois : tracé inchangé', () => {
    const w = world();
    expect(drag(w, xy('0,0 1,0 1,0 1,0')).path).toEqual(xy('0,0 1,0'));
  });
});

describe('input/beltPath — beltCellsFromPath', () => {
  it('vide → []', () => {
    expect(beltCellsFromPath([], 2)).toEqual([]);
  });

  it('case seule → sens de repli (outil)', () => {
    for (const d of [0, 1, 2, 3] as const) {
      expect(beltCellsFromPath(xy('3,3'), d)).toEqual([{ x: 3, y: 3, dir: d }]);
    }
  });

  it('ligne : chaque case vers la suivante, la dernière continue tout droit', () => {
    expect(beltCellsFromPath(xy('3,0 2,0 1,0'), 1)).toEqual([
      { x: 3, y: 0, dir: 3 },
      { x: 2, y: 0, dir: 3 },
      { x: 1, y: 0, dir: 3 },
    ]);
    expect(beltCellsFromPath(xy('0,3 0,2'), 1).map((c) => c.dir)).toEqual([0, 0]);
  });

  it('coin L et U', () => {
    expect(beltCellsFromPath(xy('0,0 1,0 1,1 1,2'), 0).map((c) => c.dir)).toEqual([1, 2, 2, 2]);
    expect(beltCellsFromPath(xy('0,0 1,0 1,1 0,1'), 0).map((c) => c.dir)).toEqual([1, 2, 3, 3]);
  });

  it('chaque case pointe vers la suivante (tracé tiré au hasard déterministe)', () => {
    const w = handWorld({ width: 20, height: 20 });
    let s = 7;
    const rnd = (n: number) => ((s = (s * 1103515245 + 12345) % 2147483648), s % n);
    let path: TileCoord[] = [];
    for (let i = 0; i < 40; i++) path = extendBeltPath(path, { x: rnd(20), y: rnd(20) }, w).path;
    const cells = beltCellsFromPath(path, 1);
    const DX = [0, 1, 0, -1];
    const DY = [-1, 0, 1, 0];
    for (let i = 0; i + 1 < cells.length; i++) {
      const c = cells[i]!;
      expect({ x: c.x + DX[c.dir]!, y: c.y + DY[c.dir]! }).toEqual({ x: cells[i + 1]!.x, y: cells[i + 1]!.y });
    }
  });
});
