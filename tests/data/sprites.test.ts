import { describe, expect, it } from 'vitest';
import machines from '../../data/machines.json';
import items from '../../data/items.json';
import trouvailles from '../../data/trouvailles.json';
import reperes from '../../data/reperes.json';
import looks from '../../data/sprites.json';
import manifest from '../../public/assets/forge_assets/manifest.json';

const pack = new Map(manifest.assets.map((a) => [a.key, a]));

describe('correspondance jeu → pack', () => {
  it('chaque machine illustrée par le pack a la même emprise que dans le jeu', () => {
    for (const [id, images] of Object.entries(looks.machines)) {
      const size = (machines as Array<{ id: string; size?: number }>).find((m) => m.id === id)?.size ?? 1;
      for (const key of images.filter((k) => k.includes('/'))) expect(pack.get(key)?.footprint_tiles, id).toEqual([size, size]);
    }
  });

  it('chaque repère illustré a la même emprise que dans le jeu', () => {
    const blocks: Record<string, string> = looks.blocks;
    for (const r of reperes) {
      for (const look of [r.bloc, ...(r.bloc.stades ?? [])]) {
        const key = blocks[look.sprite];
        if (key) expect(pack.get(key)?.footprint_tiles, look.sprite).toEqual(r.bloc.taille);
      }
    }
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
