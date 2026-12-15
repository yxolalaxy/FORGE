/**
 * Domaine rendu : île en parcelles (ile.md, étape 4) ; carte Tiled : ./zones.ts.
 * - `sea` : la mer, dessinée une fois en aplats (autour de l'île et parcelles
 *   de mer), au-dessus du sol et sous les constructions ;
 * - `fog` : un sprite de brouillard par parcelle de terre non défrichée
 *   (opaque si cachée, voilé avec l'icône d'indice si repérée), puis la
 *   silhouette du pas de tir, au-dessus de tout le décor.
 * Les sprites hors écran sont masqués (`setView`) ; les états ne sont relus
 * que quand `revision` change ; une parcelle défrichée perd son brouillard en
 * fondu. Lit le monde, ne le modifie jamais.
 */
import { AlphaFilter, Container, Graphics, Matrix, Rectangle, Sprite, Text, type Renderer, type Texture } from 'pixi.js';
import { TILE_SIZE, type GameData, type IslandQuery, type ParcelState, type WorldState } from '../core/types';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import { isoPattern } from './isoPattern';
import type { SpriteSet } from './sprites';
import { createZoneIslandView } from './zones';

const SEA_COLOR = 0x2d6f9c;
const SHALLOW_COLOR = 0x3f9db0;
const FOG_COLOR = 0xcfd5dc;
/** Voile d'une parcelle repérée : on devine le terrain dessous. */
const SPOTTED_ALPHA = 0.6;
/** Léger débord des sprites : pas de jour entre deux parcelles cachées. */
const FOG_OVERLAP = 1.02;
/** Opaque : des formes qui se chevauchent ne doivent pas foncer. */
const SILHOUETTE_COLOR = 0x1d2330;
/** Côté de l'icône d'indice, en cases. */
const ICON_TILES = 3;
/** Durée de disparition du brouillard d'une parcelle défrichée (ms). */
const FADE_MS = 600;
/** Texture de brouillard (losange 2:1) avant mise à l'échelle. */
const FOG_TEXTURE_W = 256;

export interface IslandView {
  /** Mer : entre le sol et les tapis. */
  readonly sea: Container;
  /** Brouillard et pas de tir : au-dessus des constructions et du décor. */
  readonly fog: Container;
  /** Rectangle visible en pixels écran monde (projetés). */
  setView(minX: number, minY: number, maxX: number, maxY: number): void;
  sync(): void;
  destroy(): void;
}

/** Losange iso d'un rectangle de cases [x0, x1[ × [y0, y1[ (pixels écran monde). */
function diamond(x0: number, y0: number, x1: number, y1: number): number[] {
  const t = TILE_SIZE;
  return [
    isoX(x0 * t, y0 * t), isoY(x0 * t, y0 * t),
    isoX(x1 * t, y0 * t), isoY(x1 * t, y0 * t),
    isoX(x1 * t, y1 * t), isoY(x1 * t, y1 * t),
    isoX(x0 * t, y1 * t), isoY(x0 * t, y1 * t),
  ];
}

function fogTexture(renderer: Renderer): Texture {
  const w = FOG_TEXTURE_W;
  const h = w / 2;
  const g = new Graphics();
  g.poly([w / 2, 0, w, h / 2, w / 2, h, 0, h / 2]).fill(0xffffff);
  // Quelques nappes plus sombres, à l'intérieur du losange : un brouillard, pas un aplat.
  for (const [x, y, r] of [[0.38, 0.45, 0.13], [0.6, 0.55, 0.16], [0.5, 0.35, 0.1], [0.45, 0.65, 0.09]] as const) {
    g.ellipse(x * w, y * h, r * w, r * h).fill({ color: 0xe6e9ed, alpha: 0.8 });
  }
  const texture = renderer.generateTexture({ target: g, frame: new Rectangle(0, 0, w, h), antialias: true });
  g.destroy();
  return texture;
}

function iconTexture(renderer: Renderer, icon: string): Texture {
  const text = new Text({ text: icon, style: { fontSize: 96, fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' } });
  const texture = renderer.generateTexture({ target: text, antialias: true });
  text.destroy();
  return texture;
}

/** Agrandissement de l'image du pas de tir : elle doit dépasser de l'horizon. */
const LAUNCH_SCALE = 3;

/** Silhouette d'un pas de tir, base centrée au point (0, 0). */
function launchSilhouette(sprites: SpriteSet): Sprite {
  const image = sprites.make('landmarks/launch_pad');
  image.scale.set(image.scale.x * LAUNCH_SCALE);
  image.tint = SILHOUETTE_COLOR;
  return image;
}

/** Nombre de bouffées et durée d'une montée (ms). */
const PUFFS = 4;
const PUFF_MS = 3200;

export function createIslandView(
  world: Readonly<WorldState>,
  island: IslandQuery,
  renderer: Renderer,
  data: Readonly<GameData>,
  sprites: SpriteSet,
): IslandView {
  // Carte Tiled : brouillard par zones aux contours libres.
  if (island.layout.zones !== undefined) return createZoneIslandView(world, island, renderer, data, sprites);
  const { layout, originX: ox, originY: oy } = island;
  const n = layout.taille;
  const t = layout.tailleParcelle;
  const side = n * t;
  const sea = new Container();
  const fog = new Container();

  // --- Mer : quatre bandes autour de l'île, les parcelles de mer, l'écume. ---
  const margin = Math.max(world.grid.width, world.grid.height);
  const water = new Graphics();
  for (const [x0, y0, x1, y1] of [
    [ox - margin, oy - margin, ox + side + margin, oy],
    [ox - margin, oy + side, ox + side + margin, oy + side + margin],
    [ox - margin, oy, ox, oy + side],
    [ox + side, oy, ox + side + margin, oy + side],
  ] as const) {
    water.poly(diamond(x0, y0, x1, y1));
  }
  const isSea = (px: number, py: number): boolean =>
    px < 0 || py < 0 || px >= n || py >= n || layout.parcels[py * n + px]!.mer;
  for (const p of layout.parcels) {
    if (p.mer) water.poly(diamond(ox + p.x * t, oy + p.y * t, ox + (p.x + 1) * t, oy + (p.y + 1) * t));
  }
  // Au large : eau profonde ; le long des côtes, une case d'eau peu profonde.
  const pattern = (key: string, color: number): Texture => isoPattern(renderer, 1, color, () => sprites.texture(key));
  const deep = pattern('tiles/water_deep', SEA_COLOR);
  const shallow = pattern('tiles/water_shallow', SHALLOW_COLOR);
  // Le motif a ses losanges centrés une demi-case à côté des cases.
  const matrix = new Matrix().translate(0, TILE_SIZE / 2);
  water.fill({ texture: deep, textureSpace: 'global', matrix });
  const coast = new Graphics();
  for (const p of layout.parcels) {
    if (p.mer) continue;
    const x0 = ox + p.x * t;
    const y0 = oy + p.y * t;
    // Voisines en mer : bande (côté) ou case (coin) qui longe la parcelle.
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if ((dx === 0 && dy === 0) || !isSea(p.x + dx, p.y + dy)) continue;
        // Coin déjà couvert par la bande d'une parcelle voisine : rien à ajouter.
        if (dx !== 0 && dy !== 0 && (!isSea(p.x + dx, p.y) || !isSea(p.x, p.y + dy))) continue;
        const cx = dx < 0 ? x0 - 1 : dx > 0 ? x0 + t : x0;
        const cy = dy < 0 ? y0 - 1 : dy > 0 ? y0 + t : y0;
        coast.poly(diamond(cx, cy, cx + (dx === 0 ? t : 1), cy + (dy === 0 ? t : 1))).fill({ texture: shallow, textureSpace: 'global', matrix });
      }
    }
  }
  // Teinte du sol par anneau : on voit qu'on approche du centre.
  const tint = new Graphics();
  for (const p of layout.parcels) {
    const look = p.mer || data.map ? undefined : data.island?.teintes?.[String(p.anneau)];
    if (look === undefined) continue;
    tint.poly(diamond(ox + p.x * t, oy + p.y * t, ox + (p.x + 1) * t, oy + (p.y + 1) * t)).fill({ color: parseColor(look.couleur, FOG_COLOR), alpha: look.alpha });
  }
  sea.addChild(tint, water, coast);

  // --- Brouillard : un sprite par parcelle de terre (masqué une fois défrichée). ---
  const fogTex = fogTexture(renderer);
  const icons = new Map<string, Texture>();
  interface FogParcel {
    index: number;
    veil: Sprite;
    icon: Sprite | null;
    /** Boîte englobante (pixels écran monde). */
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }
  const parcels: FogParcel[] = [];
  // Voiles « repérés » : opaques entre eux, transparence appliquée au groupe.
  // Sinon leurs débords s'additionnent et dessinent les bords des parcelles.
  const hiddenVeils = new Container();
  const spottedVeils = new Container();
  const spottedFilter = new AlphaFilter({ alpha: SPOTTED_ALPHA });
  spottedVeils.filters = [spottedFilter];
  fog.addChild(hiddenVeils, spottedVeils);
  const iconSize = ICON_TILES * TILE_SIZE;
  for (const p of layout.parcels) {
    if (p.mer) continue;
    const x0 = ox + p.x * t;
    const y0 = oy + p.y * t;
    const cx = isoX((x0 + t / 2) * TILE_SIZE, (y0 + t / 2) * TILE_SIZE);
    const cy = isoY((x0 + t / 2) * TILE_SIZE, (y0 + t / 2) * TILE_SIZE);
    const w = 2 * t * TILE_SIZE;
    const h = t * TILE_SIZE;
    const veil = new Sprite(fogTex);
    veil.anchor.set(0.5);
    veil.position.set(cx, cy);
    veil.width = w * FOG_OVERLAP;
    veil.height = h * FOG_OVERLAP;
    veil.tint = FOG_COLOR;
    hiddenVeils.addChild(veil);
    parcels.push({ index: p.y * n + p.x, veil, icon: null, minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 });
  }
  // Icônes après tous les voiles : jamais recouvertes par une parcelle voisine.
  for (const f of parcels) {
    const p = layout.parcels[f.index]!;
    if (p.icone === '') continue;
    let tex = icons.get(p.icone);
    if (tex === undefined) {
      tex = sprites.symbol(p.icone) ?? iconTexture(renderer, p.icone);
      icons.set(p.icone, tex);
    }
    const icon = new Sprite(tex);
    icon.anchor.set(0.5);
    icon.position.copyFrom(f.veil.position);
    icon.scale.set(iconSize / Math.max(tex.width, tex.height));
    fog.addChild(icon);
    f.icon = icon;
  }

  // --- Pas de tir : silhouette au centre de sa parcelle, au-dessus du brouillard. ---
  const launch = layout.parcels[layout.pasDeTir];
  const silhouette = launchSilhouette(sprites);
  if (launch) {
    const x = ox + launch.x * t + t / 2;
    const y = oy + launch.y * t + t / 2;
    // L'ancre est le coin sud de l'emprise 4 × 4 : deux cases sous le centre.
    silhouette.position.set(isoX(x * TILE_SIZE, y * TILE_SIZE), isoY(x * TILE_SIZE, y * TILE_SIZE) + 2 * TILE_SIZE * LAUNCH_SCALE);
    fog.addChild(silhouette);
  } else silhouette.visible = false;

  // --- Carte Tiled : ombres chinoises visibles par-dessus le brouillard. ---
  const shadows = (data.map?.silhouettes ?? []).map((s) => {
    const image = sprites.make(s.image);
    image.scale.set(image.scale.x * s.echelle, image.scale.y * s.echelle);
    image.tint = SILHOUETTE_COLOR;
    image.position.set(isoX((s.x + 1) * TILE_SIZE, (s.y + 1) * TILE_SIZE), isoY((s.x + 1) * TILE_SIZE, (s.y + 1) * TILE_SIZE));
    fog.addChild(image);
    return { image, parcel: island.parcelAt(s.x, s.y) };
  });
  const readShadows = (): void => {
    for (const s of shadows) s.image.visible = island.stateOf(s.parcel) !== 'defrichee';
  };
  readShadows();

  // --- Repères des parcelles spéciales (cadenas, ruine) : peu nombreux. ---
  const markers = layout.parcels.flatMap((p, index) => {
    if (p.speciale !== 'gisement' && p.speciale !== 'ruine' && p.epave === undefined) return [];
    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    const x = (ox + p.x * t + t / 2) * TILE_SIZE;
    const y = (oy + p.y * t + t / 2) * TILE_SIZE;
    // Décalé sous l'icône d'indice d'une parcelle repérée.
    sprite.position.set(isoX(x, y), isoY(x, y) + iconSize * 0.8);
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
      let tex = icons.get(text);
      if (tex === undefined) {
        tex = sprites.symbol(text) ?? iconTexture(renderer, text);
        icons.set(text, tex);
      }
      m.sprite.texture = tex;
      m.sprite.scale.set(iconSize / Math.max(tex.width, tex.height));
    }
  };
  readMarkers();

  // --- Fumée : signale un repère pas encore visité, même sous le brouillard. ---
  const smokes = (data.map ? [] : (data.reperes ?? [])).filter((r) => r.fumee).map((r) => {
    const x = (ox + r.parcelle[0] * t + t / 2) * TILE_SIZE;
    const y = (oy + r.parcelle[1] * t + t / 2) * TILE_SIZE;
    const column = new Container();
    column.position.set(isoX(x, y), isoY(x, y) - TILE_SIZE);
    const puffs = Array.from({ length: PUFFS }, () => column.addChild(new Graphics().circle(0, 0, TILE_SIZE).fill(0x6b6b70)));
    fog.addChild(column);
    return { id: r.id, column, puffs };
  });
  const rise = (): void => {
    const now = performance.now();
    for (const s of smokes) {
      s.column.visible = !world.reperes?.[s.id];
      if (!s.column.visible) continue;
      for (let k = 0; k < s.puffs.length; k += 1) {
        const f = (now / PUFF_MS + k / PUFFS) % 1;
        const puff = s.puffs[k]!;
        puff.position.set(f * TILE_SIZE * 1.5, -f * TILE_SIZE * 5);
        puff.scale.set(0.35 + f);
        puff.alpha = 0.8 * (1 - f);
      }
    }
  };

  // --- États et culling. ---
  const states: ParcelState[] = parcels.map((f) => island.stateOf(f.index));
  const onScreen: boolean[] = parcels.map(() => true);
  /** Parcelles en cours de disparition : instant du début. */
  const fading = new Map<number, number>();
  const show = (k: number): void => {
    const f = parcels[k]!;
    const state = states[k];
    f.veil.visible = onScreen[k]! && (state !== 'defrichee' || fading.has(k));
    const group = state === 'cachee' ? hiddenVeils : spottedVeils;
    if (f.veil.parent !== group) group.addChild(f.veil);
    // En fondu, l'alpha est conduit par `sync`.
    if (!fading.has(k)) f.veil.alpha = 1;
    if (f.icon) f.icon.visible = onScreen[k]! && state === 'reperee';
  };
  const readStates = (): void => {
    for (let k = 0; k < parcels.length; k += 1) {
      const s = island.stateOf(parcels[k]!.index);
      if (s === states[k]) continue;
      if (s === 'defrichee') fading.set(k, performance.now());
      else fading.delete(k);
      states[k] = s;
      show(k);
    }
  };
  for (let k = 0; k < parcels.length; k += 1) show(k);
  let lastRevision = world.revision;

  return {
    sea,
    fog,
    setView(minX, minY, maxX, maxY): void {
      for (let k = 0; k < parcels.length; k += 1) {
        const f = parcels[k]!;
        const visible = f.maxX >= minX && f.minX <= maxX && f.maxY >= minY && f.minY <= maxY;
        if (visible === onScreen[k]) continue;
        onScreen[k] = visible;
        show(k);
      }
    },
    sync(): void {
      rise();
      if (fading.size > 0) {
        const now = performance.now();
        for (const [k, start] of fading) {
          const left = 1 - (now - start) / FADE_MS;
          if (left > 0) parcels[k]!.veil.alpha = left;
          else {
            fading.delete(k);
            show(k);
          }
        }
      }
      // Une recherche s'achève pendant `step`, sans changer `revision`.
      if (world.revision === lastRevision && world.research.done.length === researched) return;
      lastRevision = world.revision;
      readStates();
      readMarkers();
      readShadows();
    },
    destroy(): void {
      sea.destroy({ children: true });
      fog.destroy({ children: true });
      spottedFilter.destroy();
      fogTex.destroy(true);
      deep.destroy(true);
      shallow.destroy(true);
      for (const tex of icons.values()) tex.destroy(true);
      icons.clear();
    },
  };
}
