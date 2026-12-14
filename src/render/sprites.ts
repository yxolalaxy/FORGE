/**
 * Images du jeu (public/assets, pack « Gearworks » en 128 × 64 par case) et
 * ancrages. L'ancre est le coin sud de l'emprise : x = largeur / 2,
 * y = hauteur − `below`. Le pack n'a pas fourni son data/sprites.json : les
 * valeurs `below` sont mesurées sur les images.
 */
import { Assets, Sprite, type Texture } from 'pixi.js';
import { anchorRatio, FORGE_SCALE, getAsset, loadForgeAssets } from '../assets/forgeAssets';
import { TILE_SIZE } from '../core/types';
import { GRASS_KEYS, SHORE_KEYS } from './terrainLook';

/** Images dessinées à 128 px de large par case, affichées sur 2·TILE_SIZE. */
export const SPRITE_SCALE = (2 * TILE_SIZE) / 128;
export const BELT_FRAMES = 8;
const DIRS = ['N', 'E', 'S', 'W'] as const;
/**
 * Les images du pack avancent à l'envers de leur nom : « straight_E » défile
 * vers l'ouest. Une pièce se charge donc depuis la pièce parcourue en sens
 * inverse (même dessin au sol, entrée et sortie échangées).
 */
export function beltFile(from: number, to: number): string {
  const back = DIRS[(to + 2) % 4] as string;
  const out = DIRS[(from + 2) % 4] as string;
  return from === to ? `straight_${out}` : `turn_${back}${out}`;
}

/** Nom → [fichier, `below` en px, largeur d'emprise en px]. */
const FILES = {
  crates: ['machines/crates', 4, 128],
} as const satisfies Record<string, readonly [string, number, number]>;

/** Clé du pack (« catégorie/id ») ou nom d'une ancienne image de `FILES`. */
export type SpriteName = string;

const TILE_KEYS = [...GRASS_KEYS, ...SHORE_KEYS, 'tiles/water_shallow', 'tiles/water_deep', 'tiles/dirt', 'tiles/clay', 'tiles/ore_stone', 'tiles/peat'];
const NATURE_KEYS = ['bush', 'flowers', 'rocks_small', 'stump', 'tree_pine', 'tree_leafy', 'boulder'].map((n) => `nature/${n}`);

/** Correspondance jeu → images (data/sprites.json). Sans entrée : bloc ou pastille de couleur. */
export interface SpriteLooks {
  /** Gisement : image de sol et/ou d'objet dressé. */
  resources: Readonly<Record<string, { ground?: string; object?: string }>>;
  /** Machine : images au repos et en marche. */
  machines: Readonly<Record<string, readonly string[]>>;
  /** Repère (`bloc.sprite`) : image du pack de même emprise. */
  blocks: Readonly<Record<string, string>>;
  /** Personnage (`pnj.sprite`) : image du pack. */
  pnj: Readonly<Record<string, string>>;
  /** Objet : icône du pack. */
  items: Readonly<Record<string, string>>;
  /** Trouvaille exposée sur un socle : image du pack. */
  collection: Readonly<Record<string, string>>;
}

export function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/${file}.png`;
}

export interface SpriteSet {
  has(name: string | undefined): name is SpriteName;
  /** Côté d'emprise (cases) pour lequel l'image est dessinée. */
  footprint(name: SpriteName): number;
  /** Nouveau sprite posé sur son ancre, à l'échelle d'une case. */
  make(name: SpriteName): Sprite;
  /** Change l'image d'un sprite créé par `make` (ancre et échelle comprises). */
  apply(sprite: Sprite, name: SpriteName): void;
  texture(name: SpriteName): Texture;
  /** Images d'un tapis : « straight_E », « turn_ES »… */
  belt(piece: string): readonly Texture[];
  item(item: string): Texture | undefined;
}

export async function loadSprites(looks: Readonly<SpriteLooks>): Promise<SpriteSet> {
  const load = async (file: string): Promise<Texture> => {
    const texture = await Assets.load<Texture>(assetUrl(file));
    texture.source.autoGenerateMipmaps = true;
    return texture;
  };

  const textures = new Map<string, Texture>();
  const belts = new Map<string, Texture[]>();
  const jobs: Promise<void>[] = [];
  for (const [name, [file]] of Object.entries(FILES)) {
    jobs.push(load(file).then((t) => void textures.set(name, t)));
  }
  for (const from of DIRS) {
    for (const to of DIRS) {
      const straight = from === to;
      // Pas de demi-tour : les directions opposées n'ont pas d'image.
      if (!straight && (DIRS.indexOf(from) + DIRS.indexOf(to)) % 2 === 0) continue;
      const piece = straight ? `straight_${to}` : `turn_${from}${to}`;
      const frames: Texture[] = [];
      belts.set(piece, frames);
      for (let f = 0; f < BELT_FRAMES; f += 1) {
        jobs.push(load(`belts/belt_${beltFile(DIRS.indexOf(from), DIRS.indexOf(to))}_f${f}`).then((t) => void (frames[f] = t)));
      }
    }
  }
  const depositKeys = Object.values(looks.resources).flatMap((r) => (r.object ? [r.object] : []));
  const machineKeys = Object.values(looks.machines).flat().filter((k) => k.startsWith('machines/'));
  const forgeKeys = [...new Set([...TILE_KEYS, ...NATURE_KEYS, ...depositKeys, ...machineKeys, ...Object.values(looks.blocks), ...Object.values(looks.pnj), ...Object.values(looks.items), ...Object.values(looks.collection)])];
  jobs.push(loadForgeAssets(forgeKeys));
  await Promise.all(jobs);
  const forge = new Set<string>(forgeKeys);
  const legacy = (name: string): readonly [string, number, number] | undefined =>
    Object.prototype.hasOwnProperty.call(FILES, name) ? FILES[name as keyof typeof FILES] : undefined;

  const texture = (name: SpriteName): Texture => (forge.has(name) ? getAsset(name).texture : (textures.get(name) as Texture));
  const apply = (sprite: Sprite, name: SpriteName): void => {
    sprite.texture = texture(name);
    const old = legacy(name);
    if (old) {
      const [, below, footprint] = old;
      sprite.anchor.set(0.5, (sprite.texture.height - below) / sprite.texture.height);
      sprite.scale.set((SPRITE_SCALE * 128) / footprint);
    } else {
      sprite.anchor.set(...anchorRatio(getAsset(name)));
      sprite.scale.set(FORGE_SCALE);
    }
  };

  return {
    has: (name): name is SpriteName => name !== undefined && (forge.has(name) || legacy(name) !== undefined),
    footprint: (name) => {
      const old = legacy(name);
      return old ? old[2] / 128 : getAsset(name).footprint_tiles[0];
    },
    texture,
    apply,
    make(name) {
      const sprite = new Sprite();
      apply(sprite, name);
      return sprite;
    },
    belt: (piece) => belts.get(piece) ?? [],
    item: (item) => {
      const key = looks.items[item];
      return key === undefined ? undefined : getAsset(key).texture;
    },
  };
}
