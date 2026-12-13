/**
 * F2.1 — solde et panneau Marché (lecture seule du monde).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOUCH_TARGET_PX } from '../../src/ui/layout';
import { formatGold, initMarket, marketRows, sparkline } from '../../src/ui/market';
import { clone, fixtureData, handWorld } from '../fixtures/gameData';
import { FakeElement, fakeDocument } from './fakeDom';

describe('ui/market (F2.1)', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('formate l’or et dessine une courbe', () => {
    expect(formatGold(0)).toBe('0 or');
    expect(formatGold(1234567)).toBe('1 234 567 or');
    expect(sparkline([1, 2, 3])).toBe('▁▅█');
    expect(sparkline([5, 5])).toBe('▄▄');
    expect(sparkline([])).toBe('');
  });

  it('liste les objets découverts avec prix et tendance', () => {
    const d = fixtureData();
    const w = handWorld();
    expect(marketRows(w, d)).toEqual([]);
    w.market.quotes.verre = { trend: 1000, saturation: 0, price: 40, history: [50, 40] };
    w.market.quotes.fer = { trend: 1000, saturation: 0, price: 110, history: [100, 110] };
    const rows = marketRows(w, d);
    expect(rows.map((r) => r.item)).toEqual(['fer', 'verre']); // ordre des données
    expect(rows[0]).toMatchObject({ name: 'Fer', price: 110, arrow: '▲', pct: 10 });
    expect(rows[1]).toMatchObject({ price: 40, arrow: '▼', pct: -20 });
  });

  it('solde toujours visible, panneau ouvert au doigt, sans écrire le monde', () => {
    const d = fixtureData();
    const w = handWorld();
    const host = new FakeElement('div');
    const ui = initMarket(host as unknown as HTMLElement, w, d);
    const gold = host.all().find((e) => 'forgeGold' in e.dataset)!;
    expect(gold.textContent).toBe('0 or');
    w.gold = 1500;
    ui.update();
    expect(gold.textContent).toBe('1 500 or');

    const buttons = host.all().filter((e) => e.tagName === 'BUTTON');
    for (const b of buttons) expect(b.style.minHeight).toBe(`${TOUCH_TARGET_PX}px`);
    const panel = host.all().find((e) => 'forgeMarket' in e.dataset)!;
    expect(panel.style.display).toBe('none');
    w.market.quotes.fer = { trend: 1000, saturation: 0, price: 100, history: [100] };
    const before = clone(w);
    buttons.find((b) => b.textContent === 'Marché')!.click();
    expect(panel.style.display).toBe('block');
    expect(host.all().filter((e) => e.dataset.forgeMarketRow === 'fer')).toHaveLength(1);
    expect(w).toEqual(before);
    ui.destroy();
    expect(host.children).toHaveLength(0);
  });
});
