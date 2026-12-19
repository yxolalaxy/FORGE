/**
 * Archipel, étape 2 : les maisons débloquent machines, recettes et fonctions
 * dès la première visite ; le labo ne garde que les améliorations.
 */
import { describe, expect, it } from 'vitest';
import { NATURE_NONE, clearingCostOf, hasFunction, houseLocked, parcelReperes } from '../../src/core/types';
import type { Command, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld, isMachineLocked, islandLayout } from '../../src/sim';
import { realFiles } from '../fixtures/realData';
import { unlockLines } from '../../src/ui/repere';

const REAL = buildGameData(realFiles());
const layout = islandLayout(REAL)!;
const map = REAL.map!;
const W = map.largeur;

const newGame = (): WorldState => createWorld(REAL, { natural: true, island: true });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, REAL);
  return r.ok ? 'ok' : r.reason;
};
/** Case du bloc d'une maison. */
const houseCell = (w: WorldState, id: string): { x: number; y: number } => {
  for (const p of layout.parcels) {
    const at = parcelReperes(p).find((r) => r.id === id);
    if (at !== undefined) return { x: w.island!.x + p.x + at.x, y: w.island!.y + p.y + at.y };
  }
  throw new Error(`maison absente : ${id}`);
};
const visit = (w: WorldState, id: string): string => run(w, { type: 'visitRepere', ...houseCell(w, id) });
/** Cases libres (sans gisement) de la zone de départ. */
const startCells = (w: WorldState): Array<{ x: number; y: number }> => {
  const terrain = createTerrain(w, REAL);
  const island = createIslandQuery(w, REAL)!;
  const out: Array<{ x: number; y: number }> = [];
  map.zone.forEach((z, i) => {
    const x = i % W;
    const y = Math.floor(i / W);
    if (z === layout.depart && map.gisement[i] === -1 && island.buildable(x, y) && terrain.natureAt(x, y) === NATURE_NONE) out.push({ x, y });
  });
  return out;
};

describe('maisons de l’archipel', () => {
  it('une machine est refusée avant le premier clic sur sa maison, acceptée juste après', () => {
    const probe = newGame();
    expect(visit(probe, 'cabane-bucheron')).toBe('ok');
    const spot = startCells(probe).find((c) => run(structuredClone(probe), { type: 'placeMachine', machine: 'scierie', ...c, dir: 1 }) === 'ok')!;
    expect(spot).toBeDefined();
    const w = newGame();
    expect(run(w, { type: 'placeMachine', machine: 'scierie', ...spot, dir: 1 })).toBe('locked');
    expect(houseLocked(w, REAL, 'recettes', 'planches')).toBe(true);
    expect(visit(w, 'cabane-bucheron')).toBe('ok');
    expect(run(w, { type: 'placeMachine', machine: 'scierie', ...spot, dir: 1 })).toBe('ok');
    expect(houseLocked(w, REAL, 'recettes', 'planches')).toBe(false);
    // Un second clic ne retire rien.
    expect(visit(w, 'cabane-bucheron')).toBe('ok');
    expect(isMachineLocked(w, REAL, 'scierie')).toBe(false);
  });

  it('chaque machine et chaque recette des ères faites a une seule maison (sauf recettes avancées du labo)', () => {
    const done = new Set(REAL.eras.map((e) => e.id));
    const givers = (kind: 'machines' | 'recettes', id: string): string[] =>
      REAL.reperes!.filter((r) => r.debloque?.[kind].includes(id)).map((r) => r.id);
    for (const m of REAL.machines) if (done.has(m.era)) expect(givers('machines', m.id), m.id).toHaveLength(1);
    for (const r of REAL.recipes) {
      if (!done.has(REAL.machines.find((m) => m.id === r.machine)!.era)) continue;
      expect(givers('recettes', r.id), r.id).toHaveLength(r.research === undefined ? 1 : 0);
    }
    // Le labo ne débloque plus aucune machine.
    expect(REAL.research.flatMap((r) => r.unlocks)).toEqual([]);
  });

  it('les 5 maisons du départ sont dans la zone de départ ; l’or de départ paie 2 extracteurs, scierie, établi et entrepôt', () => {
    const start = layout.parcels[layout.depart]!;
    expect(parcelReperes(start).map((r) => r.id).sort()).toEqual(['cabane-bucheron', 'cabane-naufrage', 'cabane-outilleur', 'echoppe', 'grange']);
    const cost = (id: string): number => REAL.balance.machines[id]!.cost ?? 0;
    expect(newGame().gold).toBeGreaterThanOrEqual(2 * cost('extracteur') + cost('scierie') + cost('etabli') + cost('entrepot'));
  });

  it('partie simulée : l’île 1 se termine sans blocage, avec ses seules ressources', () => {
    const w = newGame();
    const query = createIslandQuery(w, REAL)!;
    const isle = layout.parcels.flatMap((p, i) => (p.ile === '1' && !p.mer && !p.reservee ? [i] : []));
    const houses = REAL.reperes!.filter((r) => r.ile === '1');
    const visited = new Set<string>();
    const visitCleared = (): void => {
      for (const h of houses) {
        if (visited.has(h.id)) continue;
        const z = layout.parcels.findIndex((p) => parcelReperes(p).some((r) => r.id === h.id));
        if (query.stateOf(z) !== 'defrichee') continue;
        expect(visit(w, h.id), h.id).toBe('ok');
        visited.add(h.id);
      }
    };
    /** Objets productibles : gisements des zones défrichées de l'île 1, puis recettes débloquées. */
    const producible = (): Set<string> => {
      const items = new Set<string>();
      const extractor = REAL.machines.find((m) => m.id === 'extracteur')!;
      map.gisement.forEach((g, i) => {
        const z = map.zone[i]!;
        if (g < 0 || z < 0 || layout.parcels[z]?.ile !== '1' || query.stateOf(z) !== 'defrichee' || isMachineLocked(w, REAL, 'extracteur')) return;
        const res = map.gisements[g]!.ressource;
        if (!extractor.extracts?.includes(res)) return;
        const item = REAL.resources.find((r) => r.id === res)?.item;
        if (item) items.add(item);
      });
      for (let pass = 0; pass < REAL.recipes.length; pass += 1) {
        for (const r of REAL.recipes) {
          if (r.research !== undefined || isMachineLocked(w, REAL, r.machine) || houseLocked(w, REAL, 'recettes', r.id)) continue;
          if (r.inputs.every((s) => items.has(s.item))) for (const o of r.outputs) items.add(o.item);
        }
      }
      return items;
    };
    // Rivets : les obstacles en donnent, et chaque extracteur en trouve en
    // continu (tauxPiece) : jamais un blocage, au pire une attente.
    expect(REAL.balance.machines.extracteur!.tauxPiece).toBeGreaterThan(0);
    expect(REAL.pieces!.find((x) => x.ere === REAL.eras[0]!.id)?.id).toBe('rivet');
    visitCleared();
    // Entrepôt de la zone de départ (la grange est visitée).
    const spot = startCells(w).find((c) => run(structuredClone(w), { type: 'placeMachine', machine: 'entrepot', ...c, dir: 0 }) === 'ok')!;
    expect(run(w, { type: 'placeMachine', machine: 'entrepot', ...spot, dir: 0 })).toBe('ok');
    const store = w.machines.at(-1)!;

    for (let progress = true; progress;) {
      progress = false;
      for (const z of isle) {
        if (query.stateOf(z) !== 'reperee') continue;
        const parcel = layout.parcels[z]!;
        const cost = clearingCostOf(REAL, parcel)!;
        const have = producible();
        if (!Object.keys(cost.objets).every((id) => have.has(id)) || (cost.outil !== '' && !have.has(cost.outil))) continue;
        store.buffer = [...Object.entries(cost.objets).map(([item, count]) => ({ item, count })), ...(cost.outil !== '' ? [{ item: cost.outil, count: 1 }] : [])];
        w.pieces = { ...cost.pieces };
        expect(run(w, { type: 'clearParcel', x: w.island!.x + parcel.centre!.x, y: w.island!.y + parcel.centre!.y }), `zone ${z}`).toBe('ok');
        visitCleared();
        progress = true;
      }
    }
    expect(isle.filter((z) => query.stateOf(z) !== 'defrichee')).toEqual([]);
    expect([...visited].sort()).toEqual(houses.map((h) => h.id).sort());
    // Chaque recette donnée par une maison de l'île 1 se fait avec les ressources de l'île 1.
    const have = producible();
    for (const h of houses) for (const id of h.debloque?.recettes ?? []) {
      expect(REAL.recipes.find((r) => r.id === id)!.inputs.every((s) => have.has(s.item)), id).toBe(true);
    }
  });

  it('fonctions : câbles au moulin, convois au mini port ; la fiche liste ce que la maison donne', () => {
    const w = newGame();
    expect(hasFunction(w, REAL, 'cables')).toBe(false);
    expect(run(w, { type: 'placeCables', cells: [{ x: 0, y: 0 }] })).toBe('locked');
    w.reperes = { moulin: 1 };
    expect(hasFunction(w, REAL, 'cables')).toBe(true);
    expect(hasFunction(w, REAL, 'convois')).toBe(false);
    run(w, { type: 'convoyClock', now: 0 });
    expect(w.convoi).toBeUndefined();
    w.reperes['mini-port'] = 1;
    run(w, { type: 'convoyClock', now: 0 });
    expect(w.convoi).toBeDefined();
    const bucheron = REAL.reperes!.find((r) => r.id === 'cabane-bucheron')!;
    expect(unlockLines(bucheron, REAL)).toEqual(['Machines : Scierie', 'Recettes : Planche, Cheville']);
  });
});
