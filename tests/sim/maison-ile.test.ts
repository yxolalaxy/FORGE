/** Bonus de la maison, socles et pont (ile.md, étapes 14 à 16). */
import { describe, expect, it } from 'vitest';
import { NATURE_NONE, NEW_GAME_GRID_SIZE, showcasePct, storedCount, TICKS_PER_MINUTE } from '../../src/core/types';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createWorld, grantTrouvaille, natureAt, step } from '../../src/sim/index';
import { decodeSave, encodeSave } from '../../src/save/index';
import { realFiles } from '../fixtures/realData';

const REAL: GameData = buildGameData(realFiles(true));
const newGame = (): WorldState => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0, admin: true });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};
const reload = (w: WorldState): WorldState => decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))!.world;
const objects = REAL.trouvailles!.filter((t) => t.type === 'objet' && t.ere === 'artisanat');
const fill = (w: WorldState): void => objects.forEach((t) => grantTrouvaille(w, t.id, 0));
/** Première case libre près du départ. */
const freeCell = (w: WorldState): { x: number; y: number } => {
  const { x: cx, y } = REAL.map!.depart;
  for (let x = cx; ; x += 1) if (natureAt(w, REAL, x, y) === NATURE_NONE) return { x, y };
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
  it('donnée inactive (archipel, étape 1) : pas posé, l’île 2 reste fermée', () => {
    const w = newGame();
    const island = createIslandQuery(w, REAL)!;
    expect(REAL.reperes!.some((r) => r.id === 'pont-effondre')).toBe(true);
    expect(REAL.projets!.some((p) => p.id === 'pont')).toBe(true);
    expect(island.layout.parcels.some((p) => p.repere?.id === 'pont-effondre')).toBe(false);
    island.layout.parcels.forEach((p, i) => {
      if (p.ile === '2') expect(island.stateOf(i)).toBe('cachee');
    });
  });
});
