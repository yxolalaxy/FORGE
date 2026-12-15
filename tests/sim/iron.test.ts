import { describe, expect, it } from 'vitest';
import { offerToCrafter } from '../../src/sim/crafters';
import { addMissingResources, applyCommand, buildGameData, createWorld, depositAt, step } from '../../src/sim/index';
import { flowRows } from '../../src/ui/flow';
import { handWorld } from '../fixtures/gameData';
import { realFiles } from '../fixtures/realData';

const DATA = buildGameData(realFiles());

function furnace() {
  const w = handWorld({ width: 6, height: 6 });
  w.gold = 1_000_000;
  w.research.done = DATA.research.map((r) => r.id);
  applyCommand(w, { type: 'placeMachine', machine: 'haut-fourneau', x: 2, y: 2, dir: 1 }, DATA);
  return w;
}
const feed = (w: ReturnType<typeof furnace>, item: string) =>
  offerToCrafter(w.machines[0]!, item, DATA.balance.machines['haut-fourneau']!, DATA);

describe('sim — âge du fer', () => {
  it('recette cuivre : le charbon peut arriver en premier', () => {
    const w = furnace();
    w.machines[0]!.recetteId = 'cuivre';
    expect([feed(w, 'charbon-de-bois'), feed(w, 'minerai-cuivre'), feed(w, 'minerai-cuivre')]).toEqual([true, true, true]);
    expect(w.machines[0]!.recetteId).toBe('cuivre');
    expect(feed(w, 'minerai-fer')).toBe(false);
    for (let t = 0; t < 100; t += 1) step(w, DATA);
    expect(w.machines[0]!.buffer).toEqual([{ item: 'cuivre', count: 1 }]);
    expect(w.stats).toEqual({ made: { cuivre: 1 }, used: { 'charbon-de-bois': 1, 'minerai-cuivre': 2 } });
  });

  it('le débit se mesure entre deux relevés', () => {
    const rows = flowRows({ tick: 0, made: {}, used: {} }, { tick: 600, made: { fonte: 5 }, used: { 'minerai-fer': 10 } }, DATA);
    expect(rows.map((r) => [r.item, r.made, r.used])).toEqual([['minerai-fer', 0, 20], ['fonte', 10, 0]]);
  });

  it('les minerais apparaissent près du départ sans déplacer les anciens gisements', () => {
    const size = { width: 512, height: 512 };
    const old = buildGameData(realFiles());
    delete old.balance.worldgen.ores;
    // Une partie d'avant les minerais n'avait pas non plus de tourbe.
    old.island!.speciales = old.island!.speciales.filter((s) => s.type !== 'tourbiere');
    // … ni l'archipel et ses gisements.
    delete old.map;
    const before = createWorld(old, { natural: true, size, seed: 7 });
    const after = createWorld(DATA, { natural: true, size, seed: 7 });
    const found = new Set<number>();
    for (let y = 224; y < 288; y += 1) {
      for (let x = 224; x < 288; x += 1) {
        const a = depositAt(before, old, x, y);
        const b = depositAt(after, DATA, x, y);
        if (a !== 0) expect(b).toBe(a);
        else if (b !== 0) found.add(b);
      }
    }
    expect([...found].sort()).toEqual([4, 5]);
    addMissingResources(before, DATA);
    expect(before.depositResources).toEqual(after.depositResources);
  });
});
