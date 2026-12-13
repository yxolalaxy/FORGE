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

  it('boutons : Bloc, Tapis, une machine par MachineDef (libellé = name), Tourner, Démolir ; ≥ 44 px', () => {
    const two = fixtureData();
    two.machines.push({ id: 'pompe', name: 'Pompe', era: 'test', kind: 'extractor', extracts: ['sable'] });
    const { buttons, find } = start(two);
    expect(buttons).toHaveLength(6);
    find(/^Bloc/);
    find(/^Tapis/);
    find(/^Foreuse/);
    find(/^Pompe/);
    find(/^Tourner/);
    find(/^Démolir/);
    for (const b of buttons) {
      expect(parseFloat(b.style.minWidth ?? '0')).toBeGreaterThanOrEqual(44);
      expect(parseFloat(b.style.minHeight ?? '0')).toBeGreaterThanOrEqual(44);
    }
  });

  it('outil initial = bloc, Bloc pressé ; aucune émission à l’init', () => {
    const { h, find } = start();
    expect(h.getTool()).toEqual({ kind: 'block' });
    expect(find(/^Bloc/).getAttribute('aria-pressed')).toBe('true');
    expect(emitted).toEqual([]);
  });

  it('émet les bons BuildTool, y compris la rotation', () => {
    const { h, find } = start();
    find(/^Foreuse/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'machine', machine: MACHINE, dir: 1 });
    expect(find(/^Foreuse/).getAttribute('aria-pressed')).toBe('true');
    expect(find(/^Bloc/).getAttribute('aria-pressed')).toBe('false');
    find(/^Tourner/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'machine', machine: MACHINE, dir: 2 });
    find(/^Tourner/).click();
    find(/^Tourner/).click();
    find(/^Tourner/).click();
    expect(emitted.map((t) => (t.kind === 'machine' ? t.dir : -1))).toEqual([1, 2, 3, 0, 1]);
    expect(h.getTool()).toEqual({ kind: 'machine', machine: MACHINE, dir: 1 });
    find(/^Démolir/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'demolish' });
    find(/^Bloc/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'block' });
  });

  it('Tourner hors outil machine : n’émet rien, mais l’orientation est mémorisée', () => {
    const { find } = start();
    find(/^Tourner/).click();
    expect(emitted).toEqual([]);
    find(/^Foreuse/).click();
    expect(emitted).toEqual([{ kind: 'machine', machine: MACHINE, dir: 2 }]);
  });

  it('re-sélectionner l’outil courant n’émet pas', () => {
    const { find } = start();
    find(/^Bloc/).click();
    expect(emitted).toEqual([]);
    find(/^Démolir/).click();
    find(/^Démolir/).click();
    expect(emitted).toHaveLength(1);
  });

  it('l’outil émis est une copie : le muter ne change pas la barre', () => {
    const { h, find } = start();
    find(/^Foreuse/).click();
    const t = emitted[0] as { dir: number };
    t.dir = 3;
    expect(h.getTool()).toEqual({ kind: 'machine', machine: MACHINE, dir: 1 });
  });

  it('Tapis émet { kind: belt, dir } avec l’orientation courante, aria-pressed, flèche', () => {
    const { h, find } = start();
    find(/^Tapis/).click();
    expect(emitted).toEqual([{ kind: 'belt', dir: 1 }]);
    expect(h.getTool()).toEqual({ kind: 'belt', dir: 1 });
    expect(find(/^Tapis/).getAttribute('aria-pressed')).toBe('true');
    expect(find(/^Bloc/).getAttribute('aria-pressed')).toBe('false');
    expect(find(/^Tapis/).textContent).toContain('→');
    find(/^Tapis/).click(); // re-sélection : rien
    expect(emitted).toHaveLength(1);
  });

  it('Tourner agit sur l’outil Tapis (cycle horaire) et l’orientation passe à la machine', () => {
    const { h, find } = start();
    find(/^Tapis/).click();
    find(/^Tourner/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'belt', dir: 2 });
    expect(find(/^Tapis/).textContent).toContain('↓');
    find(/^Tourner/).click();
    find(/^Tourner/).click();
    find(/^Tourner/).click();
    expect(emitted.map((t) => (t.kind === 'belt' ? t.dir : -1))).toEqual([1, 2, 3, 0, 1]);
    find(/^Tourner/).click();
    find(/^Foreuse/).click();
    expect(emitted.at(-1)).toEqual({ kind: 'machine', machine: MACHINE, dir: 2 });
    expect(find(/^Tapis/).getAttribute('aria-pressed')).toBe('false');
    expect(find(/^Tapis/).textContent).toBe('Tapis');
    find(/^Tapis/).click();
    expect(h.getTool()).toEqual({ kind: 'belt', dir: 2 });
  });

  it('destroy retire la barre et les écouteurs', () => {
    const { h, buttons } = start();
    expect(host.children).toHaveLength(1);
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
    expect(button.textContent).toBe('Foreuse\n' + formatGold(1500));
    const color = button.style.color;
    bar.setPrices({ [MACHINE]: 1500 }, 10);
    expect(button.style.color).not.toBe(color);
    bar.setPrices({ [MACHINE]: 0 }, 0);
    expect(button.textContent).toBe('Foreuse\ngratuit');
  });
});
