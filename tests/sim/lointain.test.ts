/** Étapes 17 à 20 : convois, îlot, phare, cartographe, mine, grotte, admin. */
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../src/sim/commands';
import { buildGameData } from '../../src/sim/data';
import { islandLayout } from '../../src/sim/island';
import { createTerrain } from '../../src/sim/terrain';
import { createWorld, step } from '../../src/sim/world';
import { decodeSave, encodeSave } from '../../src/save/codec';
import { NATURE_OBSTACLE, TILE_BELT, parcelReperes } from '../../src/core/types';
import type { WorldState } from '../../src/core/types';
import { realFiles } from '../fixtures/realData';

const data = buildGameData(realFiles());
const layout = islandLayout(data)!;
const make = (admin = true): WorldState => createWorld(data, { seed: 3, size: { width: 256, height: 256 }, natural: true, island: true, admin });
/** Zone spéciale de ce type, zone d'un repère. */
const special = (type: string): number => layout.parcels.findIndex((p) => p.speciale === type);
const ofRepere = (id: string): number => layout.parcels.findIndex((p) => parcelReperes(p).some((r) => r.id === id));
/** Case relative au coin d'une zone spéciale ; case sûre d'une zone. */
const cell = (w: WorldState, z: number, lx = 0, ly = 0) => ({ x: w.island!.x + layout.parcels[z]!.x + lx, y: w.island!.y + layout.parcels[z]!.y + ly });
const inside = (w: WorldState, z: number) => ({ x: w.island!.x + layout.parcels[z]!.centre!.x, y: w.island!.y + layout.parcels[z]!.centre!.y });
const state = (w: WorldState, z: number) => w.island!.parcels[z];
/** Case libre près du départ. */
const home = (w: WorldState) => ({ x: w.island!.x + data.map!.depart.x + 1, y: w.island!.y + data.map!.depart.y + 1 });

/** Un entrepôt plein de `count` `item`, sur la parcelle de départ. */
function stock(w: WorldState, items: Array<[string, number]>): void {
  (w.reperes ??= {}).grange = 1;
  w.gold = 1_000_000;
  const at = home(w);
  for (let k = 0; k < 9; k += 1) w.cleared = { ...w.cleared, [(at.y + Math.floor(k / 3)) * w.grid.width + at.x + (k % 3)]: 1 };
  expect(applyCommand(w, { type: 'placeMachine', machine: 'entrepot', ...at, dir: 0 }, data)).toEqual({ ok: true });
  w.machines[0]!.buffer = items.map(([item, count]) => ({ item, count }));
}

describe('convois', () => {
  const start = (): WorldState => {
    const w = make(false);
    (w.reperes ??= {})['mini-port'] = 1;
    applyCommand(w, { type: 'convoyClock', now: 0 }, data);
    return w;
  };
  const def = data.convois![0]!;
  const full = (): Array<[string, number]> => {
    const sum = new Map<string, number>();
    for (const c of def.caisses) sum.set(c.objet, (sum.get(c.objet) ?? 0) + c.qte);
    return [...sum];
  };

  it('un convoi complet paie les caisses et la prime, puis un autre arrive', () => {
    const w = start();
    stock(w, full());
    const gold = w.gold;
    expect(applyCommand(w, { type: 'fillConvoy', now: 1000 }, data)).toEqual({ ok: true });
    expect(w.gold - gold).toBe(def.caisses.length * def.recompenseParCaisse.or! + def.recompenseFinale.or!);
    expect(w.convoi!.retour).toBe(1000 + def.delaiMinutes * 60_000);
    applyCommand(w, { type: 'convoyClock', now: w.convoi!.retour! }, data);
    expect(w.convoi!.remplies).toEqual([]);
    expect(w.convoi!.retour).toBeUndefined();
  });

  it('à l’échéance il part : seules les caisses remplies ont payé, rien n’est repris', () => {
    const w = start();
    const first = def.caisses[0]!;
    stock(w, [[first.objet, first.qte + 3]]);
    const gold = w.gold;
    applyCommand(w, { type: 'fillConvoy', now: 1000 }, data);
    expect(w.gold - gold).toBe(def.recompenseParCaisse.or);
    expect(w.machines[0]!.buffer).toEqual([{ item: first.objet, count: 3 }]);
    applyCommand(w, { type: 'convoyClock', now: w.convoi!.echeance + 1 }, data);
    expect(w.convoi!.retour).toBeDefined();
    expect(applyCommand(w, { type: 'fillConvoy', now: w.convoi!.echeance + 2 }, data)).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('îlot, phare, cartographe', () => {
  it('l’îlot ne s’explore qu’après la recherche navigation', () => {
    const w = make(false);
    const z = special('ilot');
    w.island!.parcels[z] = 'reperee';
    const at = inside(w, z);
    expect(applyCommand(w, { type: 'clearParcel', ...at }, data)).toEqual({ ok: false, reason: 'locked' });
    w.research.done.push('navigation');
    expect(applyCommand(w, { type: 'clearParcel', ...at }, data)).toEqual({ ok: true });
    expect(w.trouvailles?.lingot_boeuf).toBe(1);
    expect(applyCommand(w, { type: 'placeTile', ...at }, data)).toEqual({ ok: false, reason: 'sea' });
  });

  it('visiter le phare repère toute la côte de l’île 1, pas celle des autres îles', () => {
    const w = make(false);
    const z = ofRepere('phare');
    w.island!.parcels[z] = 'defrichee';
    const lighthouse = data.reperes!.find((r) => r.id === 'phare')!;
    const coast = layout.parcels.findIndex((p, i) => p.ile === '1' && p.cotiere && !p.rivage && state(w, i) === 'cachee');
    const inland = ofRepere('charronnerie');
    const far = layout.parcels.findIndex((p) => p.ile === '2' && p.cotiere);
    expect(state(w, coast)).toBe('cachee');
    const p = layout.parcels[z]!.repere!;
    expect(applyCommand(w, { type: 'visitRepere', x: w.island!.x + layout.parcels[z]!.x + p.x, y: w.island!.y + layout.parcels[z]!.y + p.y }, data)).toEqual({ ok: true });
    expect(w.reperes![lighthouse.id]).toBe(1);
    expect(state(w, coast)).toBe('reperee');
    expect(state(w, special('ilot'))).toBe('reperee');
    expect(state(w, far)).toBe('cachee');
    expect(state(w, inland)).toBe('cachee');
  });

  it('la cartographie étend le repérage à 2 zones', () => {
    const w = make(false);
    const z = ofRepere('charronnerie');
    expect(state(w, z)).toBe('cachee');
    w.research.done.push('cartographie');
    step(w, data);
    expect(state(w, z)).toBe('reperee');
  });
});

describe('mine et grotte', () => {
  it('le souterrain de la mine est posé, indestructible, et la colline bloque', () => {
    const w = make(false);
    const z = special('mine');
    w.island!.parcels[z] = 'defrichee';
    step(w, data);
    // Entrée côté gisement, sortie côté base.
    const entry = cell(w, z, 12, 9);
    const exit = cell(w, z, 8, 9);
    const i = entry.y * w.grid.width + entry.x;
    expect(w.tiles[i]).toBe(TILE_BELT);
    expect(w.tunnels![i]).toBe(exit.y * w.grid.width + exit.x);
    expect(applyCommand(w, { type: 'removeTile', ...entry }, data)).toEqual({ ok: false, reason: 'fixed' });
    expect(createTerrain(w, data).natureAt(entry.x - 2, entry.y)).toBe(NATURE_OBSTACLE);
    expect(applyCommand(w, { type: 'placeBelts', cells: [{ x: entry.x + 1, y: entry.y, dir: 3 }, { ...entry, dir: 3 }] }, data)).toEqual({ ok: true });
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))).not.toBeNull();
  });

  it('défricher la grotte donne 2 trouvailles', () => {
    const w = make();
    const z = special('grotte');
    w.island!.parcels[z] = 'reperee';
    (w.reperes ??= {}).grange = 1;
    w.admin!.tools = true;
    const cost = data.island!.iles.find((r) => r.emplacement === '2')!.coutDefrichage;
    w.pieces = { ...cost.pieces };
    stock(w, Object.entries(cost.objets));
    // Île 2 : derrière le pont (fermée), le pont réparé l'ouvre.
    w.projets = { pont: { livre: {}, termine: 1 } };
    expect(applyCommand(w, { type: 'clearParcel', ...inside(w, z) }, data)).toEqual({ ok: true });
    expect(Object.keys(w.trouvailles ?? {})).toHaveLength(2);
    expect(layout.parcels[z]!.multTrouvailles).toBe(5);
  });
});

it('chaque repère posé sur une île a son bloc sur une zone de terre ; le pont effondré reste inactif', () => {
  for (const r of data.reperes!) {
    const p = layout.parcels[ofRepere(r.id)];
    if (r.ile === undefined) {
      expect(p, r.id).toBeUndefined();
      continue;
    }
    expect([r.id, p?.mer, p?.ile]).toEqual([r.id, false, r.ile]);
  }
});

it('admin : tout débloquer répare le pont et défriche les îles faites', () => {
  const w = make();
  expect(applyCommand(w, { type: 'adminUnlockAll' }, data)).toEqual({ ok: true });
  expect(w.projets?.pont?.termine).toBe(1);
  expect(layout.parcels.every((p, i) => (p.mer && p.speciale !== 'ilot') || p.reservee || w.island!.parcels[i] === 'defrichee')).toBe(true);
  expect(Object.keys(w.reperes!)).toHaveLength(data.reperes!.length);
  expect(applyCommand(make(false), { type: 'adminUnlockAll' }, data)).toEqual({ ok: false, reason: 'adminDisabled' });
});

describe('marchand, tourbe, source chaude', () => {
  const minute = 60_000;

  it('les offres changent à chaque passage et la tente se vide', () => {
    const w = make(false);
    w.reperes!['camp-nomade'] = 1;
    applyCommand(w, { type: 'merchantClock', now: 0 }, data);
    const first = [...w.marchand!.offres];
    expect(first.length).toBeGreaterThan(0);
    applyCommand(w, { type: 'merchantClock', now: data.marchand!.dureePresenceMinutes * minute }, data);
    expect(w.marchand!.present).toBe(false);
    expect(applyCommand(w, { type: 'buyOffer', offre: first[0]! }, data)).toEqual({ ok: false, reason: 'noMerchant' });
    applyCommand(w, { type: 'merchantClock', now: (data.marchand!.dureePresenceMinutes + data.marchand!.dureeAbsenceMinutes) * minute }, data);
    expect(w.marchand!.present).toBe(true);
    expect(w.marchand!.offres).not.toEqual(first);
  });

  it('un rabais sert une fois et revient à l’annulation', () => {
    const w = make(false);
    (w.reperes ??= {}).grange = 1;
    w.gold = 100_000;
    w.rabais = { entrepot: 50 };
    const at = home(w);
    w.cleared = { ...w.cleared, [at.y * w.grid.width + at.x]: 1 };
    const cost = data.balance.machines.entrepot!.cost!;
    expect(applyCommand(w, { type: 'placeMachine', machine: 'entrepot', ...at, dir: 0 }, data)).toEqual({ ok: true });
    expect(100_000 - w.gold).toBe(Math.floor(cost / 2));
    expect(w.rabais).toEqual({});
    applyCommand(w, { type: 'undo' }, data);
    expect(w.rabais).toEqual({ entrepot: 50 });
  });

  it('une case de tourbe s’épuise puis devient constructible', () => {
    const w = make(false);
    const z = special('tourbiere');
    w.island!.parcels[z] = 'defrichee';
    w.research.done.push('tourbe');
    w.reperes = { 'cabane-naufrage': 1 };
    w.gold = 100_000;
    const at = cell(w, z, 9, 9);
    const i = at.y * w.grid.width + at.x;
    expect(applyCommand(w, { type: 'placeMachine', machine: 'extracteur', ...at, dir: 1 }, data)).toEqual({ ok: true });
    w.extrait = { [i]: 499 };
    for (let k = 0; k < 200; k += 1) step(w, data);
    expect(w.extrait[i]).toBe(500);
    expect(w.machines[0]!.buffer).toEqual([{ item: 'tourbe', count: 1 }]);
    expect(createTerrain(w, data).depositAt(at.x, at.y)).toBe(0);
    expect(decodeSave(encodeSave(w, { x: 0, y: 0, zoom: 1 }))).not.toBeNull();
  });

  it('la centrale géothermique ne se pose que sur une source chaude', () => {
    const w = make(false);
    const z = special('geyser');
    w.island!.parcels[z] = 'defrichee';
    w.reperes = { 'source-chaude': 1 };
    w.gold = 100_000;
    const off = cell(w, z, 15, 15);
    w.cleared = { ...w.cleared, [off.y * w.grid.width + off.x]: 1 };
    expect(applyCommand(w, { type: 'placeMachine', machine: 'centrale-geothermique', ...off, dir: 0 }, data)).toEqual({ ok: false, reason: 'noGeyser' });
    expect(applyCommand(w, { type: 'placeMachine', machine: 'centrale-geothermique', ...cell(w, z, 6, 8), dir: 0 }, data)).toEqual({ ok: true });
  });
});
