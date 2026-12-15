/**
 * Domaine rendu : brouillard de la carte Tiled, par zones aux contours libres.
 * Une seule image (2 pixels par case) étirée en losanges et filtrée : le bord
 * du brouillard épouse les zones, avec un fondu d'une demi-case. Elle n'est
 * redessinée que quand un état change (et pendant le fondu d'une zone
 * défrichée). Icônes d'indice, repères spéciaux, fumées et ombres chinoises
 * au-dessus. Lit le monde, ne le modifie jamais.
 */
import { Container, Graphics, Matrix, Sprite, Text, Texture, type Renderer } from 'pixi.js';
import { TILE_SIZE, parcelReperes, type GameData, type IslandQuery, type ParcelState, type WorldState } from '../core/types';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import type { IslandView } from './island';
import type { SpriteSet } from './sprites';

const FOG = [0xcf, 0xd5, 0xdc] as const;
const FOG_LIGHT = [0xe6, 0xe9, 0xed] as const;
/** Voile d'une zone repérée : on devine le terrain dessous. */
const SPOTTED_ALPHA = 0.6;
const SILHOUETTE_COLOR = 0x1d2330;
/** Côté de l'icône d'indice, en cases. */
const ICON_TILES = 3;
/** Durée de disparition du brouillard d'une zone défrichée (ms). */
const FADE_MS = 600;
const PUFFS = 4;
const PUFF_MS = 3200;

function iconTexture(renderer: Renderer, icon: string): Texture {
  const text = new Text({ text: icon, style: { fontSize: 96, fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' } });
  const texture = renderer.generateTexture({ target: text, antialias: true });
  text.destroy();
  return texture;
}

const alphaOf = (state: ParcelState): number => (state === 'cachee' ? 1 : state === 'reperee' ? SPOTTED_ALPHA : 0);

export function createZoneIslandView(
  world: Readonly<WorldState>,
  island: IslandQuery,
  renderer: Renderer,
  data: Readonly<GameData>,
  sprites: SpriteSet,
): IslandView {
  const { layout, originX: ox, originY: oy } = island;
  const zones = layout.zones!;
  const { largeur: W, hauteur: H, of } = zones;
  const count = layout.parcels.length;
  const sea = new Container();
  const fog = new Container();
  const T = TILE_SIZE;
  const screen = (x: number, y: number): [number, number] => [isoX(x * T, y * T), isoY(x * T, y * T)];

  // --- Image du brouillard : 2 × 2 pixels par case. ---
  const canvas = document.createElement('canvas');
  canvas.width = 2 * W;
  canvas.height = 2 * H;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(2 * W, 2 * H);
  // Teinte fixe par case : des nappes plus claires, pas un aplat.
  for (let y = 0; y < 2 * H; y += 1) {
    for (let x = 0; x < 2 * W; x += 1) {
      const k = 0.5 + 0.5 * Math.sin(x * 0.19 + y * 0.11) * Math.cos(y * 0.16 - x * 0.07);
      const o = (y * 2 * W + x) * 4;
      for (let c = 0; c < 3; c += 1) image.data[o + c] = Math.round(FOG[c]! + (FOG_LIGHT[c]! - FOG[c]!) * k);
    }
  }
  const texture = Texture.from(canvas);
  const veil = new Sprite(texture);
  // Pixel (u, v) → case (u / 2, v / 2) → losange iso.
  const [tx, ty] = screen(ox, oy);
  veil.setFromMatrix(new Matrix(T / 2, T / 4, -T / 2, T / 4, tx, ty));
  fog.addChild(veil);

  // --- Teinte de chaque île (data/ile.json), fixe : un pixel par case. ---
  const tintCanvas = document.createElement('canvas');
  tintCanvas.width = W;
  tintCanvas.height = H;
  const tintCtx = tintCanvas.getContext('2d')!;
  const tintImage = tintCtx.createImageData(W, H);
  const looks = layout.parcels.map((p) => data.island?.iles.find((i) => i.emplacement === p.ile)?.teinte);
  let tinted = false;
  for (let i = 0; i < W * H; i += 1) {
    const look = of[i]! < 0 ? undefined : looks[of[i]!];
    if (look === undefined) continue;
    const c = parseColor(look.couleur, 0);
    const o = i * 4;
    tintImage.data[o] = (c >> 16) & 0xff;
    tintImage.data[o + 1] = (c >> 8) & 0xff;
    tintImage.data[o + 2] = c & 0xff;
    tintImage.data[o + 3] = Math.round(look.alpha * 255);
    tinted = true;
  }
  tintCtx.putImageData(tintImage, 0, 0);
  const tintTexture = Texture.from(tintCanvas);
  if (tinted) {
    const tint = new Sprite(tintTexture);
    tint.setFromMatrix(new Matrix(T, T / 2, -T, T / 2, tx, ty));
    sea.addChild(tint);
  }

  const states: ParcelState[] = layout.parcels.map((_, z) => island.stateOf(z));
  const zoneAlpha = new Float32Array(count);
  /** Zones en fondu : instant du début et opacité de départ. */
  const fading = new Map<number, { start: number; from: number }>();
  const cellAlpha = new Float32Array(W * H);
  const redraw = (now: number): void => {
    for (let z = 0; z < count; z += 1) {
      const f = fading.get(z);
      zoneAlpha[z] = f === undefined ? (layout.parcels[z]!.mer ? 0 : alphaOf(states[z]!)) : f.from * Math.max(0, 1 - (now - f.start) / FADE_MS);
    }
    for (let i = 0; i < W * H; i += 1) {
      const z = of[i]!;
      cellAlpha[i] = z < 0 ? 0 : zoneAlpha[z]!;
    }
    const a = (x: number, y: number): number => (x < 0 || y < 0 || x >= W || y >= H ? 0 : cellAlpha[y * W + x]!);
    const data8 = image.data;
    for (let py = 0; py < 2 * H; py += 1) {
      const cy = py >> 1;
      const sy = py & 1 ? cy + 1 : cy - 1;
      for (let px = 0; px < 2 * W; px += 1) {
        const cx = px >> 1;
        const sx = px & 1 ? cx + 1 : cx - 1;
        // Le voile déborde d'une demi-case sur la voisine découverte : fondu doux.
        const v = Math.max(a(cx, cy), a(sx, cy), a(cx, sy), a(sx, sy));
        data8[(py * 2 * W + px) * 4 + 3] = Math.round(v * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    texture.source.update();
  };
  redraw(performance.now());

  // --- Icônes d'indice (zones repérées) et repères spéciaux. ---
  const icons = new Map<string, Texture>();
  const textureOf = (icon: string): Texture => {
    let tex = icons.get(icon);
    if (tex === undefined) {
      tex = sprites.symbol(icon) ?? iconTexture(renderer, icon);
      icons.set(icon, tex);
    }
    return tex;
  };
  const iconSize = ICON_TILES * T;
  const centreOf = (z: number): [number, number] => {
    const c = layout.parcels[z]!.centre ?? { x: 0, y: 0 };
    return screen(ox + c.x + 0.5, oy + c.y + 0.5);
  };
  const hints = layout.parcels.flatMap((p, z) => {
    if (p.mer || p.icone === '') return [];
    const tex = textureOf(p.icone);
    const icon = new Sprite(tex);
    icon.anchor.set(0.5);
    icon.position.set(...centreOf(z));
    icon.scale.set(iconSize / Math.max(tex.width, tex.height));
    fog.addChild(icon);
    return [{ z, icon, onScreen: true }];
  });
  const showHint = (h: (typeof hints)[number]): void => {
    h.icon.visible = h.onScreen && states[h.z] === 'reperee';
  };
  for (const h of hints) showHint(h);

  const markers = layout.parcels.flatMap((p, index) => {
    if (p.speciale !== 'gisement' && p.speciale !== 'ruine' && p.epave === undefined) return [];
    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    const [x, y] = centreOf(index);
    sprite.position.set(x, y + iconSize * 0.8);
    fog.addChild(sprite);
    return [{ index, sprite, shown: '' }];
  });
  let researched = -1;
  const readMarkers = (): void => {
    researched = world.research.done.length;
    for (const m of markers) {
      const text = island.marker(m.index);
      if (text === m.shown) continue;
      m.shown = text;
      m.sprite.visible = text !== '';
      if (text === '') continue;
      const tex = textureOf(text);
      m.sprite.texture = tex;
      m.sprite.scale.set(iconSize / Math.max(tex.width, tex.height));
    }
  };
  readMarkers();

  // --- Ombres chinoises, visibles tant que leur zone n'est pas défrichée. ---
  const shadows = (data.map?.silhouettes ?? []).map((s) => {
    const shape = sprites.make(s.image);
    shape.scale.set(shape.scale.x * s.echelle, shape.scale.y * s.echelle);
    shape.tint = SILHOUETTE_COLOR;
    shape.position.set(...screen(s.x + 1, s.y + 1));
    fog.addChild(shape);
    return { shape, zone: island.parcelAt(s.x, s.y) };
  });
  const readShadows = (): void => {
    for (const s of shadows) s.shape.visible = island.stateOf(s.zone) !== 'defrichee';
  };
  readShadows();

  // --- Fumée : signale un repère pas encore visité, même sous le brouillard. ---
  const smokes = (data.reperes ?? []).filter((r) => r.fumee).flatMap((r) => {
    const z = layout.parcels.findIndex((p) => parcelReperes(p).some((at) => at.id === r.id));
    if (z < 0) return [];
    const column = new Container();
    const [x, y] = centreOf(z);
    column.position.set(x, y - T);
    const puffs = Array.from({ length: PUFFS }, () => column.addChild(new Graphics().circle(0, 0, T).fill(0x6b6b70)));
    fog.addChild(column);
    return [{ id: r.id, column, puffs }];
  });
  const rise = (): void => {
    const now = performance.now();
    for (const s of smokes) {
      s.column.visible = !world.reperes?.[s.id];
      if (!s.column.visible) continue;
      for (let k = 0; k < s.puffs.length; k += 1) {
        const f = (now / PUFF_MS + k / PUFFS) % 1;
        const puff = s.puffs[k]!;
        puff.position.set(f * T * 1.5, -f * T * 5);
        puff.scale.set(0.35 + f);
        puff.alpha = 0.8 * (1 - f);
      }
    }
  };

  const readStates = (): boolean => {
    let changed = false;
    const now = performance.now();
    for (let z = 0; z < count; z += 1) {
      const s = island.stateOf(z);
      if (s === states[z]) continue;
      if (s === 'defrichee') fading.set(z, { start: now, from: alphaOf(states[z]!) });
      else fading.delete(z);
      states[z] = s;
      changed = true;
    }
    for (const h of hints) showHint(h);
    return changed;
  };
  let lastRevision = world.revision;

  return {
    sea,
    fog,
    setView(minX, minY, maxX, maxY): void {
      const pad = iconSize;
      for (const h of hints) {
        const { x, y } = h.icon.position;
        const visible = x >= minX - pad && x <= maxX + pad && y >= minY - pad && y <= maxY + pad;
        if (visible === h.onScreen) continue;
        h.onScreen = visible;
        showHint(h);
      }
    },
    sync(): void {
      rise();
      const now = performance.now();
      let dirty = false;
      if (fading.size > 0) {
        dirty = true;
        for (const [z, f] of fading) if (now - f.start >= FADE_MS) fading.delete(z);
      }
      // Une recherche s'achève pendant `step`, sans changer `revision`.
      if (world.revision !== lastRevision || world.research.done.length !== researched) {
        lastRevision = world.revision;
        if (readStates()) dirty = true;
        readMarkers();
        readShadows();
      }
      if (dirty) redraw(now);
    },
    destroy(): void {
      sea.destroy({ children: true });
      fog.destroy({ children: true });
      texture.destroy(true);
      tintTexture.destroy(true);
      for (const tex of icons.values()) tex.destroy(true);
      icons.clear();
    },
  };
}
