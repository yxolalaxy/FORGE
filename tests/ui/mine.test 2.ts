/** Écran de la mine : textes, et commandes visibles seulement dans la grotte. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command, MineView } from '../../src/core/types';
import { applyCommand, buildGameData, createWorld, mineView } from '../../src/sim';
import { initAdminPanel } from '../../src/ui/admin';
import { durationText, harvestLines, initMineScreen, mineControlsShown } from '../../src/ui/mine';
import { realFiles } from '../fixtures/realData';
import { FakeElement, fakeDocument } from './fakeDom';

const REAL = buildGameData(realFiles());
const T0 = Date.UTC(2026, 0, 10, 12, 0);

const views = (visited: boolean): MineView => {
  const w = createWorld(REAL, { natural: true, island: true, gold: 1_000_000 });
  if (visited) w.reperes = { ...(w.reperes ?? {}), [REAL.gemmes!.balance.repere]: 1 };
  applyCommand(w, { type: 'gemClock', now: T0 }, REAL);
  return mineView(w, REAL, T0, 0);
};

describe('textes de la mine', () => {
  it('durées lisibles', () => {
    expect(durationText(40_000)).toBe('40 s');
    expect(durationText(12 * 60_000)).toBe('12 min');
    expect(durationText(125 * 60_000)).toBe('2 h 05');
  });
  it('fenêtre fermée : heure et attente ; prime seulement dans la fenêtre', () => {
    const lines = harvestLines(views(true));
    expect(lines[0]).toContain('18:00');
    expect(lines[0]).toContain('6 h 00');
    expect(lines[1]).toContain('seulement dans la fenêtre');
  });
});

describe('visibilité réservée à la grotte', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('mineControlsShown : dans la grotte et mine accessible', () => {
    expect(mineControlsShown(false, views(true))).toBe(false);
    expect(mineControlsShown(true, views(false))).toBe(false);
    expect(mineControlsShown(true, views(true))).toBe(true);
  });

  it('l’écran ne s’ouvre pas avant la visite ; ouvert, il émet les commandes de la mine', () => {
    const host = new FakeElement('div');
    const sent: Command[] = [];
    let view = views(false);
    const toggles: boolean[] = [];
    const screen = initMineScreen(host as unknown as HTMLElement, () => view, (c) => sent.push(c), (b) => toggles.push(b));
    const root = host.children.find((c) => c.dataset.forgeMine !== undefined)!;
    expect(root.style.display).toBe('none');
    screen.open();
    expect(screen.isOpen()).toBe(false);
    view = views(true);
    screen.open();
    expect(screen.isOpen()).toBe(true);
    expect(root.style.display).toBe('flex');
    expect(toggles).toEqual([true]);
    const buy = root.all().find((e) => e.tagName === 'BUTTON' && e.textContent.startsWith('Acheter'))!;
    buy.click();
    expect(sent[0]).toMatchObject({ type: 'buyDrill', slot: 0 });
    screen.close();
    expect(root.style.display).toBe('none');
    expect(toggles).toEqual([true, false]);
  });

  it('les outils admin de la mine sont cachés hors de la grotte', () => {
    const host = new FakeElement('div');
    const w = createWorld(REAL, { natural: true, island: true, admin: true });
    const sent: Command[] = [];
    const admin = initAdminPanel(host as unknown as HTMLElement, w, (c) => sent.push(c), () => {}, REAL);
    const tools = host.all().find((e) => e.dataset.forgeAdminMine !== undefined)!;
    expect(tools.style.display).toBe('none');
    admin.setMine(true);
    expect(tools.style.display).toBe('flex');
    tools.all().find((e) => e.textContent === 'Remplir (foreuses)')!.click();
    expect(sent[0]).toMatchObject({ type: 'adminGems', action: { kind: 'remplir' } });
    admin.setMine(false);
    expect(tools.style.display).toBe('none');
  });
});
