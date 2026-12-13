import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildTool, Direction, GameData } from '../../src/core/types';
import { TOUCH_TARGET_PX } from '../../src/ui/layout';
import { formatGold } from '../../src/ui/market';
import { DEFAULT_TOOL_DIRECTION, initToolbar, rotateDirection } from '../../src/ui/toolbar';
import { DATA, fixtureData, MACHINE } from '../fixtures/gameData';
import { FakeElement, fakeDocument } from './fakeDom';

describe('ui/toolbar — rotateDirection', () => {
  it('cycle horaire 0 → 1 → 2 → 3 → 0', () => {
    expect([0, 1, 2, 3].map((d) => rotateDirection(d as Direction))).toEqual([1, 2, 3, 0]);
  });

  it('4 rotations = identité', () => {
    for (const d of [0, 1, 2, 3] as Direction[]) {
      let r = d;
      for (let i = 0; i < 4; i++) r = rotateDirection(r);
      expect(r).toBe(d);
    }
  });

  it('orientation par défaut = est (1)', () => {
    expect(DEFAULT_TOOL_DIRECTION).toBe(1);
  });

  it('TOUCH_TARGET_PX ≥ 44', () => {
    expect(TOUCH_TARGET_PX).toBeGreaterThanOrEqual(44);
  });
});

describe('ui/toolbar — initToolbar (doublure DOM)', () => {
  let host: FakeElement;
  let emitted: BuildTool[];

  beforeEach(() => {
    vi.stubGlobal('document', fakeDocument);
    host = new FakeElement('div');
    emitted = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function start(data: GameData = DATA) {
    const h = initToolbar(host as unknown as HTMLElement, data, (t) => emitted.push(t));
    const buttons = host.all().filter((e) => e.tagName === 'BUTTON');
    const find = (re: RegExp): FakeElement => {
      const b = buttons.find((x) => re.test(x.textContent));
      if (!b) throw new Error(`bouton ${re} introuvable`);
      return b;
    };
    return { h, buttons, find };
  }

  const bar = () => host.all().find((e) => e.dataset.forgeToolbar !== undefined)!;
  const menu = () => host.all().find((e) => e.dataset.forgeBuildMenu !== undefined)!;
  const inBar = (re: RegExp) => bar().children.find((b) => re.test(b.textContent) && b.style.display !== 'none');
  const inMenu = (re: RegExp) => menu().all().find((e) => e.tagName === 'BUTTON' && re.test(e.textContent))!;

  it('menu : toutes les constructions, rangées par catégorie ; cibles ≥ 44 px', () => {
    const two = fixtureData();
    two.machines.push({ id: 'pompe', name: 'Pompe', era: 'test', kind: 'extractor', extracts: ['sable'] });
    const { buttons } = start(two);
    for (const re of [/^Tapis/, /^Bloc/, /^Foreuse/, /^Pompe/]) expect(inMenu(re)).toBeDefined();
    expect(menu().all().map((e) => e.textContent)).toEqual(expect.arrayContaining(['Transport', 'Extraction']));
    for (const b of buttons) {
      expect(parseFloat(b.style.minWidth ?? '0')).toBeGreaterThanOrEqual(44);
      expect(parseFloat(b.style.minHeight ?? '0')).toBeGreaterThanOrEqual(44);
    }
  });

  it('départ hors mode construction, menu fermé, ni émission ni « Terminer »', () => {
    const { h } = start();
    expect(h.getTool()).toEqual({ kind: 'none' });
    expect(menu().style.display).toBe('none');
    expect(inBar(/Terminer/)).toBeUndefined();
    expect(emitted).toEqual([]);
  });

  it('choisir dans le menu : un appui, le menu se ferme, raccourci ajouté, mode construction', () => {
    const { h } = start();
    inBar(/Construire/)!.click();
    expect(menu().style.display).toBe('block');
    inMenu(/^Foreuse/).click();
    expect(menu().style.display).toBe('none');
    expect(h.getTool()).toEqual({ kind: 'machine', machine: MACHINE, dir: 1 });
    expect(inBar(/^Foreuse/)!.getAttribute('aria-pressed')).toBe('true');
    expect(inBar(/Terminer/)).toBeDefined();
    inBar(/Terminer/)!.click();
    expect(h.getTool()).toEqual({ kind: 'none' });
    inBar(/^Foreuse/)!.click();
    expect(h.getTool().kind).toBe('machine');
  });

  it('rappuyer sur le raccourci ou Démolir actif sort du mode', () => {
    const { h } = start();
    inBar(/^Tapis/)!.click();
    expect(h.getTool()).toEqual({ kind: 'belt', dir: 1 });
    inBar(/^Tapis/)!.click();
    expect(h.getTool()).toEqual({ kind: 'none' });
    inBar(/^Démolir/)!.click();
    expect(h.getTool()).toEqual({ kind: 'demolish' });
    inBar(/^Démolir/)!.click();
    expect(h.getTool()).toEqual({ kind: 'none' });
  });

  it('au-delà de 3 raccourcis, le moins récemment utilisé est remplacé', () => {
    const many = fixtureData();
    for (const id of ['a', 'b', 'c']) many.machines.push({ id, name: `M-${id}`, era: 'test', kind: 'lab' });
    start(many);
    inMenu(/^M-a/).click();
    inMenu(/^M-b/).click();
    inBar(/^Tapis/)!.click();
    inMenu(/^M-c/).click();
    expect(inBar(/^M-a/)).toBeUndefined();
    for (const re of [/^Tapis/, /^M-b/, /^M-c/]) expect(inBar(re)).toBeDefined();
  });

  it('variantes du tapis : à un appui, sans prendre la place des raccourcis', () => {
    const { h } = start();
    const strip = host.all().find((e) => e.dataset.forgeBeltVariants !== undefined)!;
    expect(strip.style.display).toBe('none');
    inBar(/^Tapis/)!.click();
    expect(strip.style.display).toBe('flex');
    strip.children.find((b) => /^Splitter/.test(b.textContent))!.click();
    expect(h.getTool()).toEqual({ kind: 'splitter', dir: 1 });
    expect(inBar(/^Tapis/)).toBeDefined();
    expect(inBar(/^Splitter/)).toBeUndefined();
    inBar(/Terminer/)!.click();
    expect(strip.style.display).toBe('none');
  });

  it('setDirection garde l’outil au sens de la dernière rotation', () => {
    const { h } = start();
    inBar(/^Tapis/)!.click();
    h.setDirection(2);
    expect(emitted.at(-1)).toEqual({ kind: 'belt', dir: 2 });
    expect(inBar(/^Tapis/)!.textContent).toContain('↓');
    inMenu(/^Foreuse/).click();
    expect(h.getTool()).toEqual({ kind: 'machine', machine: MACHINE, dir: 2 });
  });

  it('une machine verrouillée ne se choisit pas', () => {
    const { h } = start();
    h.setLocked([MACHINE]);
    inMenu(/^Foreuse/).click();
    expect(h.getTool()).toEqual({ kind: 'none' });
  });

  it('l’outil émis est une copie : le muter ne change pas la barre', () => {
    const { h } = start();
    inMenu(/^Foreuse/).click();
    (emitted[0] as { dir: number }).dir = 3;
    expect(h.getTool()).toEqual({ kind: 'machine', machine: MACHINE, dir: 1 });
  });

  it('destroy retire barre, menu et écouteurs', () => {
    const { h, buttons } = start();
    h.destroy();
    expect(host.children).toHaveLength(0);
    for (const b of buttons) expect(b.listenerCount()).toBe(0);
  });
});

describe('ui/toolbar — prix', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('affiche le prix, « gratuit » à 0, et le signale quand le solde ne suffit pas', () => {
    const host = new FakeElement('div');
    const bar = initToolbar(host as unknown as HTMLElement, DATA, () => {});
    const button = host.all().find((e) => /^Foreuse/.test(e.textContent))!;
    bar.setPrices({ [MACHINE]: 1500 }, 2000);
    expect(button.textContent).toBe('Foreuse');
    button.dispatch('pointerenter');
    expect(button.textContent).toBe('Foreuse\n' + formatGold(1500));
    const color = button.style.color;
    bar.setPrices({ [MACHINE]: 1500 }, 10);
    expect(button.style.color).not.toBe(color);
    bar.setPrices({ [MACHINE]: 0 }, 0);
    expect(button.textContent).toBe('Foreuse\ngratuit');
    button.dispatch('pointerleave');
    expect(button.textContent).toBe('Foreuse');
  });
});
