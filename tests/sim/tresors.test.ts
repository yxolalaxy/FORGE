/** Rumeurs de l'auberge, cartes au trésor, caches et indices de Corvin (E8). */
import { describe, expect, it } from 'vitest';
import tmjText from '../../public/maps/ile.tmj?raw';
import regions from '../../regions.json';
import carte from '../../data/carte.json';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createWorld, islandLayout } from '../../src/sim';
import { parcelIndexAt } from '../../src/sim/island';
import { cacheAt, findFragment, fragmentCount, hintable, repereCell } from '../../src/sim/tresors';
import { realFiles } from '../fixtures/realData';

const data: GameData = buildGameData({ ...realFiles(true), map: { tmj: JSON.parse(tmjText) as unknown, def: carte, silhouettes: regions.carte.silhouettes_hors_brouillard } });
const layout = islandLayout(data)!;
const game = (): WorldState => createWorld(data, { natural: true, island: true, admin: false, gold: 1_000_000 });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const parcelAt = (w: WorldState, c: { x: number; y: number }): number => parcelIndexAt(layout, w.island!, c.x, c.y);
/** Défriche la parcelle du repère et le touche. */
function visit(w: WorldState, id: string): string {
  const cell = repereCell(w, data, id)!;
  w.island!.parcels[parcelAt(w, cell)] = 'defrichee';
  return run(w, { type: 'visitRepere', ...cell });
}
const skipQuestTalk = (w: WorldState): void => {
  // Le premier toucher d'une quête prime : on le lit avant d'attendre la rumeur.
  visit(w, 'auberge');
  run(w, { type: 'ackDialogue' });
  run(w, { type: 'ackDialogue' });
};

describe('tresors.json', () => {
  it('est valide et décrit cote et collines', () => {
    expect(data.tresors?.regions.map((r) => r.region)).toEqual(['cote', 'collines', 'marais']);
    expect(data.tresors!.rumeurs.length).toBeGreaterThan(0);
  });
});

describe('rumeurs', () => {
  it("l'aubergiste annonce un repère pas découvert, qui clignote", () => {
    const w = game();
    skipQuestTalk(w);
    expect(w.quetes!.file).toHaveLength(0);
    expect(visit(w, 'auberge')).toBe('ok');
    const talk = w.quetes!.file[0]!;
    expect(talk.pnj).toBe('maelle');
    expect(w.tresors!.flash?.jusqua).toBe(w.tick + data.tresors!.clignotementTicks);
    expect(w.tresors!.rumeurs).toBe(1);
  });

  it('ne parle pas d’un repère déjà découvert', () => {
    const w = game();
    for (const r of data.tresors!.rumeurs) w.reperes = { ...w.reperes, [r.repere]: 1 };
    skipQuestTalk(w);
    visit(w, 'auberge');
    expect(w.quetes!.file).toHaveLength(0);
  });
});

describe('cartes au trésor', () => {
  it('compte chaque source une fois, plafonne à 3 et ignore une source étrangère', () => {
    const w = game();
    expect(findFragment(w, data, 'cote', 'epave:1')).toBe(true);
    expect(findFragment(w, data, 'cote', 'epave:1')).toBe(false);
    expect(findFragment(w, data, 'collines', 'epave:2')).toBe(false);
    expect(findFragment(w, data, 'cote', 'ruine:3')).toBe(false);
    expect(findFragment(w, data, 'cote', 'epave:2')).toBe(true);
    expect(findFragment(w, data, 'cote', 'epave:3')).toBe(true);
    expect(findFragment(w, data, 'cote', 'epave:4')).toBe(false);
    expect(fragmentCount(w, 'cote')).toBe(3);
  });

  it('visiter la grotte et la mine donne des fragments des Collines', () => {
    const w = game();
    expect(visit(w, 'grotte')).toBe('ok');
    expect(visit(w, 'mine-abandonnee')).toBe('ok');
    expect(visit(w, 'grotte')).toBe('ok');
    expect(fragmentCount(w, 'collines')).toBe(2);
  });

  it('un repère déjà visité avant E8 donne quand même son fragment', () => {
    const w = game();
    w.reperes = { grotte: 1 };
    expect(visit(w, 'grotte')).toBe('ok');
    expect(fragmentCount(w, 'collines')).toBe(1);
  });

  it('carte complète : Ysa révèle la cache, qu’on ouvre sur parcelle défrichée', () => {
    const w = game();
    w.tresors = { fragments: { cote: ['epave:1', 'epave:2', 'epave:3'] }, caches: {}, rumeurs: 0, indices: [] };
    expect(visit(w, 'camp-nomade')).toBe('ok');
    const cache = w.tresors.caches.cote!;
    expect(cache).toBeDefined();
    expect(layout.parcels[parcelAt(w, cache)]!.region).toBe('cote');
    expect(cacheAt(w, cache.x, cache.y)).toBe('cote');
    w.island!.parcels[parcelAt(w, cache)] = 'cachee';
    expect(run(w, { type: 'visitRepere', ...cache })).toBe('notCleared');
    w.island!.parcels[parcelAt(w, cache)] = 'defrichee';
    expect(run(w, { type: 'visitRepere', ...cache })).toBe('ok');
    expect(w.pieces!.rivet).toBeGreaterThanOrEqual(20);
    expect(cacheAt(w, cache.x, cache.y)).toBeNull();
    expect(run(w, { type: 'visitRepere', ...cache })).toBe('empty');
  });

  it('la cache est la même pour la même graine', () => {
    const a = game();
    const b = game();
    for (const w of [a, b]) {
      w.tresors = { fragments: { cote: ['epave:1', 'epave:2', 'epave:3'] }, caches: {}, rumeurs: 0, indices: [] };
      visit(w, 'camp-nomade');
    }
    expect(a.tresors!.caches).toEqual(b.tresors!.caches);
  });

  it('se sauvegarde', () => {
    const w = game();
    w.tresors = { fragments: { cote: ['epave:4'] }, caches: { cote: { x: 5, y: 6 } }, rumeurs: 2, indices: ['epave:4'], flash: { x: 1, y: 2, jusqua: 300 } };
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))?.world.tresors).toEqual(w.tresors);
  });
});

describe('Corvin', () => {
  it('vend un indice : une source clignote, jamais la même deux fois', () => {
    const w = game();
    const total = hintable(w, data).length;
    expect(total).toBeGreaterThan(0);
    w.marchand = { origine: 0, passage: 0, present: true, offres: ['indice-fragment'], prises: [] };
    expect(run(w, { type: 'buyOffer', offre: 'indice-fragment' })).toBe('ok');
    expect(w.tresors!.indices).toHaveLength(1);
    expect(w.tresors!.flash).toBeDefined();
    expect(hintable(w, data)).toHaveLength(total - 1);
    expect(w.gold).toBe(1_000_000 - 450);
  });
});
