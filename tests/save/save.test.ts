/**
 * F1.5 — sauvegarde : une partie rechargée évolue comme une partie jamais
 * fermée, un contenu illisible est mis de côté, rien ne plante.
 */
import { describe, expect, it } from 'vitest';
import type { GameData, WorldState } from '../../src/core/types';
import { ADMIN_SAVE_KEY, BACKUP_PREFIX, createAutosave, decodeSave, encodeSave, loadGame, SAVE_KEY } from '../../src/save/index';
import type { SaveStore } from '../../src/save/index';
import { applyCommand, buildGameData, createMarket, createWorld, step } from '../../src/sim/index';
import { clone, fixtureData, lineCells, MACHINE } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const CAMERA = { x: 100, y: 200, zoom: 1.5 };

function memoryStore(initial: Record<string, string> = {}): SaveStore & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    read: async (k) => map.get(k) ?? null,
    write: async (k, v) => void map.set(k, v),
    remove: async (k) => void map.delete(k),
  };
}

const run = (w: WorldState, d: GameData, ticks: number): void => {
  for (let i = 0; i < ticks; i += 1) step(w, d);
};

/** Extracteur sur un gisement compatible, suivi d'un tapis qui transporte des objets. */
function busyWorld(d: GameData): WorldState {
  const w = createWorld(d, { size: { width: 16, height: 16 }, seed: 3 });
  const i = w.deposits.findIndex((k, t) => k === 1 && t % 16 < 10);
  const x = i % 16;
  const y = (i - x) / 16;
  expect(applyCommand(w, { type: 'placeMachine', machine: MACHINE, x, y, dir: 1 }, d).ok).toBe(true);
  expect(applyCommand(w, { type: 'placeBelts', cells: lineCells(x + 1, y, 1, 5) }, d).ok).toBe(true);
  run(w, d, 137);
  expect(w.belts[0]?.items.length).toBeGreaterThan(0);
  return w;
}

describe('save — format (F1.5)', () => {
  it('rechargée, une partie évolue exactement comme une partie jamais fermée', () => {
    const d = fixtureData();
    const w = busyWorld(d);
    const save = decodeSave(encodeSave(w, CAMERA));
    expect(save?.camera).toEqual(CAMERA);
    expect(save?.world).toEqual(w);
    run(w, d, 500);
    run(save!.world, d, 500);
    expect(save!.world).toEqual(w);
  });

  it('tolère une machine disparue des données', () => {
    const d = fixtureData();
    const save = decodeSave(encodeSave(busyWorld(d), CAMERA))!;
    d.machines = [];
    d.balance.machines = {};
    expect(() => run(save.world, d, 50)).not.toThrow();
  });

  it('refuse un contenu illisible, d’une autre version ou incohérent', () => {
    const good = JSON.parse(encodeSave(busyWorld(fixtureData()), CAMERA));
    const broken = (change: (s: typeof good) => void): string => {
      const s = clone(good);
      change(s);
      return JSON.stringify(s);
    };
    const cases = [
      '',
      '{',
      'null',
      broken((s) => (s.version = 3)),
      broken((s) => (s.version = 5)),
      broken((s) => delete s.world.research),
      broken((s) => s.world.tiles.pop()),
      broken((s) => (s.world.machines = [])),
      broken((s) => (s.world.machines[0].dir = 7)),
      broken((s) => (s.world.belts[0].tiles = [9999])),
      broken((s) => (s.world.belts[0].tailGap += 1)),
      broken((s) => (s.world.belts = [])),
    ];
    for (const text of cases) expect(decodeSave(text)).toBeNull();
    expect(decodeSave(broken((s) => (s.camera = { x: 'a' })))?.camera).toBeNull();
  });
});

describe('save — compatibilité des anciennes parties (F2)', () => {
  it('une sauvegarde F1.5 (sans or ni marché) se charge avec les valeurs par défaut', () => {
    const d = fixtureData();
    const w = busyWorld(d);
    const old = JSON.parse(encodeSave(w, CAMERA));
    delete old.world.gold;
    delete old.world.market;
    delete old.world.power;
    const save = decodeSave(JSON.stringify(old));
    expect(save).not.toBeNull();
    expect(save!.world.gold).toBe(0);
    expect(save!.world.market).toEqual(createMarket(w.seed));
    expect(save!.world.power).toEqual({ capacityKw: 0, demandKw: 0, suppliedKw: 0 });
    // Puis elle évolue comme une partie neuve aux mêmes valeurs.
    w.gold = 0;
    w.market = createMarket(w.seed);
    run(w, d, 300);
    run(save!.world, d, 300);
    expect(save!.world).toEqual(w);
  });

  it('refuse un marché, un solde ou un bilan électrique mal formés', () => {
    const good = JSON.parse(encodeSave(busyWorld(fixtureData()), CAMERA));
    const broken = (change: (s: typeof good) => void): string => {
      const s = clone(good);
      change(s);
      return JSON.stringify(s);
    };
    for (const text of [
      broken((s) => (s.world.gold = -1)),
      broken((s) => (s.world.gold = 1.5)),
      broken((s) => (s.world.market = { rng: 1 })),
      broken((s) => (s.world.market.quotes.fer = { trend: 1000, saturation: 0, price: 0, history: [] })),
      broken((s) => (s.world.power = { capacityKw: 1 })),
      broken((s) => (s.world.machines[0].charge = 5000)),
    ]) {
      expect(decodeSave(text)).toBeNull();
    }
  });
});

describe('save — chargement et écriture (F1.5)', () => {
  it('met de côté une sauvegarde illisible au lieu de la perdre', async () => {
    const store = memoryStore({ [SAVE_KEY]: 'abîmée' });
    expect(await loadGame(store)).toEqual({ status: 'corrupt' });
    const backup = [...store.map].find(([k]) => k.startsWith(BACKUP_PREFIX));
    expect(backup?.[1]).toBe('abîmée');
  });

  it('une partie d’avant l’archipel (version 3) : « la carte a changé », mise de côté, la clé principale intacte', async () => {
    const old = JSON.stringify({ version: 3, world: { tick: 1 }, camera: null });
    const store = memoryStore({ [SAVE_KEY]: old });
    expect(await loadGame(store)).toEqual({ status: 'outdated' });
    expect(store.map.get(SAVE_KEY)).toBe(old);
    const backup = [...store.map].find(([k]) => k.startsWith(BACKUP_PREFIX));
    expect(backup?.[1]).toBe(old);
  });

  it('distingue l’absence de partie d’un stockage en panne', async () => {
    expect(await loadGame(memoryStore())).toEqual({ status: 'none' });
    const down = memoryStore();
    down.read = () => Promise.reject(new Error('bloqué'));
    expect(await loadGame(down)).toEqual({ status: 'unavailable' });
  });

  it('écrit dans l’ordre, puis plus rien après effacement', async () => {
    const store = memoryStore();
    let text = 'a';
    let errors = 0;
    const autosave = createAutosave(store, () => text, () => (errors += 1));
    void autosave.save();
    text = 'b';
    await autosave.save();
    expect(store.map.get(SAVE_KEY)).toBe('b');
    await autosave.discard();
    await autosave.save();
    expect(store.map.has(SAVE_KEY)).toBe(false);
    expect(errors).toBe(0);
  });

  it('signale un échec d’écriture sans rejeter', async () => {
    const store = memoryStore();
    store.write = () => Promise.reject(new Error('quota'));
    let errors = 0;
    await createAutosave(store, () => 'x', () => (errors += 1)).save();
    expect(errors).toBe(1);
  });
});

describe('save — mode admin', () => {
  it('lit et écrit sa propre clé, sans toucher la vraie partie', async () => {
    const d = fixtureData();
    const store = memoryStore({ [SAVE_KEY]: 'vraie partie' });
    expect(await loadGame(store, ADMIN_SAVE_KEY)).toEqual({ status: 'none' });
    const w = createWorld(d, { size: { width: 8, height: 8 }, admin: true });
    const autosave = createAutosave(store, () => encodeSave(w, CAMERA), () => {}, ADMIN_SAVE_KEY);
    await autosave.save();
    const loaded = await loadGame(store, ADMIN_SAVE_KEY);
    expect(loaded.status === 'loaded' && loaded.save.world.admin).toEqual({ unlimitedPower: false });
    expect(store.map.get(SAVE_KEY)).toBe('vraie partie');
    await autosave.discard();
    expect([...store.map.keys()]).toEqual([SAVE_KEY]);
  });
});

describe('save — recherche linéaire → arbre', () => {
  const d = buildGameData(realFiles());
  const order = ['scierie', 'four', 'terre-cuite', 'usine', 'commerce', 'vapeur', 'electricite'];

  /** Sauvegarde à l'ancien format : `done` numérique et `delivered`. */
  const legacy = (done: number, delivered: Array<{ item: string; count: number }>): string => {
    const raw = JSON.parse(encodeSave(createWorld(d, { size: { width: 16, height: 16 } }), CAMERA));
    raw.world.research = { done, delivered };
    return JSON.stringify(raw);
  };

  it.each(order.map((id, n) => [n, id] as const))('%i recherches faites : mêmes acquis, « %s » en cours', (n, id) => {
    const first = d.balance.research[id]![0]!;
    const w = decodeSave(legacy(n, [{ item: first.item, count: 3 }]))!.world;
    expect(w.research).toEqual({ done: order.slice(0, n), active: id, progress: { [id]: [{ item: first.item, count: 3 }] } });
    // L'ordre ancien respecte les prérequis de l'arbre : la livraison reprend.
    expect(applyCommand(w, { type: 'selectResearch', research: id }, d)).toEqual({ ok: true });
    expect(decodeSave(encodeSave(w, CAMERA))!.world.research).toEqual(w.research);
  });

  it('tout terminé, ou rien livré', () => {
    expect(decodeSave(legacy(order.length, []))!.world.research).toEqual({ done: order, active: null, progress: {} });
    expect(decodeSave(legacy(0, []))!.world.research).toEqual({ done: [], active: 'scierie', progress: {} });
  });

  it('refuse une recherche mal formée', () => {
    for (const research of [{ done: -1, delivered: [] }, { done: [1], active: null, progress: {} }, { done: [], active: 3, progress: {} }, { done: [], active: null, progress: { four: 1 } }]) {
      const raw = JSON.parse(legacy(0, []));
      raw.world.research = research;
      expect(decodeSave(JSON.stringify(raw))).toBeNull();
    }
  });
});
