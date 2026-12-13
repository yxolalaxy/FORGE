import { describe, expect, it } from 'vitest';
import { TILE_EMPTY, TILE_MACHINE } from '../../src/core/types';
import type { Command, DenseWorld } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save/codec';
import {
  applyCommand,
  benchBeltCommands,
  buildGameData,
  createWorld,
  machineOutputTile,
  step,
} from '../../src/sim/index';
import { handWorld } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const DATA = buildGameData(realFiles(true));
// Les extracteurs du jeu tiennent sur une case : un 2×2 sert ici de cobaye.
DATA.machines.find((m) => m.id === 'extracteur')!.size = 2;
const W = 10;

/** Monde 10×10 avec un seul gisement de forêt en (3, 3). */
function world(): DenseWorld {
  const w = handWorld({ width: W, height: 10 });
  w.depositResources = DATA.balance.worldgen.deposits.map((d) => d.resource);
  w.deposits[3 * W + 3] = w.depositResources.indexOf('foret') + 1;
  w.gold = 1_000_000;
  return w;
}
const run = (w: DenseWorld, c: Command) => applyCommand(w, c, DATA);
const extractor = (x: number, y: number): Command => ({ type: 'placeMachine', machine: 'extracteur', x, y, dir: 1 });
const occupied = (w: DenseWorld) => w.tiles.flatMap((t, i) => (t === TILE_MACHINE ? [i] : []));

describe('sim — emprises des machines', () => {
  it('occupe son carré ; refus si chevauchement, débordement ; hors gisement, posé mais à l’arrêt', () => {
    const w = world();
    expect(run(w, extractor(2, 2))).toEqual({ ok: true });
    expect(occupied(w)).toEqual([22, 23, 32, 33]);
    expect(w.machines[0]?.size).toBe(2);
    expect(run(w, extractor(3, 3))).toEqual({ ok: false, reason: 'occupied' });
    expect(run(w, extractor(9, 0))).toEqual({ ok: false, reason: 'outOfBounds' });
    expect(run(w, extractor(6, 6))).toEqual({ ok: true });
    for (let t = 0; t < 200; t += 1) step(w, DATA);
    expect(w.machines[1]?.buffer).toEqual([]);
  });

  it('sort au milieu du côté et extrait le gisement pris sous n’importe quelle case', () => {
    const w = world();
    run(w, extractor(2, 2));
    const m = w.machines[0]!;
    expect(machineOutputTile(w, m)).toBe(2 * W + 4);
    for (let t = 0; t < 200; t += 1) step(w, DATA);
    expect(m.buffer[0]?.item).toBe('bois');
  });

  it('tourne en tapant n’importe quelle case, et se démolit en entier', () => {
    const w = world();
    run(w, extractor(2, 2));
    expect(run(w, { type: 'rotate', x: 3, y: 3 })).toEqual({ ok: true });
    expect(w.machines[0]?.dir).toBe(2);
    expect(run(w, { type: 'removeTile', x: 3, y: 2 })).toEqual({ ok: true });
    expect(w.machines).toEqual([]);
    expect(w.tiles.every((t) => t === TILE_EMPTY)).toBe(true);
  });

  it('survit à un aller-retour de sauvegarde', () => {
    const w = world();
    run(w, extractor(2, 2));
    const save = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(save?.world.machines[0]?.size).toBe(2);
  });

  it('le banc ?benchb place encore des extracteurs', () => {
    const w = createWorld(DATA, { gold: Number.MAX_SAFE_INTEGER });
    const cmds = benchBeltCommands(w, DATA, 4);
    expect(cmds.some((c) => c.type === 'placeMachine')).toBe(true);
  });
});
