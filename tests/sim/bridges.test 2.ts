/** Pont du passeur (archipel.md, étape 3). */
import { describe, expect, it } from 'vitest';
import { NATURE_WATER, NEW_GAME_GRID_SIZE } from '../../src/core/types';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { applyCommand, bridgeStatus, buildGameData, createIslandQuery, createWorld, islandLayout, natureAt, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const BRIDGE = REAL.island!.ponts.find((b) => b.projet === 'passeur')!;
const newGame = (): WorldState => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0, admin: true });
const run = (w: WorldState, cmd: Command, data: GameData = REAL): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const reload = (w: WorldState): WorldState => decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
const zonesOfIsland1 = (): number[] => {
  const parcels = islandLayout(REAL)!.parcels;
  return parcels.flatMap((p, i) => (p.ile === '1' && !p.mer && !p.rivage && !p.reservee ? [i] : []));
};
const clearZones = (w: WorldState): void => zonesOfIsland1().forEach((i) => (w.island!.parcels[i] = 'defrichee'));
const visitHouses = (w: WorldState): void => {
  for (const r of REAL.reperes!) if (r.ile === '1' && r.debloque !== undefined) (w.reperes ??= {})[r.id] = 1;
};
const deliverAll = (w: WorldState): void => {
  w.projets = { ...w.projets, passeur: { livre: {}, termine: 1 } };
};
const tick = (w: WorldState): void => {
  w.revision += 1;
  step(w, REAL);
};
const ys = Array.from({ length: BRIDGE.y[1] - BRIDGE.y[0] + 1 }, (_, k) => BRIDGE.y[0] + k);

describe('pont du passeur', () => {
  it('compte 21 zones sur l’île 1', () => {
    expect(bridgeStatus(newGame(), REAL, BRIDGE).zones.total).toBe(21);
  });

  it('reste fermé tant qu’une condition manque', () => {
    for (const missing of ['zones', 'maisons', 'projet']) {
      const w = newGame();
      if (missing !== 'zones') clearZones(w);
      if (missing !== 'maisons') visitHouses(w);
      if (missing !== 'projet') deliverAll(w);
      tick(w);
      expect(w.ponts?.['1-2'], missing).toBeUndefined();
      expect(natureAt(w, REAL, BRIDGE.x[0], 100)).toBe(NATURE_WATER);
    }
  });

  it('s’ouvre avec les trois conditions et défriche la zone d’arrivée', () => {
    const w = newGame();
    clearZones(w);
    visitHouses(w);
    deliverAll(w);
    tick(w);
    expect(w.ponts?.['1-2']).toBe(1);
    const island = createIslandQuery(w, REAL)!;
    const arrival = island.parcelAt(BRIDGE.x[0], BRIDGE.y[0] - 1);
    expect(arrival).toBeGreaterThanOrEqual(0);
    expect(island.stateOf(arrival)).toBe('defrichee');
    expect(reload(w).ponts?.['1-2']).toBe(1);
  });

  it('deux tapis parallèles le traversent, sans machine ni souterrain', () => {
    const w = newGame();
    clearZones(w);
    visitHouses(w);
    deliverAll(w);
    tick(w);
    for (const x of BRIDGE.x) {
      expect(run(w, { type: 'placeBelts', cells: ys.map((y) => ({ x, y, dir: 0 })) })).toBe('ok');
    }
    expect(run(w, { type: 'placeMachine', machine: 'extracteur', x: BRIDGE.x[0], y: 100, dir: 0 } as Command)).not.toBe('ok');
    expect(run(w, { type: 'placeTunnel', from: { x: BRIDGE.x[0], y: 95 }, to: { x: BRIDGE.x[0], y: 98 } })).not.toBe('ok');
  });

  it('fermé, il refuse les tapis', () => {
    const w = newGame();
    expect(run(w, { type: 'placeBelts', cells: [{ x: BRIDGE.x[0], y: 100, dir: 0 }] })).not.toBe('ok');
  });

  it('la livraison partielle survit au rechargement', () => {
    const w = newGame();
    w.reserve = { roue: 5 };
    expect(run(w, { type: 'deliverProject', projet: 'passeur' })).toBe('ok');
    const back = reload(w);
    expect(back.projets?.passeur?.livre.roue).toBe(5);
    expect(back.projets?.passeur?.termine).toBeUndefined();
  });

  it('vers un emplacement réservé : le passeur ne prend rien', () => {
    const data: GameData = { ...REAL, island: { ...REAL.island!, iles: REAL.island!.iles.filter((i) => i.emplacement !== '2') } };
    const w = newGame();
    w.reserve = { roue: 5 };
    expect(run(w, { type: 'deliverProject', projet: 'passeur' }, data)).toBe('locked');
    expect(w.reserve.roue).toBe(5);
  });
});

describe('ponts de l’archipel : géométrie et annexe', () => {
  const land = (w: WorldState, x: number, y: number): boolean => natureAt(w, REAL, x, y) !== NATURE_WATER;
  it('chaque pont touche la terre à ses deux bouts, sur ses deux rangées', () => {
    const w = newGame();
    for (const b of REAL.island!.ponts) {
      if (isBridgeBlockedFor(b)) continue;
      const horizontal = b.x[1] - b.x[0] > b.y[1] - b.y[0];
      for (let k = 0; k < 2; k += 1) {
        const [ax, ay, bx, by] = horizontal
          ? [b.x[0] - 1, b.y[0] + k, b.x[1] + 1, b.y[0] + k]
          : [b.x[0] + k, b.y[0] - 1, b.x[0] + k, b.y[1] + 1];
        expect(land(w, ax!, ay!), `${b.de}-${b.vers} début`).toBe(true);
        expect(land(w, bx!, by!), `${b.de}-${b.vers} fin`).toBe(true);
      }
    }
  });

  it('l’étain n’existe que sur l’annexe', () => {
    const parcels = islandLayout(REAL)!.parcels;
    const w = newGame();
    const tin = REAL.resources.find((r) => r.id === 'filon-etain')!;
    expect(tin).toBeDefined();
    const owners = new Set<string>();
    const { width, height } = w.grid;
    const q = createIslandQuery(w, REAL)!;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (REAL.map!.gisement[y * REAL.map!.largeur + x]! < 0) continue;
        const g = REAL.map!.gisements[REAL.map!.gisement[y * REAL.map!.largeur + x]!]!;
        if (g.ressource === 'filon-etain') owners.add(parcels[q.parcelAt(x, y)]?.ile ?? '?');
      }
    }
    expect([...owners]).toEqual(['A']);
  });

  it('le pont de l’annexe s’ouvre avec son projet et défriche l’îlot', () => {
    const b = REAL.island!.ponts.find((x) => x.vers === 'A')!;
    const w = newGame();
    w.projets = { ...w.projets, tablier: { livre: {}, termine: 1 } };
    tick(w);
    expect(w.ponts?.['2-A']).toBe(1);
    const q = createIslandQuery(w, REAL)!;
    expect(q.stateOf(q.parcelAt(b.x[0] - 1, b.y[0]))).toBe('defrichee');
  });
});

function isBridgeBlockedFor(b: { vers: string }): boolean {
  return !REAL.island!.iles.some((i) => i.emplacement === b.vers);
}
