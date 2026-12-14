import { describe, expect, it } from 'vitest';
import type { GameData } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { step } from '../../src/sim/index';
import { piecesText } from '../../src/ui/pieces';
import { fixtureData, handWorld, MACHINE } from '../fixtures/gameData';

function run(tauxPiece: number, ticks: number) {
  const data: GameData = fixtureData({ ratePerMin: 60, bufferCapacity: 1000, tauxPiece });
  data.pieces = [{ id: 'rivet', nom: 'Rivet', ere: 'test', icone: 'R' }];
  const world = handWorld({ width: 4, height: 4 }, [{ x: 1, y: 1, k: 1 }]);
  world.machines.push({ id: 1, machine: MACHINE, x: 1, y: 1, dir: 0, progress: 0, buffer: [], input: [], recetteId: null });
  world.tiles[5] = 2;
  world.nextEntityId = 2;
  let heard = 0;
  for (let i = 0; i < ticks; i += 1) step(world, data, () => { heard += 1; });
  return { world, data, heard };
}

describe('pièces rares', () => {
  it('une pièce par objet extrait à taux 1, aucune à taux 0', () => {
    const all = run(1, 100);
    expect(all.world.pieces).toEqual({ rivet: 5 });
    expect(all.heard).toBe(5);
    expect(piecesText(all.world, all.data)).toBe('R 5');
    expect(run(0, 100).world.pieces).toBeUndefined();
  });

  it('le tirage est déterministe et survit à la sauvegarde', () => {
    const a = run(0.5, 2000).world;
    expect(run(0.5, 2000).world.pieces).toEqual(a.pieces);
    expect(a.pieces!.rivet).toBeGreaterThan(30);
    expect(a.pieces!.rivet).toBeLessThan(70);
    const loaded = decodeSave(encodeSave(a, { x: 0, y: 0, zoom: 1 }))!.world;
    expect(loaded.pieces).toEqual(a.pieces);
    expect(loaded.pieceRng).toBe(a.pieceRng);
  });
});
