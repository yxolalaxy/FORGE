/**
 * Pack graphique « forge_assets » (public/assets/forge_assets) : lecture de
 * manifest.json et accès par clé « catégorie/id ». PNG en @2x, à afficher à
 * l'échelle FORGE_SCALE ; l'ancre désigne le coin sud de l'emprise.
 */
import { Assets, type Sprite, type Texture } from 'pixi.js';
import { TILE_SIZE } from '../core/types';

export const FORGE_SCALE = 0.5;
const ROOT = 'assets/forge_assets/';

type Pair = readonly [number, number];

export interface ManifestEntry {
  key: string;
  file: string;
  size_1x: number[];
  /** Absents pour les icônes et la collection. */
  anchor_1x?: number[];
  footprint_tiles?: number[];
}

export interface ForgeAsset {
  texture: Texture;
  size_1x: Pair;
  anchor_1x: Pair;
  footprint_tiles: Pair;
}

export type AssetInfo = Omit<ForgeAsset, 'texture'> & { file: string };

const pair = (v: readonly number[] | undefined, fallback: Pair): Pair => (v ? [v[0] ?? fallback[0], v[1] ?? fallback[1]] : fallback);

/** Entrées par clé ; sans ancre (icônes) : centre de l'image, emprise 1 × 1. */
export function indexManifest(entries: readonly ManifestEntry[]): ReadonlyMap<string, AssetInfo> {
  return new Map(
    entries.map((e) => {
      const size = pair(e.size_1x, [0, 0]);
      return [e.key, { file: e.file, size_1x: size, anchor_1x: pair(e.anchor_1x, [size[0] / 2, size[1] / 2]), footprint_tiles: pair(e.footprint_tiles, [1, 1]) }];
    }),
  );
}

export const anchorRatio = (a: Pick<ForgeAsset, 'anchor_1x' | 'size_1x'>): Pair => [a.anchor_1x[0] / a.size_1x[0], a.anchor_1x[1] / a.size_1x[1]];

/**
 * Image d'emprise a × b ramenée dans une case de w × h sans la déformer, puis
 * centrée : échelle à appliquer et décalage (px monde) depuis le coin sud.
 */
export function fitFootprint(w: number, h: number, [a, b]: Pair): { scale: number; dx: number; dy: number } {
  const scale = Math.min(w / a, h / b);
  const ex = ((w - a * scale) / 2) * TILE_SIZE;
  const ey = ((h - b * scale) / 2) * TILE_SIZE;
  return { scale, dx: ey - ex, dy: 0 - (ex + ey) / 2 };
}

/** Coin sud (px monde) et profondeur d'une emprise a × b d'origine (tx, ty). */
export function southCorner(tx: number, ty: number, [a, b]: Pair): { x: number; y: number; zIndex: number } {
  return { x: (tx + a - (ty + b)) * TILE_SIZE, y: ((tx + a + ty + b) * TILE_SIZE) / 2, zIndex: tx + a + ty + b };
}

/** Pose un sprite sur la case d'origine (tx, ty) : image, échelle, ancre, profondeur. */
export function placeAsset(sprite: Sprite, asset: Readonly<ForgeAsset>, tx: number, ty: number): void {
  const at = southCorner(tx, ty, asset.footprint_tiles);
  sprite.texture = asset.texture;
  sprite.scale.set(FORGE_SCALE);
  sprite.anchor.set(...anchorRatio(asset));
  sprite.position.set(at.x, at.y);
  sprite.zIndex = at.zIndex;
}

const loaded = new Map<string, ForgeAsset>();

/** Charge les images demandées (seules celles-ci : budget mémoire du téléphone). */
export async function loadForgeAssets(keys: readonly string[]): Promise<void> {
  const base = `${import.meta.env.BASE_URL}${ROOT}`;
  const manifest = (await (await fetch(`${base}manifest.json`)).json()) as { assets: ManifestEntry[] };
  const index = indexManifest(manifest.assets);
  await Promise.all(
    keys.map(async (key) => {
      const info = index.get(key);
      if (!info) throw new Error(`Asset inconnu du manifest : ${key}`);
      const texture = await Assets.load<Texture>(`${base}${info.file}`);
      texture.source.autoGenerateMipmaps = true;
      const { file: _file, ...rest } = info;
      loaded.set(key, { texture, ...rest });
    }),
  );
}

export function getAsset(key: string): ForgeAsset {
  const asset = loaded.get(key);
  if (!asset) throw new Error(`Asset non chargé : ${key}`);
  return asset;
}
