/**
 * F1.2 — rendu des tapis : côté d'entrée de chaque case (entrySides) et forme
 * (droit / coin), règle « Géométrie d'un objet » de la note amendée.
 * pixi.js se charge en node ; on ne fait que construire des Sprites (pas de
 * renderer). Les textures sont toutes Texture.WHITE : seule la table compte.
 */
import { Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { BeltCell, WorldState } from '../../src/core/types';
import { beltShapeFor, createBeltsView, sideTowards } from '../../src/render/belts';
import {
  BELT_SHAPE_FROM_LEFT,
  BELT_SHAPE_FROM_RIGHT,
  BELT_SHAPE_STRAIGHT,
  type BeltTextures,
} from '../../src/render/beltTextures';
import { applyCommand } from '../../src/sim/index';
import { placeLine } from '../fixtures/belts';
import { clone, DATA, handWorld, lineCells, MACHINE } from '../fixtures/gameData';

const W = 8;
const idx = (x: number, y: number) => y * W + x;
const TEX = { shapes: [Texture.WHITE, Texture.WHITE, Texture.WHITE] } as unknown as BeltTextures;

function view(w: WorldState) {
  const v = createBeltsView(w, TEX);
  v.sync();
  return v;
}

describe('render/belts — fonctions pures', () => {
  it('sideTowards : côté de la voisine, −1 si non adjacente', () => {
    expect(sideTowards(2, 2, 2, 1)).toBe(0);
    expect(sideTowards(2, 2, 3, 2)).toBe(1);
    expect(sideTowards(2, 2, 2, 3)).toBe(2);
    expect(sideTowards(2, 2, 1, 2)).toBe(3);
    expect(sideTowards(2, 2, 3, 3)).toBe(-1);
    expect(sideTowards(2, 2, 2, 2)).toBe(-1);
  });

  it('beltShapeFor : entrée opposée = droit ; entrée à gauche / droite du sens = coins', () => {
    for (let d = 0; d < 4; d++) {
      expect(beltShapeFor((d + 2) % 4, d)).toBe(BELT_SHAPE_STRAIGHT);
      expect(beltShapeFor((d + 3) % 4, d)).toBe(BELT_SHAPE_FROM_LEFT);
      expect(beltShapeFor((d + 1) % 4, d)).toBe(BELT_SHAPE_FROM_RIGHT);
    }
  });
});

describe('render/belts — côté d’entrée par case', () => {
  it('début de ligne sans source : opposé au sens ; cases intérieures : côté de la précédente', () => {
    const w = handWorld({ width: W, height: 6 });
    placeLine(w, [...lineCells(0, 1, 1, 3), { x: 3, y: 1, dir: 2 }, { x: 3, y: 2, dir: 2 }], DATA);
    const v = view(w);
    expect(v.entrySides[idx(0, 1)]).toBe(3);
    expect(v.entrySides[idx(1, 1)]).toBe(3);
    expect(v.entrySides[idx(3, 1)]).toBe(3); // coin : entrée ouest, sens sud
    expect(v.entrySides[idx(3, 2)]).toBe(0);
  });

  it('boucle fermée : tiles[0] entre par le côté de la tête du même segment (coin)', () => {
    const w = handWorld({ width: W, height: 6 });
    const loop: BeltCell[] = [
      { x: 2, y: 2, dir: 2 },
      { x: 2, y: 3, dir: 1 },
      { x: 3, y: 3, dir: 0 },
      { x: 3, y: 2, dir: 3 },
    ];
    placeLine(w, loop, DATA);
    expect(w.belts).toHaveLength(1);
    expect(w.belts[0]!.tiles[0]).toBe(idx(2, 2));
    const v = view(w);
    // tête = (3,2), à l'est de (2,2) ; sens sud → coin
    expect(v.entrySides[idx(2, 2)]).toBe(1);
    expect(beltShapeFor(v.entrySides[idx(2, 2)]!, 2)).not.toBe(BELT_SHAPE_STRAIGHT);
    // toutes les cases de la boucle sont des coins
    for (const c of loop) expect(beltShapeFor(v.entrySides[idx(c.x, c.y)]!, c.dir)).not.toBe(BELT_SHAPE_STRAIGHT);
  });

  it('coin en début de segment (case coupée par un extracteur latéral) : côté de la tête source', () => {
    const w = handWorld({ width: W, height: 6 }, [{ x: 5, y: 1, k: 1 }]);
    placeLine(w, [...lineCells(0, 1, 1, 4), { x: 4, y: 1, dir: 2 }, { x: 4, y: 2, dir: 2 }], DATA);
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 5, y: 1, dir: 3 }, DATA)).toEqual({ ok: true });
    expect(w.belts.map((s) => s.tiles[0])).toEqual([idx(0, 1), idx(4, 1)]);
    const v = view(w);
    expect(v.entrySides[idx(4, 1)]).toBe(3); // vient de (3,1), à l'ouest
    expect(beltShapeFor(3, 2)).toBe(BELT_SHAPE_FROM_RIGHT);
  });

  it('boucle coupée par un extracteur : le début garde l’entrée de la tête source', () => {
    const w = handWorld({ width: W, height: 6 }, [{ x: 1, y: 2, k: 1 }]);
    placeLine(
      w,
      [
        { x: 2, y: 2, dir: 2 },
        { x: 2, y: 3, dir: 1 },
        { x: 3, y: 3, dir: 0 },
        { x: 3, y: 2, dir: 3 },
      ],
      DATA,
    );
    // extracteur à l'ouest de (2,2), sortie est : (2,2) a 2 fournisseurs (tapis + machine)
    expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x: 1, y: 2, dir: 1 }, DATA)).toEqual({ ok: true });
    expect(w.belts).toHaveLength(1);
    expect(w.belts[0]!.next).toBe(0);
    const v = view(w);
    expect(v.entrySides[idx(2, 2)]).toBe(1);
  });

  it('jonction (plusieurs sources) : opposé au sens', () => {
    const w = handWorld({ width: W, height: 6 });
    placeLine(w, lineCells(0, 2, 1, 5), DATA);
    placeLine(w, [{ x: 2, y: 1, dir: 2 }], DATA);
    expect(w.belts).toHaveLength(3);
    const v = view(w);
    expect(v.entrySides[idx(2, 2)]).toBe(3);
    expect(v.entrySides[idx(2, 1)]).toBe(0); // source sans source : opposé à sud
  });

  it('resynchronisation sur revision seulement ; ne modifie jamais le monde', () => {
    const w = handWorld({ width: W, height: 6 });
    placeLine(w, lineCells(0, 1, 1, 3), DATA);
    const snap = clone(w);
    const v = view(w);
    expect(v.segmentCount()).toBe(1);
    // retourne (0,1) vers le sud via une commande : nouvelle revision
    applyCommand(w, { type: 'placeBelts', cells: [{ x: 2, y: 1, dir: 2 }] }, DATA);
    v.sync();
    expect(v.entrySides[idx(2, 1)]).toBe(3);
    const w2 = clone(snap);
    const v2 = view(w2);
    v2.sync();
    expect(w2).toStrictEqual(snap);
  });
});
