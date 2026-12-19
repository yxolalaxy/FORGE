/**
 * Images du jeu : pack « forge_assets » (voir ../assets/forgeAssets) et images
 * de tapis de public/assets/belts.
 */
import { Assets, Sprite, type Texture } from 'pixi.js';
import { anchorRatio, FORGE_SCALE, getAsset, loadForgeAssets } from '../assets/forgeAssets';
import { TILE_SIZE } from '../core/types';
import { DECOR_ALL, FOAM_KEYS, GRASS_KEYS, GULL_KEYS, RIVER_KEYS, SHORE_KEYS, TRANSITION_KEYS } from './terrainLook';

/** Tapis dessinés à 128 px de large par case, affichés sur 2·TILE_SIZE. */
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

/** Clé du pack (« catégorie/id »). */
export type SpriteName = string;

const TILE_KEYS = [...GRASS_KEYS, ...SHORE_KEYS, ...TRANSITION_KEYS, ...DECOR_ALL, ...RIVER_KEYS, ...FOAM_KEYS, ...GULL_KEYS, 'tiles/water_shallow', 'tiles/water_deep', 'tiles/dirt', 'tiles/clay', 'tiles/ore_stone', 'tiles/peat'];
/** Images par animation du pack (fx/<nom>_f<i>). */
export const FX_FRAMES: Readonly<Record<string, number>> = { chimney_smoke: 6, forge_sparks: 4, steam: 4, stone_dust: 4, gold_glint: 4 };
export const fxKeys = (name: string): string[] => Array.from({ length: FX_FRAMES[name] ?? 0 }, (_, i) => `fx/${name}_f${i}`);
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
  /** Épave (identifiant de data/epaves.json) : image du pack. */
  wrecks: Readonly<Record<string, string>>;
  /** Emoji des données → image, sur la carte et dans les panneaux. */
  symbols: Readonly<Record<string, string>>;
  /** Trouvaille exposée sur un socle : image du pack. */
  collection: Readonly<Record<string, string>>;
  /** Portrait d'équipage (identifiant de data/personnages.json) : image du pack. */
  crew?: Readonly<Record<string, string>>;
  /** Palier de boîte (data/boites.json) : images fermée puis ouverte du pack. */
  /** Icônes d'interface (nom court → image) et cadres de rareté. */
  ui?: Readonly<Record<string, string>>;
  frames?: Readonly<Record<string, string>>;
  /** Machine en marche → animation du pack (fx/<nom>_f0…), voir FX_FRAMES. */
  fx?: Readonly<Record<string, string>>;
  boxes?: Readonly<Record<string, readonly string[]>>;
}

export function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/${file}.png`;
}

export interface SpriteSet {
  has(name: string | undefined): name is SpriteName;
  /** Emprise (cases) pour laquelle l'image est dessinée. */
  footprint(name: SpriteName): readonly [number, number];
  /** Nouveau sprite posé sur son ancre, à l'échelle d'une case. */
  make(name: SpriteName): Sprite;
  /** Change l'image d'un sprite créé par `make` (ancre et échelle comprises). */
  apply(sprite: Sprite, name: SpriteName): void;
  texture(name: SpriteName): Texture;
  /** Images d'un tapis : « straight_E », « turn_ES »… */
  belt(piece: string): readonly Texture[];
  item(item: string): Texture | undefined;
  /** Image d'une animation de `fx` : clé « fx/nom_f<i> ». */
  /** Image qui remplace un emoji des données. */
  symbol(emoji: string): Texture | undefined;
}

export async function loadSprites(looks: Readonly<SpriteLooks>, extra: readonly string[] = []): Promise<SpriteSet> {
  const load = async (file: string): Promise<Texture> => {
    const texture = await Assets.load<Texture>(assetUrl(file));
    texture.source.autoGenerateMipmaps = true;
    return texture;
  };

  const belts = new Map<string, Texture[]>();
  const jobs: Promise<void>[] = [];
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
  const machineKeys = Object.values(looks.machines).flat();
  const fxFiles = Object.values(looks.fx ?? {}).flatMap(fxKeys);
  const forgeKeys = [...new Set([...extra, ...fxFiles, ...TILE_KEYS, ...NATURE_KEYS, ...depositKeys, ...machineKeys, ...Object.values(looks.blocks), ...Object.values(looks.wrecks), ...Object.values(looks.symbols), ...Object.values(looks.pnj), ...Object.values(looks.items), ...Object.values(looks.collection)])];
  jobs.push(loadForgeAssets(forgeKeys));
  await Promise.all(jobs);
  const forge = new Set<string>(forgeKeys);
  const texture = (name: SpriteName): Texture => getAsset(name).texture;
  const apply = (sprite: Sprite, name: SpriteName): void => {
    sprite.texture = texture(name);
    sprite.anchor.set(...anchorRatio(getAsset(name)));
    sprite.scale.set(FORGE_SCALE);
  };

  return {
    has: (name): name is SpriteName => name !== undefined && forge.has(name),
    footprint: (name) => getAsset(name).footprint_tiles,
    texture,
    apply,
    make(name) {
      const sprite = new Sprite();
      apply(sprite, name);
      return sprite;
    },
    belt: (piece) => belts.get(piece) ?? [],
    symbol: (emoji) => {
      const key = looks.symbols[emoji];
      return key === undefined ? undefined : getAsset(key).texture;
    },
    item: (item) => {
      const key = looks.items[item];
      return key === undefined ? undefined : getAsset(key).texture;
    },
  };
}
