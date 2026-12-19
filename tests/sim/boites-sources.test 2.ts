/** Sources de boîtes : commandes (tous les N, série), convoi, trouvailles par rareté, marchand. */
import { describe, expect, it } from 'vitest';
import type { GameData, GameDataFiles, WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld } from '../../src/sim/index';
import { grantTrouvaille } from '../../src/sim/trouvailles';
import { realFiles } from '../fixtures/realData';

const data: GameData = buildGameData(realFiles());
const src = data.boitesBalance!.sources!;
const make = (admin = true): WorldState => createWorld(data, { seed: 3, size: { width: 256, height: 256 }, natural: true, island: true, admin });
const owned = (w: WorldState, tier: string): number => w.boites?.inventaire[tier] ?? 0;
const total = (w: WorldState): number => Object.values(w.boites?.inventaire ?? {}).reduce((n, v) => n + v, 0);

describe('boîtes — sources', () => {
  it('commandes : une boîte toutes les N, un bonus aux séries', () => {
    const w = make();
    for (let i = 1; i <= 5; i += 1) {
      applyCommand(w, { type: 'adminOrder', action: 'offer' }, data);
      expect(applyCommand(w, { type: 'adminOrder', action: 'complete' }, data)).toEqual({ ok: true });
      const every = Math.floor(i / src.commandes!.tous);
      expect(owned(w, src.commandes!.palier)).toBe(every);
    }
    expect(owned(w, src.commandes!.serie['3']!)).toBeGreaterThanOrEqual(1);
    expect(owned(w, src.commandes!.serie['5']!)).toBeGreaterThanOrEqual(1);
  });

  it('trouvailles : une boîte à la première obtention seulement, selon la rareté', () => {
    const w = make();
    const item = data.trouvailles!.find((t) => t.type === 'objet' && t.rarete === 'rare')!;
    grantTrouvaille(w, item.id, 0, data);
    expect(owned(w, src.trouvailles!.rare!)).toBe(1);
    grantTrouvaille(w, item.id, 0, data);
    expect(total(w)).toBe(1);
    grantTrouvaille(w, 'page-1', 0, data);
    expect(total(w)).toBe(1);
  });

  it('marchand : l’offre « boîte » se paie en or et donne la boîte', () => {
    const w = make(false);
    w.reperes!['camp-nomade'] = 1;
    applyCommand(w, { type: 'merchantClock', now: 0 }, data);
    const offer = data.marchand!.offres.find((o) => o.type === 'boite')!;
    w.marchand!.offres = [offer.id];
    w.gold = offer.prix;
    expect(applyCommand(w, { type: 'buyOffer', offre: offer.id }, data)).toEqual({ ok: true });
    expect(owned(w, 'palier' in offer ? offer.palier : '')).toBe(1);
    expect(w.gold).toBe(0);
  });

  it('données : un palier de source inconnu est refusé', () => {
    const files = realFiles() as GameDataFiles & { boitesBalance: { sources: { convois: { final: string } } } };
    files.boitesBalance.sources.convois.final = 'inconnu';
    expect(() => buildGameData(files)).toThrow(/sources\.convois\.final : palier inconnu/);
  });
});
