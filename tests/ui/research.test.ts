/**
 * F1.4 — bandeau de recherche et boutons verrouillés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildTool, GameData } from '../../src/core/types';
import { initResearchPanel, lockedMachines, researchText } from '../../src/ui/research';
import { initToolbar } from '../../src/ui/toolbar';
import { fixtureData, handWorld, MACHINE } from '../fixtures/gameData';
import { FakeElement, fakeDocument } from './fakeDom';

function data(): GameData {
  const d = fixtureData();
  d.research = [{ id: 'r1', name: 'Forage', unlocks: [MACHINE], branch: 'production', symbol: 'F', requires: [] }];
  d.balance.research = { r1: [{ item: 'fer', count: 2 }] };
  return d;
}

describe('ui/research (F1.4)', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('affiche la progression et signale chaque recherche terminée une seule fois', () => {
    const d = data();
    const w = handWorld();
    const seen: number[] = [];
    const host = new FakeElement('div') as unknown as HTMLElement;
    const panel = initResearchPanel(host, w, d, (done) => seen.push(done.length), () => {});
    expect(researchText(w, d)).toContain('choisir');
    w.research.active = 'r1';
    expect(researchText(w, d)).toContain('Fer 0/2');
    w.research.progress = { r1: [{ item: 'fer', count: 1 }] };
    panel.update();
    expect(researchText(w, d)).toContain('Fer 1/2');
    w.research = { done: ['r1'], active: null, progress: {} };
    panel.update();
    panel.update();
    expect(researchText(w, d)).toBe('🌳 Compétences 1/1');
    expect(seen).toEqual([0, 1]);
    expect(lockedMachines(d, [])).toEqual([MACHINE]);
    expect(lockedMachines(d, ['r1'])).toEqual([]);
  });

  it('un bouton verrouillé ne choisit pas l’outil ; il le choisit une fois débloqué', () => {
    const host = new FakeElement('div');
    const emitted: BuildTool[] = [];
    let refused = 0;
    const bar = initToolbar(host as unknown as HTMLElement, data(), (t) => emitted.push(t), () => (refused += 1));
    const button = host.all().find((e) => /^Foreuse/.test(e.textContent))!;
    bar.setLocked([MACHINE]);
    button.click();
    expect([emitted.length, refused]).toEqual([0, 1]);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    bar.setLocked([]);
    button.click();
    expect(emitted.at(-1)).toMatchObject({ kind: 'machine', machine: MACHINE });
  });
});

describe('ui/research — partie chargée (F1.5)', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('ne réaffiche pas l’écran de fin d’une partie déjà terminée', () => {
    const w = handWorld();
    w.research = { done: ['r1'], active: null, progress: {} };
    const host = new FakeElement('div');
    initResearchPanel(host as unknown as HTMLElement, w, data(), () => {}, () => {});
    const end = host.all().find((e) => e.getAttribute('aria-label') === 'Prototype terminé')!;
    expect(end.style.display).toBe('none');
  });
});
