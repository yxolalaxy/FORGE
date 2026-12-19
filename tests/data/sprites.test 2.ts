import { describe, expect, it } from 'vitest';
import machines from '../../data/machines.json';
import items from '../../data/items.json';
import trouvailles from '../../data/trouvailles.json';
import reperes from '../../data/reperes.json';
import epaves from '../../data/epaves.json';
import pieces from '../../data/pieces.json';
import ile from '../../data/ile.json';
import looks from '../../data/sprites.json';
import manifest from '../../public/assets/forge_assets/manifest.json';

const pack = new Map(manifest.assets.map((a) => [a.key, a]));

describe('correspondance jeu → pack', () => {
  it('chaque machine et chaque repère a son image', () => {
    const images: Record<string, readonly string[]> = looks.machines;
    for (const { id } of machines) for (const key of images[id] ?? ['absente']) expect([...pack.keys()], id).toContain(key);
    const blocks: Record<string, string> = looks.blocks;
    for (const r of reperes) {
      for (const look of [r.bloc, ...(r.bloc.stades ?? []), ...(r.repare ? [r.repare] : [])]) {
        // Sans sprite (taverne de l'équipage) : le symbole sert de repli.
        if ('sprite' in look && look.sprite !== undefined) expect([...pack.keys()], look.sprite).toContain(blocks[look.sprite]);
      }
    }
  });

  it('chaque épave et chaque pièce rare a son image', () => {
    const wrecks: Record<string, string> = looks.wrecks;
    const rare: Record<string, string> = looks.pieces;
    for (const { id } of epaves) expect([...pack.keys()], id).toContain(wrecks[id]);
    for (const { id } of pieces) expect([...pack.keys()], id).toContain(rare[id]);
  });

  it('chaque symbole et chaque indice de parcelle a son image', () => {
    const symbols: Record<string, string> = looks.symbols;
    for (const key of Object.values(symbols)) expect([...pack.keys()]).toContain(key);
    for (const icon of Object.values(ile.icones)) expect(Object.keys(symbols)).toContain(icon);
  });

  it('chaque personnage pointe vers une image du pack', () => {
    for (const key of Object.values(looks.pnj)) expect([...pack.keys()]).toContain(key);
  });

  it('chaque objet et chaque trouvaille a son image', () => {
    const images: Record<string, string> = { ...looks.items, ...looks.collection };
    for (const { id } of [...items, ...trouvailles]) expect([...pack.keys()], id).toContain(images[id]);
  });

  it('chaque gisement pointe vers une image du pack', () => {
    for (const look of Object.values(looks.resources) as Array<{ ground?: string; object?: string }>) {
      for (const key of [look.ground, look.object]) if (key) expect([...pack.keys()]).toContain(key);
    }
  });
});
