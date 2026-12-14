/** Bonus de la maison, socles et pont (ile.md, étapes 14 à 16). */
import { describe, expect, it } from 'vitest';
import { NATURE_NONE, NATURE_WATER, NEW_GAME_GRID_SIZE, showcasePct, storedCount, TICKS_PER_MINUTE } from '../../src/core/types';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createWorld, grantTrouvaille, natureAt, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const C = NEW_GAME_GRID_SIZE.width / 2;
const newGame = (): WorldState => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0, admin: true });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};
const reload = (w: WorldState): WorldState => decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
const objects = REAL.trouvailles!.filter((t) => t.type === 'objet' && t.ere === 'artisanat');
const fill = (w: WorldState): void => objects.forEach((t) => grantTrouvaille(w, t.id, 0));
/** Première case libre près du centre. */
const freeCell = (w: WorldState): { x: number; y: number } => {
  for (let x = C; ; x += 1) if (natureAt(w, REAL, x, C) === NATURE_NONE) return { x, y: C };
};

describe('bonus de la maison', () => {
  it('une vitrine complète accélère sa famille de machines', () => {
    const w = newGame();
    objects.slice(1).forEach((t) => grantTrouvaille(w, t.id, 0));
    expect(showcasePct(w, REAL, 'extractor')).toBe(100);
    grantTrouvaille(w, objects[0]!.id, 0);
    expect(showcasePct(w, REAL, 'extractor')).toBe(105);
    expect(showcasePct(w, REAL, 'crafter')).toBe(100);
  });

  it('les visiteurs remplissent la caisse jusqu’au plafond, encaissée d’un coup', () => {
    const w = newGame();
    expect(run(w, { type: 'collectVisitors' })).toBe('empty');
    grantTrouvaille(w, objects[0]!.id, 0);
    grantTrouvaille(w, objects[1]!.id, 0);
    const bal = REAL.trouvaillesBalance!;
    for (let i = 0; i < TICKS_PER_MINUTE; i += 1) step(w, REAL);
    expect(w.visiteurs!.or).toBe(2 * bal.orParTrouvaille);
    w.visiteurs!.or = bal.plafondVisiteurs - 1;
    for (let i = 0; i < TICKS_PER_MINUTE; i += 1) step(w, REAL);
    expect(reload(w).visiteurs!.or).toBe(bal.plafondVisiteurs);
    expect(run(w, { type: 'collectVisitors' })).toBe('ok');
    expect(w.gold).toBe(bal.plafondVisiteurs);
    expect(w.visiteurs!.or).toBe(0);
  });

  it('un doublon se donne contre des pièces, jamais le dernier exemplaire', () => {
    const w = newGame();
    const id = objects[0]!.id;
    grantTrouvaille(w, id, 0);
    expect(run(w, { type: 'giveDuplicate', id })).toBe('noDuplicate');
    expect(run(w, { type: 'adminAddFinds' })).toBe('ok');
    expect(run(w, { type: 'giveDuplicate', id })).toBe('ok');
    expect(w.trouvailles![id]).toBe(1);
    expect(w.pieces).toEqual(REAL.trouvaillesBalance!.raretes[objects[0]!.rarete].don);
  });
});

describe('socles', () => {
  it('se pose, bloque la case, survit au rechargement et se range', () => {
    const w = newGame();
    const id = objects[0]!.id;
    const at = freeCell(w);
    expect(run(w, { type: 'placeStand', id, ...at })).toBe('notAvailable');
    grantTrouvaille(w, id, 0);
    expect(run(w, { type: 'placeStand', id, ...at })).toBe('ok');
    expect(run(w, { type: 'placeTile', ...at })).toBe('occupied');
    expect(run(w, { type: 'placeStand', id, x: at.x, y: at.y + 1 })).toBe('notAvailable');
    expect(reload(w).socles).toEqual(w.socles);
    // La démolition par zone le laisse en place.
    expect(run(w, { type: 'removeArea', from: at, to: at })).toBe('empty');
    expect(run(w, { type: 'removeTile', ...at })).toBe('ok');
    expect(w.socles).toEqual({});
    expect(run(w, { type: 'placeStand', id, ...at })).toBe('ok');
  });
});

describe('pont effondré', () => {
  const setup = () => {
    const w = newGame();
    const island = createIslandQuery(w, REAL)!;
    const { taille, tailleParcelle: t, parcels } = island.layout;
    const index = parcels.findIndex((p) => p.repere?.id === 'pont-effondre');
    const corner = { x: island.originX + parcels[index]!.x * t, y: island.originY + parcels[index]!.y * t };
    const bridge = { x: corner.x + parcels[index]!.repere!.x, y: corner.y };
    const beyond = parcels.flatMap((p, i) => (p.rive === 2 ? [i] : []));
    w.island!.parcels[index] = 'defrichee';
    return { w, island, index, corner, bridge, beyond, taille };
  };

  it('le fleuve est de l’eau et l’autre rive ne se repère pas sans le pont', () => {
    const { w, island, index, corner, bridge, beyond, taille } = setup();
    expect(natureAt(w, REAL, corner.x, corner.y)).toBe(NATURE_WATER);
    expect(island.repereAt(bridge.x, bridge.y)?.def.id).toBe('pont-effondre');
    // Défricher une parcelle voisine ne repère rien au nord.
    w.island!.parcels[index] = 'reperee';
    w.island!.parcels[index + 1] = 'reperee';
    run(w, { type: 'adminClearIsland' });
    for (const i of beyond) expect(w.island!.parcels[i]).toBe('cachee');
    expect(w.island!.parcels[index - taille]).toBe('cachee');
  });

  it('garde les livraisons partielles, puis ouvre la rive et le passage', () => {
    const { w, island, index, bridge, taille } = setup();
    expect(run(w, { type: 'deliverProject', projet: 'pont' })).toBe('notEnoughItems');
    const lots = REAL.projets![0]!.lots;
    const depot = (items: Array<{ item: string; count: number }>): void => {
      w.machines = [{ id: 1, machine: 'entrepot', x: 0, y: 0, dir: 1, progress: 0, input: [], buffer: items, recetteId: null }];
    };
    depot([{ item: lots[0]!.objet, count: 10 }]);
    expect(storedCount(w, REAL, lots[0]!.objet)).toBe(10);
    expect(run(w, { type: 'deliverProject', projet: 'pont' })).toBe('ok');
    w.machines = [];
    const loaded = reload(w);
    expect(loaded.projets).toEqual({ pont: { livre: { [lots[0]!.objet]: 10 } } });
    expect(natureAt(w, REAL, bridge.x, bridge.y)).not.toBe(NATURE_NONE);

    depot(lots.map((l) => ({ item: l.objet, count: l.qte })));
    expect(run(w, { type: 'deliverProject', projet: 'pont' })).toBe('ok');
    expect(w.machines[0]!.buffer).toEqual([{ item: lots[0]!.objet, count: 10 }]);
    expect(w.projets!.pont!.termine).toBe(1);
    expect(w.island!.parcels[index - taille]).toBe('reperee');
    expect(island.bridgeAt(bridge.x, bridge.y)).toBe(true);
    w.island!.parcels[index - taille] = 'defrichee';
    const cells = [1, 0].map((dy) => ({ x: bridge.x, y: bridge.y + dy, dir: 0 as const }));
    expect(run(w, { type: 'placeBelts', cells })).toBe('ok');
    expect(run(w, { type: 'deliverProject', projet: 'pont' })).toBe('empty');
  });
});
