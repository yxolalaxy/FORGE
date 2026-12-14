import { describe, expect, it } from 'vitest';
import { buildGameData } from '../../src/sim/index';
import { realFiles } from '../fixtures/realData';

describe('données de l’île', () => {
  it('charge les pièces et la carte', () => {
    const d = buildGameData(realFiles());
    expect(d.pieces?.map((p) => p.id)).toEqual(['rivet', 'engrenage']);
    expect(d.island?.anneaux.map((a) => a.anneau)).toEqual([7, 6]);
    expect(d.island?.speciales.map((s) => s.type)).toEqual(['depart', 'gisement', 'ruine', 'riviere', 'epave', 'epave', 'pasDeTir', 'ilot', 'mine', 'grotte', 'tourbiere', 'geyser']);
  });

  it('refuse une référence inconnue et une parcelle en double', () => {
    const files = realFiles();
    const island = files.island as { anneaux: Array<{ coutDefrichage: { pieces: Record<string, number> } }>; speciales: Array<{ x: number }> };
    island.anneaux[0]!.coutDefrichage.pieces = { boulon: 1 };
    island.speciales[0]!.x = 7;
    expect(() => buildGameData(files)).toThrow(/boulon[\s\S]*en double/);
  });
});
