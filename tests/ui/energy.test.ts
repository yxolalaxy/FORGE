/**
 * F2.2 — indicateur d'énergie : visible seulement avec un réseau électrique.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { energyText, hasPowerGrid, initEnergyIndicator } from '../../src/ui/energy';
import { fixtureData, handWorld, MACHINE } from '../fixtures/gameData';
import { FakeElement, fakeDocument } from './fakeDom';

const machine = (id: number, name: string) => ({
  id, machine: name, x: id, y: 0, dir: 1 as const, progress: 0, input: [], buffer: [], recetteId: null,
});

describe('ui/energy (F2.2)', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('texte : demande / production, et taux quand la demande dépasse', () => {
    expect(energyText({ capacityKw: 60, demandKw: 45, suppliedKw: 45 })).toBe('⚡ 45 / 60 kW');
    expect(energyText({ capacityKw: 60, demandKw: 90, suppliedKw: 60 })).toBe('⚡ 90 / 60 kW · 66 %');
  });

  it('caché sans générateur ni machine électrique, affiché sinon', () => {
    const d = fixtureData();
    d.machines.push({ id: 'dynamo', name: 'Dynamo', era: 'test', kind: 'generator' });
    d.balance.machines.dynamo = { bufferCapacity: 0, outputKw: 10, inputCapacity: 2 };
    const w = handWorld();
    w.machines.push(machine(1, MACHINE));
    expect(hasPowerGrid(w, d)).toBe(false);
    const parent = new FakeElement('div');
    const ui = initEnergyIndicator(parent as unknown as HTMLElement, w, d);
    const el = parent.children[0]!;
    expect(el.style.display).toBe('none');
    w.machines.push(machine(2, 'dynamo'));
    w.revision += 1;
    w.power = { capacityKw: 10, demandKw: 0, suppliedKw: 0 };
    ui.update();
    expect(el.style.display).toBe('block');
    expect(el.textContent).toBe('⚡ 0 / 10 kW');
    ui.destroy();
    expect(parent.children).toHaveLength(0);
  });
});
