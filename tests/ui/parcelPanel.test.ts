/** Fiche de parcelle (ile.md, étape 5). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_GAME_GRID_SIZE } from '../../src/core/types';
import { buildGameData, createIslandQuery, createWorld } from '../../src/sim/index';
import { initParcelPanel, parcelSheet } from '../../src/ui/parcelPanel';
import { realFiles } from '../fixtures/realData';
import { FakeElement, fakeDocument } from './fakeDom';

const data = buildGameData(realFiles(true));

function game() {
  const world = createWorld(data, { seed: 7, size: NEW_GAME_GRID_SIZE, natural: true, island: true });
  const island = createIslandQuery(world, data)!;
  const tileOf = (i: number) => {
    const p = island.layout.parcels[i]!;
    return { x: island.originX + p.centre!.x, y: island.originY + p.centre!.y };
  };
  const find = (state: string) => island.layout.parcels.findIndex((p, i) => !p.mer && island.stateOf(i) === state);
  return { world, island, tileOf, find };
}

describe('fiche de parcelle', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('affiche coût, outil et ce qui manque ; l’outil absent bloque', () => {
    const { world, island, find } = game();
    const index = island.layout.parcels.findIndex((p, i) => p.ile === '1' && island.stateOf(i) === 'reperee');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(find('reperee')).toBeGreaterThanOrEqual(0);
    world.pieces = { rivet: 7 };
    const sheet = parcelSheet(world, data, island, index);
    expect(sheet.text).toContain('Contenu probable');
    expect(sheet.text).toContain('Outil requis : Hache');
    expect(sheet.clear).toContain('3 🔩');
    expect(sheet.clear).toContain('Hache');
    expect(sheet.ready).toBe(false);
  });

  it('ne s’ouvre que sur une parcelle repérée', () => {
    const { world, island, tileOf, find } = game();
    const host = new FakeElement('div');
    const handle = initParcelPanel(host as unknown as HTMLElement, world, data, island);
    const panel = host.children[0]!;
    const open = (i: number) => {
      const c = tileOf(i);
      handle.open(c.x, c.y);
    };
    open(find('reperee'));
    expect(panel.style.display).toBe('block');
    open(find('defrichee'));
    expect(panel.style.display).toBe('none');
    open(island.layout.parcels.findIndex((p, i) => !p.reservee && island.stateOf(i) === 'cachee'));
    expect(panel.style.display).toBe('none');
  });

  it('un emplacement réservé affiche « Terre inconnue », sans bouton de défrichage', () => {
    const { world, island, tileOf } = game();
    const host = new FakeElement('div');
    const handle = initParcelPanel(host as unknown as HTMLElement, world, data, island);
    const panel = host.children[0]!;
    const c = tileOf(island.layout.parcels.findIndex((p) => p.reservee));
    handle.open(c.x, c.y);
    expect(panel.style.display).toBe('block');
    expect(panel.children[0]!.textContent).toBe('Terre inconnue');
    expect(panel.children[1]!.style.display).toBe('none');
    handle.close();
    expect(panel.children[1]!.style.display).toBe('');
  });
});
