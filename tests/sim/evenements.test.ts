/** Événements régionaux : calendrier déterministe, épave, filon temporaire (E9). */
import { describe, expect, it } from 'vitest';
import tmjText from '../../public/maps/ile.tmj?raw';
import regions from '../../regions.json';
import carte from '../../data/carte.json';
import type { Command, GameData, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createWorld, islandLayout } from '../../src/sim';
import { activeEvents, eventFilonAt } from '../../src/sim/evenements';
import { depositAt } from '../../src/sim/terrain';
import { realFiles } from '../fixtures/realData';

const data: GameData = buildGameData({ ...realFiles(true), map: { tmj: JSON.parse(tmjText) as unknown, def: carte, silhouettes: regions.carte.silhouettes_hors_brouillard } });
const layout = islandLayout(data)!;
const MIN = 60_000;
const T0 = 1_000_000;
const game = (): WorldState => {
  const w = createWorld(data, { natural: true, island: true, admin: false, gold: 0 });
  // Toutes les parcelles ouvertes : les événements ont des cases où tomber.
  w.island!.parcels.fill('defrichee');
  return w;
};
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const clock = (w: WorldState, now: number): void => void run(w, { type: 'eventClock', now });

describe('evenements.json', () => {
  it('est valide et décrit cote et collines', () => {
    expect(data.evenements?.evenements.map((e) => e.region)).toEqual(['cote', 'collines', 'marais']);
    expect(layout.parcels.length).toBeGreaterThan(0);
  });
});

describe('calendrier', () => {
  it('ne déclenche rien avant le premier écart, puis une épave sur la côte', () => {
    const w = game();
    clock(w, T0);
    expect(activeEvents(w, data)).toHaveLength(0);
    const start = w.evenements!.regions.cote!.debut;
    expect(start - T0).toBeGreaterThanOrEqual(120 * MIN);
    clock(w, start - 1);
    expect(activeEvents(w, data)).toHaveLength(0);
    clock(w, start);
    expect(activeEvents(w, data).find((e) => e.def.region === 'cote')?.def.effet).toBe('epave');
  });

  it('est le même hors ligne : une seule heure tardive ou des heures régulières', () => {
    const a = game();
    const b = game();
    clock(a, T0);
    clock(b, T0);
    for (let t = T0; t <= T0 + 600 * MIN; t += MIN) clock(a, t);
    clock(b, T0 + 600 * MIN);
    expect(b.evenements).toEqual(a.evenements);
    expect(a.evenements?.regions.cote?.index).toBeGreaterThan(1);
  });

  it("l'événement se termine à sa fin et rien n'est détruit", () => {
    const w = game();
    clock(w, T0);
    let t = T0;
    while (activeEvents(w, data).length === 0 && t < T0 + 1000 * MIN) {
      t += MIN;
      clock(w, t);
    }
    const first = activeEvents(w, data)[0]!;
    clock(w, first.actif.fin);
    expect(w.evenements!.regions[first.def.region]!.actif).toBeUndefined();
  });
});

describe('effets', () => {
  it("l'épave se ramasse une fois : or et pièces", () => {
    const w = game();
    clock(w, T0);
    let t = T0;
    while (!activeEvents(w, data).some((e) => e.def.effet === 'epave') && t < T0 + 1000 * MIN) clock(w, (t += MIN));
    const { actif } = activeEvents(w, data).find((e) => e.def.effet === 'epave')!;
    expect(run(w, { type: 'visitRepere', x: actif.x, y: actif.y })).toBe('ok');
    expect(w.gold).toBe(150);
    expect(w.pieces?.rivet).toBe(5);
    expect(run(w, { type: 'visitRepere', x: actif.x, y: actif.y })).toBe('empty');
    expect(w.gold).toBe(150);
  });

  it('le filon est un gisement tant que l’événement dure, puis disparaît', () => {
    const w = game();
    clock(w, T0);
    let t = T0;
    while (!activeEvents(w, data).some((e) => e.def.effet === 'filon') && t < T0 + 2000 * MIN) clock(w, (t += MIN));
    const { actif } = activeEvents(w, data).find((e) => e.def.effet === 'filon')!;
    expect(eventFilonAt(w, data, actif.x, actif.y)).toBe('mine-fer');
    expect(depositAt(w, data, actif.x, actif.y)).toBeGreaterThan(0);
    clock(w, actif.fin);
    expect(eventFilonAt(w, data, actif.x, actif.y)).toBeNull();
  });
});

describe('sauvegarde', () => {
  it("l'état des événements survit à l'encodage", () => {
    const w = game();
    clock(w, T0);
    clock(w, T0 + 300 * MIN);
    const back = decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }));
    expect(back?.world.evenements).toEqual(w.evenements);
  });
});

describe('admin', () => {
  it('adminEvent lance tout de suite les événements, réservé au mode admin', () => {
    const w = game();
    expect(run(w, { type: 'adminEvent', now: T0 })).toBe('adminDisabled');
    w.admin = { tools: false } as never;
    expect(run(w, { type: 'adminEvent', now: T0 })).toBe('ok');
    expect(activeEvents(w, data).map((e) => e.def.region).sort()).toEqual(['collines', 'cote', 'marais']);
  });
});
