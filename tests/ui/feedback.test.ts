import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandRejectReason } from '../../src/core/types';
import { FEEDBACK_DURATION_MS, initFeedback, refusalMessage } from '../../src/ui/feedback';
import { FakeElement, fakeDocument } from './fakeDom';

/**
 * Liste exhaustive vérifiée par le compilateur : ajouter une raison à
 * CommandRejectReason sans l'ajouter ici casse le typecheck.
 */
const ALL: Record<CommandRejectReason, true> = {
  invalidCoord: true,
  unknownItem: true,
  invalidSlot: true,
  outOfBounds: true,
  occupied: true,
  empty: true,
  unknownMachine: true,
  invalidDirection: true,
  emptyPath: true,
  duplicateCell: true,
  locked: true,
  unknownResearch: true,
  researchDone: true,
  researchLocked: true,
  noUpgrade: true,
  notEnoughGold: true,
  notEnoughPieces: true,
  alreadyGranted: true,
  water: true,
  noWater: true,
  mixedSources: true,
  adminDisabled: true,
  invalidAmount: true, noRotation: true, tunnelShape: true, tunnelTooLong: true, nothingToUndo: true, noOrder: true,
  sea: true, notCleared: true,
      notSpotted: true,
      noClearing: true,
      missingTool: true,
      notEnoughItems: true,
      noDuplicate: true,
      notAvailable: true, fixed: true, noGeyser: true, noMerchant: true, noRoom: true,
};
const REASONS = Object.keys(ALL) as CommandRejectReason[];

describe('ui/feedback — refusalMessage', () => {
  it.each(REASONS)('%s → texte français non vide et bref', (reason) => {
    const msg = refusalMessage(reason);
    expect(msg.trim().length).toBeGreaterThan(0);
    expect(msg.length).toBeLessThanOrEqual(60);
    expect(msg).not.toBe(reason);
  });

  it('textes distincts pour chaque raison', () => {
    const msgs = REASONS.map((r) => refusalMessage(r));
    expect(new Set(msgs).size).toBe(msgs.length);
  });

  it('occupied parle de case occupée', () => {
    expect(refusalMessage('occupied')).toMatch(/occup/i);
  });

  it('F1.2 : emptyPath → « Tracé vide », duplicateCell → repasse sur une case', () => {
    expect(refusalMessage('emptyPath')).toBe('Tracé vide');
    expect(refusalMessage('duplicateCell')).toMatch(/repasse/i);
  });
});

describe('ui/feedback — initFeedback (doublure DOM)', () => {
  let host: FakeElement;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', fakeDocument);
    host = new FakeElement('div');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('affiche le message, aria-live polite, pointer-events none, disparaît après ~1,5 s', () => {
    const fb = initFeedback(host as unknown as HTMLElement);
    const el = host.children[0]!;
    expect(el.getAttribute('aria-live')).toBe('polite');
    expect(el.style.pointerEvents).toBe('none');
    fb.showRefusal('noWater');
    expect(el.textContent).toBe(refusalMessage('noWater'));
    expect(el.style.visibility).toBe('visible');
    vi.advanceTimersByTime(FEEDBACK_DURATION_MS + 1);
    expect(el.style.visibility).toBe('hidden');
    fb.destroy();
    expect(host.children).toHaveLength(0);
  });

  it('un nouveau refus remplace le précédent et relance la durée', () => {
    const fb = initFeedback(host as unknown as HTMLElement);
    const el = host.children[0]!;
    fb.showRefusal('occupied');
    vi.advanceTimersByTime(FEEDBACK_DURATION_MS - 100);
    fb.showRefusal('occupied');
    expect(el.textContent).toBe(refusalMessage('occupied'));
    vi.advanceTimersByTime(200);
    expect(el.style.visibility).toBe('visible');
    vi.advanceTimersByTime(FEEDBACK_DURATION_MS);
    expect(el.style.visibility).toBe('hidden');
    fb.destroy();
  });
});
