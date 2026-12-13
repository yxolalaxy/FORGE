/**
 * Images du jeu (public/assets, pack « Gearworks » en 128 × 64 par case) et
 * ancrages. L'ancre est le coin sud de l'emprise : x = largeur / 2,
 * y = hauteur − `below`. Le pack n'a pas fourni son data/sprites.json : les
 * valeurs `below` sont mesurées sur les images.
 */
import { Assets, Sprite, type Texture } from 'pixi.js';
import { TILE_SIZE } from '../core/types';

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
  grass: ['tiles/grass', 0, 128],
  water: ['tiles/water', 0, 128],
  dirt: ['tiles/dirt', 0, 128],
  ore_stone: ['tiles/ore_stone', 4, 128],
  bush: ['nature/bush', 4, 128],
  flowers: ['nature/flowers', 4, 128],
  rocks_small: ['nature/rocks_small', 4, 128],
  stump: ['nature/stump', 4, 128],
  tree_pine: ['nature/tree_pine', 4, 128],
  tree_leafy: ['nature/tree_leafy', 4, 128],
  boulder: ['nature/boulder', 4, 128],
  drill_idle: ['machines/drill_idle', 10, 256],
  drill_run: ['machines/drill_run', 10, 256],
  furnace_off: ['machines/furnace_off', 10, 256],
  furnace_on: ['machines/furnace_on', 10, 256],
  assembler_idle: ['machines/assembler_idle', 10, 384],
  assembler_run: ['machines/assembler_run', 10, 384],
  lab: ['machines/lab', 10, 256],
  crates: ['machines/crates', 4, 128],
} as const satisfies Record<string, readonly [string, number, number]>;

export type SpriteName = keyof typeof FILES;

/** Correspondance jeu → images (data/sprites.json). Sans entrée : bloc ou pastille de couleur. */
export interface SpriteLooks {
  /** Gisement : image de sol et/ou d'objet dressé. */
  resources: Readonly<Record<string, { ground?: string; object?: string }>>;
  /** Machine : images au repos et en marche. */
  machines: Readonly<Record<string, readonly string[]>>;
  /** Objet : fichier sous assets/. */
  items: Readonly<Record<string, string>>;
}

export function isSpriteName(name: string | undefined): name is SpriteName {
  return name !== undefined && Object.prototype.hasOwnProperty.call(FILES, name);
}

export function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/${file}.png`;
}

export interface SpriteSet {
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
  const items = new Map<string, Texture>();
  const jobs: Promise<void>[] = [];
  for (const [name, [file]] of Object.entries(FILES)) {
    jobs.push(load(file).then((t) => void textures.set(name, t)));
  }
  for (const [item, file] of Object.entries(looks.items)) {
    jobs.push(load(file).then((t) => void items.set(item, t)));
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
  await Promise.all(jobs);

  const texture = (name: SpriteName): Texture => textures.get(name) as Texture;
  const apply = (sprite: Sprite, name: SpriteName): void => {
    const [, below, footprint] = FILES[name];
    const t = texture(name);
    sprite.texture = t;
    sprite.anchor.set(0.5, (t.height - below) / t.height);
    sprite.scale.set((SPRITE_SCALE * 128) / footprint);
  };

  return {
    texture,
    apply,
    make(name) {
      const sprite = new Sprite();
      apply(sprite, name);
      return sprite;
    },
    belt: (piece) => belts.get(piece) ?? [],
    item: (item) => items.get(item),
  };
}
