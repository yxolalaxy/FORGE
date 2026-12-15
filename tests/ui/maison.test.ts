/** La maison (ile.md, étape 12). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_GAME_GRID_SIZE, reachedEra } from '../../src/core/types';
import { buildGameData, createIslandQuery, createWorld, grantTrouvaille } from '../../src/sim/index';
import { initMaison, showcases } from '../../src/ui/maison';
import { realFiles } from '../fixtures/realData';
import { FakeElement, fakeDocument } from './fakeDom';

const REAL = buildGameData(realFiles(true));
const fresh = () => createWorld(REAL, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true, gold: 0 });

beforeEach(() => vi.stubGlobal('document', fakeDocument));
afterEach(() => vi.unstubAllGlobals());

describe('la maison', () => {
  it('pose la cabane sur la parcelle de départ, dès le début', () => {
    const island = createIslandQuery(fresh(), REAL)!;
    const start = island.layout.parcels[island.layout.depart]!;
    expect(start.repere?.id).toBe('cabane-naufrage');
  });

  it('montre des silhouettes, puis les icônes, le compteur et le journal', () => {
    const world = fresh();
    const host = new FakeElement('div');
    const house = initMaison(host as unknown as HTMLElement, world, REAL);
    const era = REAL.eras[0]!.id;
    const first = showcases(REAL, era)[0]!;
    const cell = () => host.all().find((e) => e.dataset.forgeShowcase === first.id)!;
    const texts = () => host.all().map((e) => e.textContent);

    house.open();
    expect(texts()).toContain('0 / 17 trouvailles');
    expect(cell().children[0]!.style.filter).toBe('brightness(0)');

    grantTrouvaille(world, first.id, 0);
    grantTrouvaille(world, first.id, 0);
    house.update();
    expect(texts()).toContain('1 / 17 trouvailles');
    expect(cell().children[0]!.style.filter).toBeUndefined();
    expect(texts()).not.toContain('×2');
    cell().click();
    expect(texts()).toContain(first.anecdote);

    host.all().find((e) => e.dataset.forgeHouseTab === 'journal')!.click();
    const page = (id: string) => host.all().find((e) => e.dataset.forgePage === id)!.textContent;
    expect(page('page-1')).toBe('…');
    grantTrouvaille(world, 'page-1', 0);
    house.update();
    expect(page('page-1')).toBe(REAL.trouvailles!.find((t) => t.id === 'page-1')!.anecdote);
    expect(page('page-2')).toBe('…');
  });

  it('change d’aspect avec l’ère atteinte', () => {
    const world = fresh();
    expect(reachedEra(world, REAL)).toBe(0);
    // Maisons visitées : l'ère de leurs machines (fer : la forge du forgeron).
    world.reperes = { 'forge-forgeron': 1 };
    expect(reachedEra(world, REAL)).toBe(1);
    world.reperes = { 'cabane-ermite': 1 };
    expect(reachedEra(world, REAL)).toBe(2);
  });
});
