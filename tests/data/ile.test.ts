import { describe, expect, it } from 'vitest';
import { buildGameData } from '../../src/sim/index';
import { realFiles } from '../fixtures/realData';

describe('données de l’île', () => {
  it('charge les pièces, les îles faites et les emplacements', () => {
    const d = buildGameData(realFiles());
    expect(d.pieces?.map((p) => p.id)).toEqual(['rivet', 'engrenage']);
    expect(d.island?.iles.map((i) => [i.emplacement, i.ere])).toEqual([['1', 'artisanat'], ['2', 'fer'], ['A', 'fer'], ['3', 'industrielle']]);
    expect(d.island?.emplacements.map((e) => e.id)).toEqual(['1', '2', '3', '4', '5', '6', 'centre', 'A', 'B']);
    expect(d.island?.ponts).toHaveLength(12);
    expect(d.island?.speciales.map((s) => s.type)).toEqual(['depart', 'ruine', 'riviere', 'epave', 'ilot', 'gisement', 'epave', 'mine', 'grotte', 'tourbiere', 'geyser']);
  });

  it('chaque ère faite a son île (data/eras.json fait foi)', () => {
    const d = buildGameData(realFiles());
    expect([...new Set(d.island!.iles.map((i) => i.ere))].sort()).toEqual(d.eras.map((e) => e.id).sort());
  });

  it('refuse une référence inconnue et une zone en double', () => {
    const files = realFiles();
    const balance = files.islandBalance as { coutDefrichage: Record<string, { pieces: Record<string, number> }> };
    balance.coutDefrichage['1']!.pieces = { boulon: 1 };
    const island = files.island as { speciales: Array<{ x: number; y: number }> };
    island.speciales[1]!.x = 0;
    island.speciales[1]!.y = 2;
    expect(() => buildGameData(files)).toThrow(/boulon[\s\S]*en double/);
  });

  it('refuse un repère hors de son île', () => {
    const files = realFiles();
    (files.reperes as Array<{ parcelle: number[] }>)[0]!.parcelle = [5, 0];
    expect(() => buildGameData(files)).toThrow(/zone hors de l’île/);
  });
});
