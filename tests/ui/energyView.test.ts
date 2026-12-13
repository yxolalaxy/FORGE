/** Vue énergie : bascule, modes et fiche du réseau touché. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldState } from '../../src/core/types';
import { applyCommand, buildGameData, createPowerQuery, step } from '../../src/sim/index';
import { initEnergyView, networkText } from '../../src/ui/energyView';
import { handWorld } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';
import { FakeElement, fakeDocument } from './fakeDom';

const data = buildGameData(realFiles());

function world(): WorldState {
  const w: WorldState = handWorld({ width: 8, height: 8 }, [{ x: 1, y: 1, k: 1 }]);
  w.depositResources = ['foret'];
  w.gold = 1_000_000;
  w.research.done = data.research.map((r) => r.id);
  for (const [machine, x, y] of [['extracteur-electrique', 1, 1], ['eolienne', 1, 3]] as const) {
    applyCommand(w, { type: 'placeMachine', machine, x, y, dir: 2 }, data);
  }
  return w;
}

describe('ui/energyView', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('fiche : non reliée, puis offre et demande du réseau touché', () => {
    const w = world();
    const power = createPowerQuery(w, data);
    expect(networkText(w, data, power, { x: 1, y: 1 })).toContain('Non reliée');
    expect(networkText(w, data, power, { x: 5, y: 5 })).toBe('Aucun câble ici');
    applyCommand(w, { type: 'placeCables', cells: [{ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 1, y: 3 }] }, data);
    step(w, data);
    expect(networkText(w, data, power, { x: 1, y: 2 })).toBe('Réseau : Éolienne\nDemande 15 kW · offre 45 kW');
  });

  it('bascule et modes', () => {
    const w = world();
    const host = new FakeElement('div');
    const hud = new FakeElement('div');
    const modes: Array<string | null> = [];
    const view = initEnergyView(
      host as unknown as HTMLElement,
      hud as unknown as HTMLElement,
      w,
      data,
      createPowerQuery(w, data),
      (m) => modes.push(m),
    );
    expect(view.isOpen()).toBe(false);
    hud.children[0]!.click();
    const bar = host.all().find((e) => e.dataset.forgeEnergyBar === '')!;
    bar.children[1]!.click();
    bar.children[2]!.click();
    bar.children[3]!.click();
    expect(modes).toEqual(['inspect', 'cable', 'cableErase', null]);
    expect(view.isOpen()).toBe(false);
    view.destroy();
    expect([host.children.length, hud.children.length]).toEqual([0, 0]);
  });
});
