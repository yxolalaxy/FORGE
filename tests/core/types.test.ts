import { describe, expect, it } from 'vitest';
import { TICK_MS, TICK_RATE } from '../../src/core/types';

describe('core/types — constantes de temps', () => {
  it('la simulation tourne à 20 ticks par seconde', () => {
    expect(TICK_RATE).toBe(20);
  });

  it('un tick dure 50 ms', () => {
    expect(TICK_MS).toBe(50);
  });

  it('TICK_MS et TICK_RATE sont cohérents (1 s = TICK_RATE ticks)', () => {
    expect(TICK_MS * TICK_RATE).toBe(1000);
  });
});
