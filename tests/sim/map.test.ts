/** Grande île (carte Tiled) : génération, zones de brouillard, contenu branché (E3, E4). */
import { describe, expect, it } from 'vitest';
import tmjText from '../../public/maps/ile.tmj?raw';
import regions from '../../regions.json';
import carte from '../../data/carte.json';
import ile from '../../data/ile.json';
import reperesJson from '../../data/reperes.json';
import epavesJson from '../../data/epaves.json';
import eras from '../../data/eras.json';
import manifest from '../../public/assets/forge_assets/manifest.json';
import { DEPOSIT_NONE, NATURE_NONE, NATURE_OBSTACLE, NATURE_WATER, TILE_MACHINE, finiteStockAt } from '../../src/core/types';
import type { Command, GameData, ItemStack, WorldState } from '../../src/core/types';
import { decodeSave, encodeSave } from '../../src/save';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld, drawTrouvaille, islandLayout, step } from '../../src/sim';
import { openBank } from '../../src/sim/island';
import { realFiles } from '../fixtures/realData';
import { generateIsland, toTmj, type GameSpec, type WorldSpec } from '../../scripts/ileGen';

const tmj = JSON.parse(tmjText) as unknown;
const files = { tmj, def: carte, silhouettes: regions.carte.silhouettes_hors_brouillard };
const data: GameData = buildGameData({ ...realFiles(true), map: files });
const map = data.map!;
const layout = islandLayout(data)!;
const W = map.largeur;

const newGame = (admin = false): WorldState => createWorld(data, { natural: true, island: true, admin, gold: 1_000_000 });
const run = (w: WorldState, cmd: Command): string => {
  const r = applyCommand(w, cmd, data);
  return r.ok ? 'ok' : r.reason;
};
const cellOf = (nom: string): [number, number] => {
  const i = map.terrain.findIndex((k) => map.terrains[k]!.nom === nom);
  return [i % W, Math.floor(i / W)];
};
const regionId = (i: number): string | undefined => map.regions[map.region[i]!]?.id;
const inRegions = (o: { props: Record<string, unknown> }): boolean => o.props.region === 'cote' || o.props.region === 'collines';

const spec: GameSpec = {
  tailleParcelle: ile.tailleParcelle,
  speciales: ile.speciales,
  reperes: reperesJson as unknown as GameSpec['reperes'],
  epaves: epavesJson as unknown as GameSpec['epaves'],
  eres: eras.map((e) => e.id),
};

describe('générateur de la grande île', () => {
  it('est déterministe, sans problème, et la carte du dépôt est à jour', () => {
    const a = generateIsland(regions as unknown as WorldSpec, spec);
    const b = generateIsland(structuredClone(regions) as unknown as WorldSpec, spec);
    expect(a.problems).toEqual([]);
    expect(b.zone).toEqual(a.zone);
    expect(b.items).toEqual(a.items);
    const text = toTmj(a.width, a.height, a.seed, a.terrain, a.region, regions.regions, a.items, { zone: a.zone, count: a.zoneCount });
    expect(text).toBe(tmjText);
  });
});

describe('zones de brouillard', () => {
  it('couvrent toute la terre, sans déborder d’une région, chacune d’un seul tenant', () => {
    const count = map.zoneRegion.length;
    for (let i = 0; i < map.zone.length; i += 1) {
      if (map.region[i]! >= 0) expect(map.zone[i]).toBeGreaterThanOrEqual(0);
      const z = map.zone[i]!;
      if (z >= 0 && map.zoneRegion[z]! >= 0) expect(map.region[i]).toBe(map.zoneRegion[z]);
    }
    const seen = new Uint8Array(map.zone.length);
    let parts = 0;
    for (let s = 0; s < map.zone.length; s += 1) {
      if (seen[s] || map.zone[s]! < 0) continue;
      parts += 1;
      const queue = [s];
      seen[s] = 1;
      for (let k = 0; k < queue.length; k += 1) {
        const i = queue[k]!;
        const x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < map.zone.length && !seen[j] && map.zone[j] === map.zone[i]) {
            seen[j] = 1;
            queue.push(j);
          }
        }
      }
    }
    expect(parts).toBe(count);
  });

  it('ont une taille jouable et des contours libres (pas des carrés)', () => {
    const sizes = new Map<number, number>();
    map.zone.forEach((z) => z >= 0 && sizes.set(z, (sizes.get(z) ?? 0) + 1));
    const land = [...sizes.entries()].filter(([z]) => map.zoneRegion[z]! >= 0).map(([, n]) => n);
    expect(Math.min(...land)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...land)).toBeLessThanOrEqual(600);
    const cote = layout.parcels.filter((p) => p.region === 'cote' && !p.mer);
    expect(cote.length).toBeGreaterThanOrEqual(15);
    // Une zone carrée remplirait sa boîte englobante.
    let square = 0;
    for (const [z, n] of sizes) {
      const cells = map.zone.flatMap((v, i) => (v === z ? [i] : []));
      const xs = cells.map((i) => i % W);
      const ys = cells.map((i) => Math.floor(i / W));
      if ((Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1) === n) square += 1;
    }
    expect(square).toBeLessThan(sizes.size / 10);
  });

  it('suivent les régions : Côte ouverte, Collines derrière le pont, le reste fermé', () => {
    const w = newGame();
    const island = createIslandQuery(w, data)!;
    layout.parcels.forEach((p, i) => {
      if (p.region === 'collines' && !p.mer) expect(p.rive).toBe(2);
      else if (p.region !== 'cote' && !p.mer) expect(p.ferme).toBe(true);
      if (p.ferme || p.rive) expect(island.stateOf(i)).toBe('cachee');
    });
    const states = layout.parcels.map((_, i) => island.stateOf(i));
    expect(states.filter((s) => s === 'defrichee').length).toBeGreaterThanOrEqual(3);
    expect(states.filter((s) => s === 'reperee').length).toBeGreaterThanOrEqual(3);
  });
});

describe('carte Tiled de la grande île', () => {
  it('impose sa taille et charge terrains, régions et objets', () => {
    expect(newGame().grid).toEqual({ width: map.largeur, height: map.hauteur });
    expect(map.largeur).toBeGreaterThan(128);
    expect(map.regions[map.regionDepart]!.id).toBe('cote');
    expect(map.objets.length).toBeGreaterThan(100);
  });

  it('rend le sol, l’eau, les falaises et les récifs', () => {
    const terrain = createTerrain(newGame(), data);
    expect(terrain.natureAt(...cellOf('eau_profonde'))).toBe(NATURE_WATER);
    expect(terrain.natureAt(...cellOf('falaise'))).toBe(NATURE_OBSTACLE);
    const reef = map.objets.find((o) => o.type === 'recif')!;
    expect(terrain.natureAt(reef.x, reef.y)).toBe(NATURE_OBSTACLE);
    expect(terrain.groundAt!(map.depart.x, map.depart.y)).toMatch(/^tiles\//);
  });

  it('n’utilise que des images du pack', () => {
    const keys = new Set(manifest.assets.map((a) => a.key));
    const used = [...map.terrains.flatMap((t) => [t.tuile, t.objet]), ...map.silhouettes.map((s) => s.image), map.recif];
    for (const key of used) if (key !== undefined) expect(keys).toContain(key);
    expect(map.silhouettes).toHaveLength(5);
  });

  it('relit une partie neuve et refuse les versions 1 et 2', () => {
    const text = encodeSave(newGame(), { x: 0, y: 0, zoom: 1 });
    expect(decodeSave(text)).not.toBeNull();
    expect(decodeSave(text.replace('"version":3', '"version":2'))).toBeNull();
    expect(decodeSave(text.replace('"version":3', '"version":1'))).toBeNull();
  });
});

describe('contenu existant replacé (E4)', () => {
  it('tous les repères du jeu sont sur la carte, hors de l’eau (le pont, sur sa rivière)', () => {
    const placed = map.objets.filter((o) => typeof o.props.repere === 'string');
    for (const r of data.reperes!) expect(placed.map((o) => o.props.repere)).toContain(r.id);
    for (const o of placed.filter(inRegions)) {
      const def = data.reperes!.find((r) => r.id === o.props.repere)!;
      const [w, h] = def.bloc.taille;
      for (let dy = 0; dy < h; dy += 1) {
        for (let dx = 0; dx < w; dx += 1) {
          const t = map.terrains[map.terrain[(o.y + dy) * W + o.x + dx]!]!;
          expect(t.bloque).toBeFalsy();
          if (def.repare === undefined) expect(t.eau, `${def.id} dans l'eau`).toBeFalsy();
          else expect(t.eau).toBe(true);
        }
      }
      const p = layout.parcels[map.zone[o.y * W + o.x]!]!;
      expect(p.repere?.id).toBe(def.id);
      expect(p.x + p.repere!.x).toBe(o.x);
    }
  });

  it('les parcelles spéciales et les épaves sont posées dans leur région', () => {
    const types = layout.parcels.map((p) => p.speciale);
    for (const t of ['depart', 'ruine', 'gisement', 'ilot', 'mine', 'grotte', 'tourbiere', 'geyser'] as const) expect(types).toContain(t);
    const wrecks = layout.parcels.flatMap((p) => (p.epave ? [p.epave.id] : []));
    expect(wrecks).toContain('barque');
    expect(wrecks).toContain('navire-marchand');
    const islet = layout.parcels.find((p) => p.speciale === 'ilot')!;
    expect(islet.mer).toBe(true);
    expect(islet.region).toBe('cote');
  });

  it('les 23 trouvailles sont réparties entre la Côte, les Collines et le Marais', () => {
    const list = data.trouvailles!;
    expect(list).toHaveLength(23);
    for (const t of list) expect(['cote', 'collines', 'marais']).toContain(t.region);
    const w = newGame();
    const fromCote = drawTrouvaille(w, data, 'obstacle', 3, 'artisanat', null, 'cote');
    expect(list.find((t) => t.id === fromCote)?.region).toBe('cote');
    const fromHills = drawTrouvaille(w, data, 'ruine', 3, 'fer', null, 'collines');
    expect(list.find((t) => t.id === fromHills)?.region).toBe('collines');
  });

  it('chaque gisement de la Côte et des Collines est extractible ; l’étain attend sa recherche', () => {
    const w = newGame();
    const terrain = createTerrain(w, data);
    const kinds = new Set<string>();
    for (let i = 0; i < map.gisement.length; i += 1) {
      const g = map.gisement[i]!;
      if (g < 0) continue;
      const x = i % W;
      const y = Math.floor(i / W);
      const res = map.gisements[g]!.ressource;
      expect(w.depositResources[terrain.depositAt(x, y) - 1]).toBe(res);
      expect(terrain.natureAt(x, y)).toBe(NATURE_NONE);
      kinds.add(res);
    }
    for (const r of ['foret', 'roche', 'glaisiere', 'plage', 'mine-fer', 'mine-cuivre', 'filon-etain']) expect(kinds).toContain(r);
    // Chaque objet gisement de ces régions a bien son amas.
    for (const o of map.objets.filter((ob) => ob.type === 'gisement' && inRegions(ob))) {
      if (o.nom in carte.gisements) expect(map.gisement[o.y * W + o.x]).toBeGreaterThanOrEqual(0);
    }
    // Tourbières à stock fini et sources chaudes.
    const peat = map.speciales.filter((s) => s.type === 'tourbiere');
    expect(peat).toHaveLength(2);
    const p0 = peat[0]!;
    const half = Math.floor(ile.tailleParcelle / 2);
    expect(finiteStockAt(w, data, p0.x + half, p0.y + half)?.total).toBe(500);
    expect(w.depositResources[terrain.depositAt(p0.x + half, p0.y + half) - 1]).toBe('tourbe');
    const island = createIslandQuery(w, data)!;
    const geyser = map.speciales.find((s) => s.type === 'geyser')!;
    const g0 = (geyser.donnees.geysers as Array<{ x: number; y: number }>)[0]!;
    expect(island.geyserAt(geyser.x + g0.x, geyser.y + g0.y)).toBe(true);
  });
});

describe('partie jouable au départ', () => {
  const stocked = (stock: ItemStack[]): WorldState => {
    const w = newGame();
    const free = map.zone.findIndex((z, i) => z === layout.depart && createTerrain(w, data).natureAt(i % W, Math.floor(i / W)) === NATURE_NONE && map.gisement[i] === -1);
    w.machines.push({ id: w.nextEntityId++, machine: 'entrepot', x: free % W, y: Math.floor(free / W), dir: 0, progress: 0, buffer: stock, input: [], recetteId: null });
    w.tiles[free] = TILE_MACHINE;
    return w;
  };

  it('bois, pierre, argile et sable : un extracteur posé sur la zone défrichée produit', () => {
    const w = newGame();
    const island = createIslandQuery(w, data)!;
    const terrain = createTerrain(w, data);
    const placed: Array<{ res: string; id: number }> = [];
    for (const res of ['foret', 'roche', 'glaisiere', 'plage']) {
      const i = map.gisement.findIndex((g, c) => g >= 0 && map.gisements[g]!.ressource === res && island.buildable(c % W, Math.floor(c / W)) && terrain.natureAt(c % W, Math.floor(c / W)) === NATURE_NONE);
      expect(i, `${res} accessible au départ`).toBeGreaterThanOrEqual(0);
      expect(run(w, { type: 'placeMachine', machine: 'extracteur', x: i % W, y: Math.floor(i / W), dir: 0 })).toBe('ok');
      placed.push({ res, id: w.machines.at(-1)!.id });
    }
    for (let k = 0; k < 600; k += 1) step(w, data);
    for (const { id } of placed) {
      const m = w.machines.find((x) => x.id === id)!;
      expect(m.buffer.reduce((n, s) => n + s.count, 0)).toBeGreaterThan(0);
    }
  });

  it('une zone repérée se défriche avec planches, rivets et hache ; ses voisines sont repérées', () => {
    const w = stocked([{ item: 'planche', count: 25 }, { item: 'hache', count: 1 }]);
    w.pieces = { rivet: 5 };
    const island = createIslandQuery(w, data)!;
    const index = layout.parcels.findIndex((p, i) => p.region === 'cote' && island.stateOf(i) === 'reperee' && !p.mer);
    const c = layout.parcels[index]!.centre!;
    const before = layout.parcels.filter((_, i) => island.stateOf(i) === 'reperee').length;
    expect(run(w, { type: 'clearParcel', x: c.x, y: c.y })).toBe('ok');
    expect(island.stateOf(index)).toBe('defrichee');
    expect(island.buildable(c.x, c.y) || createTerrain(w, data).natureAt(c.x, c.y) !== NATURE_NONE).toBe(true);
    expect(layout.parcels.filter((_, i) => island.stateOf(i) === 'reperee').length).toBeGreaterThanOrEqual(before - 1);
  });

  it('les zones de départ ont des obstacles qui donnent des rivets', () => {
    const open = layout.parcels.filter((p, i) => createIslandQuery(newGame(), data)!.stateOf(i) === 'defrichee');
    expect(open.reduce((n, p) => n + p.obstacles.length, 0)).toBeGreaterThan(0);
  });

  it('le pont réparé ouvre les Collines et devient praticable', () => {
    const w = newGame(true);
    expect(run(w, { type: 'adminClearIsland' })).toBe('ok');
    const bridge = map.objets.find((o) => o.props.repere === 'pont-effondre')!;
    const island = createIslandQuery(w, data)!;
    const terrain = createTerrain(w, data);
    expect(island.repereAt(bridge.x, bridge.y)?.def.id).toBe('pont-effondre');
    expect(terrain.natureAt(bridge.x, bridge.y)).toBe(NATURE_OBSTACLE);
    (w.projets ??= {}).pont = { livre: {}, termine: 1 };
    expect(island.bridgeAt(bridge.x, bridge.y)).toBe(true);
    expect(terrain.natureAt(bridge.x, bridge.y)).toBe(NATURE_NONE);
    expect(terrain.depositAt(bridge.x, bridge.y)).toBe(DEPOSIT_NONE);
  });

  it('le pont repère les Collines voisines à sa réparation', () => {
    const w = newGame();
    const island = createIslandQuery(w, data)!;
    const hills = layout.parcels.flatMap((p, i) => (p.region === 'collines' ? [i] : []));
    expect(hills.every((i) => island.stateOf(i) === 'cachee')).toBe(true);
    const bridge = map.objets.find((o) => o.props.repere === 'pont-effondre')!;
    expect(regionId(bridge.y * W + bridge.x)).toBe('cote');
    expect(regionId(bridge.y * W + bridge.x - 1)).toBe('collines');
    w.island!.parcels[map.zone[bridge.y * W + bridge.x]!] = 'defrichee';
    w.projets = { pont: { livre: {}, termine: 1 } };
    openBank(w, data, 'pont');
    expect(hills.some((i) => island.stateOf(i) === 'reperee')).toBe(true);
    // Les autres régions restent sous le brouillard.
    layout.parcels.forEach((p, i) => p.ferme && expect(island.stateOf(i)).toBe('cachee'));
  });
});
