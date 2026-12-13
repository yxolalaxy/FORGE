/** Vue énergie : outils de câble → commandes (tap et tracé). */
import { describe, expect, it } from 'vitest';
import { TILE_MACHINE } from '../../src/core/types';
import { extendBeltPath } from '../../src/input/beltPath';
import { commandForTile, commandForTrace } from '../../src/input/commands';
import { handWorld } from '../fixtures/gameData';

const cable = { kind: 'cable' } as const;
const erase = { kind: 'cableErase' } as const;

describe('input — câbles', () => {
  it('tap : pose sous une machine ou un décor, retire seulement un câble existant', () => {
    const w = handWorld();
    w.tiles[0] = TILE_MACHINE;
    const at = { x: 0, y: 0 };
    expect(commandForTile(cable, w, at, () => 1)).toEqual({ type: 'placeCables', cells: [at] });
    expect(commandForTile(erase, w, at)).toBeNull();
    expect(commandForTile({ kind: 'inspect' }, w, at, () => 1)).toBeNull();
    w.cables[0] = 1;
    expect(commandForTile(cable, w, at)).toBeNull();
    expect(commandForTile(erase, w, at)).toEqual({ type: 'removeCables', cells: [at] });
  });

  it('tracé : traverse les obstacles et donne une seule commande', () => {
    const w = handWorld();
    w.tiles[1] = TILE_MACHINE;
    const { path, blocked } = extendBeltPath([{ x: 0, y: 0 }], { x: 2, y: 0 }, w, undefined, () => true);
    expect(blocked).toBeNull();
    expect(commandForTrace(cable, w, path)).toEqual({ type: 'placeCables', cells: path });
    expect(commandForTrace(erase, w, path)).toEqual({ type: 'removeCables', cells: path });
  });
});
