/** Passages (lot E5) : obstacles de la carte ouverts par une livraison. */
import { describe, expect, it } from 'vitest';
import tmjText from '../../public/maps/ile.tmj?raw';
import regions from '../../regions.json';
import carte from '../../data/carte.json';
import { NATURE_OBSTACLE } from '../../src/core/types';
import type { GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createIslandQuery, createTerrain, createWorld, islandLayout } from '../../src/sim';
import { completeAllProjects } from '../../src/sim/projects';
import { realFiles } from '../fixtures/realData';

const files = { tmj: JSON.parse(tmjText) as unknown, def: carte, silhouettes: regions.carte.silhouettes_hors_brouillard };
const data: GameData = buildGameData({ ...realFiles(true), map: files });
const map = data.map!;
const layout = islandLayout(data)!;

const objectOf = (id: string) => map.objets.find((o) => o.type === 'passage' && o.props.id === id)!;
const zoneOf = (o: { x: number; y: number }): number => map.zone[o.y * map.largeur + o.x]!;
const regionZones = (region: string): number[] => layout.parcels.flatMap((p, i) => (p.region === region && !p.mer ? [i] : []));
const newGame = (): WorldState => createWorld(data, { natural: true, island: true, gold: 1_000_000 });

describe('passages', () => {
  it('sont chargés depuis data/passages.json : le pont garde son repère, les autres ont un bloc', () => {
    expect(data.passages!.map((p) => p.id)).toEqual(['pont', 'galerie', 'corniche', 'barque', 'champ_de_lave', 'porte', 'recifs']);
    expect(data.passages!.find((p) => p.id === 'pont')!.repere).toBe('pont-effondre');
    for (const id of ['champ_de_lave', 'porte', 'recifs']) {
      const def = data.passages!.find((p) => p.id === id)!;
      expect(def.projet).toBeUndefined();
      expect(def.bulle!.texte.at(-1)).toBe('Bientôt');
      expect(def.bulle!.action).toBeUndefined();
    }
  });

  it('refusent un projet inconnu', () => {
    const raw = realFiles(true);
    (raw.passages as Array<{ projet?: string }>)[1]!.projet = 'inconnu';
    expect(() => buildGameData({ ...raw, map: files })).toThrow(/projet inconnu/);
  });

  for (const [id, region] of [['galerie', 'marais'], ['corniche', 'falaises'], ['barque', 'lagune']] as const) {
    it(`${id} : un obstacle, puis la livraison ouvre ${region}`, () => {
      const w = newGame();
      const o = objectOf(id);
      w.island!.parcels[zoneOf(o)] = 'defrichee';
      const island = createIslandQuery(w, data)!;
      const found = island.repereAt(o.x, o.y);
      expect(found?.def.id).toBe(`passage-${id}`);
      expect(found?.def.action?.projet).toBe(id);
      expect(createTerrain(w, data).natureAt(o.x, o.y)).toBe(NATURE_OBSTACLE);
      expect(applyCommand(w, { type: 'visitRepere', x: o.x, y: o.y }, data).ok).toBe(true);
      expect(regionZones(region).every((z) => island.stateOf(z) === 'cachee')).toBe(true);

      // Livraison complète : ce qu'il faut dans un entrepôt, comme le pont.
      const def = data.projets!.find((p) => p.id === id)!;
      w.projets = { [id]: { livre: Object.fromEntries(def.lots.map((l) => [l.objet, l.qte - 1])) } };
      expect(applyCommand(w, { type: 'deliverProject', projet: id }, data).ok).toBe(false);
      w.projets[id]!.livre = Object.fromEntries(def.lots.map((l) => [l.objet, l.qte]));
      completeAllProjects(w, data);
      expect(w.projets[id]!.termine).toBe(1);
      expect(island.repereAt(o.x, o.y)).toBeNull();
      expect(regionZones(region).some((z) => island.stateOf(z) === 'reperee')).toBe(true);
      // Repérée, donc défrichable.
      const z = regionZones(region).find((k) => island.stateOf(k) === 'reperee')!;
      const c = layout.parcels[z]!.centre!;
      const r = applyCommand(w, { type: 'clearParcel', x: c.x, y: c.y }, data);
      expect(r.ok || r.reason !== 'notSpotted').toBe(true);
    });
  }

  it('les passages verrouillés restent fermés, même tous les projets finis', () => {
    const w = newGame();
    completeAllProjects(w, data);
    const island = createIslandQuery(w, data)!;
    const locked = ['champ_de_lave', 'porte', 'recifs'].map(objectOf);
    for (const o of locked) {
      w.island!.parcels[zoneOf(o)] = 'defrichee';
      expect(island.repereAt(o.x, o.y)?.def.texte.at(-1)).toBe('Bientôt');
    }
    // Hors des zones des obstacles (ouvertes à la main ci-dessus), tout reste caché.
    const own = new Set(locked.map(zoneOf));
    for (const region of ['volcan', 'centre', 'ilot_noir']) {
      expect(regionZones(region).filter((z) => !own.has(z) && island.stateOf(z) !== 'cachee')).toEqual([]);
    }
  });
});
