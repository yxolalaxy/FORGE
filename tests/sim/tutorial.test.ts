/** Îlot du naufrage (E6) : étapes, défrichage gratuit, radeau, passage à la grande île. */
import { describe, expect, it } from 'vitest';
import ilotText from '../../public/maps/ilot.tmj?raw';
import carte from '../../data/carte.json';
import tutoriel from '../../data/tutoriel.json';
import { applyCommand, buildGameData, carryOver, createWorld, islandLayout, step, withTutorial } from '../../src/sim';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { realFiles } from '../fixtures/realData';

const files = realFiles(true);
delete files.projets;
delete files.passages;
delete files.convois;
delete files.marchand;
delete files.quetes;
const map = { tmj: JSON.parse(ilotText) as unknown, def: { ...carte, depart: tutoriel.carte.depart, rive2: '' }, silhouettes: tutoriel.carte.silhouettes };
const data: GameData = withTutorial(buildGameData({ ...files, map }), tutoriel);
const fresh = (): WorldState => createWorld(data, { natural: true, island: true });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
/** Avance jusqu'à la prochaine évaluation des conditions. */
const tick = (w: WorldState): void => {
  for (let i = 0; i < 10; i += 1) step(w, data);
};

describe('îlot du naufrage', () => {
  it('démarre à l’étape 1, avec l’or et les recherches de départ', () => {
    const w = fresh();
    expect(w.tutoriel).toEqual({ etape: 0, depuis: 0, base: 0 });
    expect(w.gold).toBe(tutoriel.orDepart);
    expect(w.research.done).toEqual([]);
    expect(w.maison).toBe(false);
  });

  it('la parcelle à défricher est repérée et se défriche gratuitement', () => {
    const w = fresh();
    const layout = islandLayout(data)!;
    const k = layout.parcels.findIndex((p) => p.ferme);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(w.island!.parcels[k]).toBe('reperee');
    const { x, y } = layout.parcels[k]!.centre!;
    expect(run(w, { type: 'clearParcel', x, y })).toBe('ok');
    expect(w.island!.parcels[k]).toBe('defrichee');
  });

  it('chaque condition fait avancer d’une étape (cagettes et prologue à la bouteille)', () => {
    const w = fresh();
    const at = (): number => w.tutoriel!.etape;
    const gisement = data.map!.gisement.findIndex((g) => g >= 0 && data.map!.gisements[g]!.ressource === 'foret');
    const W = data.map!.largeur;
    expect(run(w, { type: 'placeMachine', machine: 'extracteur', x: gisement % W, y: Math.floor(gisement / W), dir: 0 })).toBe('ok');
    tick(w);
    expect(at()).toBe(1);
    w.stats = { made: { planche: 10, cheville: 1 }, used: {}, earned: 5 };
    for (let i = 0; i < 5; i += 1) tick(w);
    expect(at()).toBe(5);
    w.machines.push({ id: w.nextEntityId++, machine: 'labo', x: 0, y: 0, dir: 0, progress: 0, buffer: [], input: [], recetteId: null });
    tick(w);
    expect(at()).toBe(6);
    const layout = islandLayout(data)!;
    const k = layout.parcels.findIndex((p) => p.ferme);
    run(w, { type: 'clearParcel', x: layout.parcels[k]!.centre!.x, y: layout.parcels[k]!.centre!.y });
    tick(w);
    expect(at()).toBe(7);
    expect(w.reserve?.cagette).toBe(tutoriel.cagettesEpave);
    expect(w.tutoriel!.prologue).toBe(1);
    expect(w.journal).toEqual([1]);
    expect(run(w, { type: 'ackPrologue' })).toBe('ok');
    expect(w.tutoriel!.prologue).toBeUndefined();
    w.projets = { radeau: { livre: {}, termine: 1 } };
    tick(w);
    expect(at()).toBe(8);
  });

  it('la grande île garde l’or et les recherches ; passer donne l’or de fin et le journal 1', () => {
    const w = fresh();
    w.gold = 1234;
    w.research.done.push('four');
    const big = createWorld(data, { natural: true, island: true });
    carryOver(w, big, data.tutoriel!, false);
    expect(big.gold).toBe(1234);
    expect(big.research.done).toContain('four');
    carryOver(w, big, data.tutoriel!, true);
    expect(big.gold).toBe(tutoriel.orFin);
    expect(big.journal).toEqual([1]);
  });

  it('un extracteur collé à l’entrée d’une scierie la nourrit sans tapis', () => {
    const W = data.map!.largeur;
    const g = data.map!.gisement.findIndex((k, i) => k >= 0 && data.map!.gisements[k]!.ressource === 'foret' && data.map!.gisement[i + 1] !== undefined);
    const ex = g % W;
    const ey = Math.floor(g / W);
    let fed = 0;
    for (const dir of [0, 1, 2, 3] as const) {
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const w = createWorld(data, { natural: true, island: true, gold: 1_000_000 });
          if (run(w, { type: 'placeMachine', machine: 'extracteur', x: ex, y: ey, dir }) !== 'ok') continue;
          if (run(w, { type: 'placeMachine', machine: 'scierie', x: ex + dx, y: ey + dy, dir }) !== 'ok') continue;
          for (let i = 0; i < 600; i += 1) step(w, data);
          if ((w.stats?.made.planche ?? 0) > 0) fed += 1;
        }
      }
    }
    expect(fed).toBeGreaterThan(0);
  });
});
