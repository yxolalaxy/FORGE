/** E10 : ère 3 (Marais) — épreuve de Bran avant la galerie, chaîne vapeur. */
import { describe, expect, it } from 'vitest';
import tmjText from '../../public/maps/ile.tmj?raw';
import regions from '../../regions.json';
import carte from '../../data/carte.json';
import type { GameData, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld } from '../../src/sim';
import { realFiles } from '../fixtures/realData';

const files = { tmj: JSON.parse(tmjText) as unknown, def: carte, silhouettes: regions.carte.silhouettes_hors_brouillard };
const data: GameData = buildGameData({ ...realFiles(true), map: files });
const newGame = (): WorldState => createWorld(data, { natural: true, island: true, gold: 1_000_000 });

describe('épreuve de Bran', () => {
  it('la galerie refuse la livraison tant que la quête n’a pas atteint le chantier', () => {
    const quest = data.quetes!.quetes.find((q) => q.id === 'q_collines')!;
    const gate = data.projets!.find((p) => p.id === 'galerie')!.quete!;
    expect(gate.id).toBe('q_collines');
    expect(quest.etapes[gate.etape]).toMatchObject({ type: 'resoudre', projet: 'galerie' });

    const w = newGame();
    const give = (): void => {
      w.projets = { galerie: { livre: { planche: 59, clou: 100, 'tige-fer': 20 } } };
    };
    give();
    w.quetes = { etape: { q_collines: gate.etape - 1 }, file: [], plans: [] };
    expect(applyCommand(w, { type: 'deliverProject', projet: 'galerie' }, data)).toEqual({ ok: false, reason: 'locked' });
    w.quetes.etape.q_collines = gate.etape;
    expect(applyCommand(w, { type: 'deliverProject', projet: 'galerie' }, data)).toEqual({ ok: false, reason: 'notEnoughItems' });
  });
});

describe('Marais : chaîne de la vapeur', () => {
  it('la machine à vapeur se fabrique à partir de houille : coke chez l’ermite, le reste par des recherches', () => {
    const made = new Map(data.recipes.flatMap((r) => r.outputs.map((o) => [o.item, r] as const)));
    expect(data.reperes!.find((h) => h.id === 'cabane-ermite')!.debloque!.recettes).toContain(made.get('coke')!.id);
    for (const item of ['tuyau', 'piston', 'chaudiere', 'moteur-vapeur']) {
      const r = made.get(item)!;
      expect(r.research, item).toBeDefined();
    }
    expect(made.get('coke')!.inputs).toEqual([{ item: 'houille', count: 2 }]);
    const project = data.projets!.find((p) => p.id === 'mine-noyee')!;
    expect(project.lots.map((l) => l.objet)).toEqual(['moteur-vapeur', 'tuyau', 'plaque-fer']);
  });

  it('la quête du Marais suit celle des Collines et finit par la mine noyée', () => {
    const q = data.quetes!.quetes.find((k) => k.id === 'q_marais')!;
    expect(q.apres).toBe('q_collines');
    expect(q.etapes.at(-1)).toMatchObject({ type: 'resoudre', projet: 'mine-noyee' });
  });
});
