/** F2 — arbre des compétences : disposition, états, fiche et choix. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../../src/core/types';
import { initResearchTree, researchStatus, treeLayout } from '../../src/ui/researchTree';
import { buildGameData, createWorld } from '../../src/sim/index';
import { realFiles } from '../fixtures/realData';
import { FakeElement, fakeDocument } from './fakeDom';

const data = buildGameData(realFiles());

describe('ui/researchTree', () => {
  beforeEach(() => vi.stubGlobal('document', fakeDocument));
  afterEach(() => vi.unstubAllGlobals());

  it('disposition : un nœud par recherche, sans chevauchement, prérequis au-dessus', () => {
    const layout = treeLayout(data.research);
    expect(layout.nodes).toHaveLength(data.research.length);
    expect(new Set(layout.nodes.map((n) => `${n.col},${n.row}`)).size).toBe(data.research.length);
    expect(layout.branches.map((b) => b.branch)).toEqual(['commerce', 'production', 'energie']);
    const row = new Map(layout.nodes.map((n) => [n.id, n.row]));
    for (const r of data.research) for (const need of r.requires) expect(row.get(need)!).toBeLessThan(row.get(r.id)!);
  });

  it('états, liens, fiche du nœud touché et choix par commande', () => {
    const w = createWorld(data, { size: { width: 16, height: 16 } });
    const host = new FakeElement('div');
    const sent: Command[] = [];
    const tree = initResearchTree(host as unknown as HTMLElement, w, data, (c) => sent.push(c));
    tree.open();
    const all = host.all();
    const node = (id: string) => all.find((e) => e.dataset.forgeNode === id)!;
    const info = all.find((e) => e.dataset.forgeNodeInfo === '')!;
    const start = all.find((e) => e.textContent === 'Rechercher')!;
    expect(all.filter((e) => e.dataset.forgeLink !== undefined)).toHaveLength(
      data.research.reduce((n, r) => n + r.requires.length, 0),
    );
    expect(node('niveau-2').getAttribute('aria-label')).toBe('Niveau 2 : Disponible');
    expect(info.textContent).toContain('Cagette 0/20');
    start.click();
    expect(sent).toEqual([{ type: 'selectResearch', research: 'niveau-2' }]);

    node('niveau-3').click();
    expect(info.textContent).toContain('Il faut d’abord : Niveau 2');
    expect(start.style.display).toBe('none');

    w.research = { done: ['niveau-2'], active: 'niveau-3', progress: { 'niveau-3': [{ item: 'cagette', count: 7 }] } };
    tree.refresh();
    expect(node('niveau-2').getAttribute('aria-label')).toBe('Niveau 2 : Acquise');
    expect(node('niveau-3').getAttribute('aria-label')).toBe('Niveau 3 : En cours');
    expect(info.textContent).toContain('Cagette 7/60');
    expect(researchStatus(w.research, data.research.find((r) => r.id === 'chaudronnerie')!)).toBe('locked');
    tree.destroy();
    expect(host.children).toHaveLength(0);
  });
});
