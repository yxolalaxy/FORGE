/**
 * Domaine rendu : sol et décor d'une grande carte, par blocs de CHUNK × CHUNK
 * cases créés quand ils entrent à l'écran et détruits quand ils en sortent.
 * - sol particulier (eau, terre, minerai) dans `ground` ;
 * - décor et arbres des forêts dans `objects` (couche triée en profondeur).
 * Une case occupée ou nettoyée masque son décor (relu quand `revision` change).
 * Île : rien n'est créé en mer ni sous une parcelle cachée (brouillard opaque,
 * ./island.ts) ; les blocs sont refaits quand l'état d'une parcelle change.
 */
import { Container, Graphics, Text, type Sprite, type Texture } from 'pixi.js';
import {
  DEPOSIT_NONE,
  NATURE_BOULDER,
  NATURE_BUSH,
  NATURE_FLOWERS,
  NATURE_NONE,
  NATURE_OBSTACLE,
  NATURE_ROCKS,
  NATURE_STUMP,
  NATURE_TREE,
  NATURE_WATER,
  TILE_EMPTY,
  TILE_SIZE,
  type GameData,
  type IslandQuery,
  type ParcelState,
  type PlacedRepere,
  type PlacedWreck,
  type TerrainQuery,
  type WorldState,
  reachedEra,
} from '../core/types';
import { fitFootprint } from '../assets/forgeAssets';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import { TILE_BLEED } from './isoPattern';
import { type SpriteLooks, type SpriteName, type SpriteSet } from './sprites';
import { decorKey, dirtStoneKey, edgeMatter, FOAM_KEYS, grassKey, isStoneTile, lilyKey, riverTile, shoreKey, transitionKey } from './terrainLook';

const CHUNK = 16;
/** Débord des objets hauts autour de leur case (px monde). */
const MARGIN = 3 * TILE_SIZE;
const GRID_LINE_COLOR = 0x000000;
const GRID_LINE_ALPHA = 0.08;

/** Un obstacle se distingue du décor libre : plus gros, sur une case marquée. */
const OBSTACLE_SCALE = 1.25;
const OBSTACLE_MARK_COLOR = 0x3a2a1a;
const OBSTACLE_MARK_ALPHA = 0.35;

const WRECK_SIDE_COLOR = 0x4a3020;
const WRECK_DECK_COLOR = 0x8a5a36;

const NATURE_SPRITES: Readonly<Record<number, SpriteName>> = {
  [NATURE_BUSH]: 'nature/bush',
  [NATURE_FLOWERS]: 'nature/flowers',
  [NATURE_ROCKS]: 'nature/rocks_small',
  [NATURE_STUMP]: 'nature/stump',
  [NATURE_TREE]: 'nature/tree_leafy',
  [NATURE_BOULDER]: 'nature/boulder',
};

/** Image du pack ramenée dans l'emprise w × h d'origine (x, y). */
function packImage(sprites: SpriteSet, key: SpriteName, x: number, y: number, w: number, h: number): Sprite {
  const image = sprites.make(key);
  const at = fitFootprint(w, h, sprites.footprint(key));
  const px = (x + w) * TILE_SIZE;
  const py = (y + h) * TILE_SIZE;
  image.scale.set(image.scale.x * at.scale, image.scale.y * at.scale);
  image.position.set(isoX(px, py) + at.dx, isoY(px, py) + at.dy);
  return image;
}

/** Épave sans image : coque en volume sur son emprise, mât et symbole. */
function wreckShape(wreck: Readonly<PlacedWreck>): Container {
  const s = TILE_SIZE;
  const [w, h] = wreck.def.taille;
  const inset = 0.25;
  const x0 = (wreck.x + inset) * s;
  const y0 = (wreck.y + inset) * s;
  const x1 = (wreck.x + w - inset) * s;
  const y1 = (wreck.y + h - inset) * s;
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const rise = s / 2;
  // Proue et poupe en pointe sur le grand axe.
  const outline: Array<[number, number]> = [[x0, ym], [x0 + s / 2, y0], [x1 - s / 2, y0], [x1, ym], [x1 - s / 2, y1], [x0 + s / 2, y1]];
  const at = (lift: number): number[] => outline.flatMap(([x, y]) => [isoX(x, y), isoY(x, y) - lift]);
  const cx = isoX(xm, ym);
  const cy = isoY(xm, ym) - rise;
  const hull = new Graphics()
    .poly(at(0))
    .fill(WRECK_SIDE_COLOR)
    .poly(at(rise))
    .fill(WRECK_DECK_COLOR)
    .stroke({ width: 2, color: WRECK_SIDE_COLOR })
    .rect(cx - 2, cy - 2 * s, 4, 2 * s)
    .fill(WRECK_SIDE_COLOR);
  const icon = new Text({ text: wreck.def.icone, style: { fontSize: s, fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' } });
  icon.anchor.set(0.5);
  icon.position.set(cx, cy - 2 * s);
  const out = new Container();
  out.addChild(hull, icon);
  out.zIndex = wreck.x + wreck.y + w + h;
  return out;
}

const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

const emoji = (text: string, size: number, x: number, y: number): Text => {
  const t = new Text({ text, style: { fontSize: size, fontFamily: EMOJI_FONT } });
  t.anchor.set(0.5);
  t.position.set(x, y);
  return t;
};

/** Longueur des moignons d'un pont fermé, en cases à chaque bout. */
const STUMP_LENGTH = 2;

/** Vrai si la case est un bout (moignon) d'un pont encore fermé. */
function isStump(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  for (const b of data.island?.ponts ?? []) {
    if (x < b.x[0] || x > b.x[1] || y < b.y[0] || y > b.y[1] || world.ponts?.[`${b.de}-${b.vers}`] === 1) continue;
    const vertical = b.y[1] - b.y[0] > b.x[1] - b.x[0];
    const from = vertical ? y - b.y[0] : x - b.x[0];
    const to = vertical ? b.y[1] - y : b.x[1] - x;
    if (Math.min(from, to) < STUMP_LENGTH) return true;
  }
  return false;
}

/** Tablier du pont réparé : planches à plat sur la case. */
function deck(x: number, y: number): Graphics {
  const s = TILE_SIZE;
  const g = new Graphics();
  const strip = (from: number, to: number): number[] =>
    [[from, 0], [to, 0], [to, 1], [from, 1]].flatMap(([u, v]) => [isoX((x + u!) * s, (y + v!) * s), isoY((x + u!) * s, (y + v!) * s)]);
  g.poly(strip(0, 1)).fill(WRECK_DECK_COLOR);
  for (let k = 1; k < 4; k += 1) g.poly(strip(k / 4, k / 4 + 0.04)).fill(WRECK_SIDE_COLOR);
  return g;
}

/**
 * Repère : image du pack, sinon bloc de couleur et symbole ; puis le PNJ et le
 * « ! » avant la visite.
 */
function repereShape(
  repere: Readonly<PlacedRepere>,
  sprites: SpriteSet,
  looks: Readonly<SpriteLooks>,
  visited: boolean,
  era: number,
  away = false,
): Container {
  const s = TILE_SIZE;
  const { bloc: base, pnj } = repere.def;
  const gone = away ? repere.def.absent : undefined;
  const staged = base.stades?.[Math.min(era, base.stades.length - 1)] ?? base;
  const bloc = gone ?? staged;
  const [w, h] = base.taille;
  const inset = 0.15;
  const x0 = (repere.x + inset) * s;
  const y0 = (repere.y + inset) * s;
  const x1 = (repere.x + w - inset) * s;
  const y1 = (repere.y + h - inset) * s;
  const rise = s * 0.8;
  const corners: Array<[number, number]> = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const at = (lift: number): number[] => corners.flatMap(([x, y]) => [isoX(x, y), isoY(x, y) - lift]);
  const color = parseColor(bloc.couleur, WRECK_DECK_COLOR);
  const cx = isoX((x0 + x1) / 2, (y0 + y1) / 2);
  let cy = isoY((x0 + x1) / 2, (y0 + y1) / 2) - rise;
  const walls = new Graphics()
    .poly([isoX(x0, y1), isoY(x0, y1), isoX(x1, y1), isoY(x1, y1), isoX(x1, y0), isoY(x1, y0), isoX(x1, y0), isoY(x1, y0) - rise, isoX(x1, y1), isoY(x1, y1) - rise, isoX(x0, y1), isoY(x0, y1) - rise])
    .fill(WRECK_SIDE_COLOR)
    .poly(at(rise))
    .fill(color)
    .stroke({ width: 2, color: WRECK_SIDE_COLOR });
  const out = new Container();
  // Marchand parti : pas d'image de tente vide, le volume reste.
  const key = gone ? undefined : looks.blocks[staged.sprite];
  if (sprites.has(key)) {
    const image = packImage(sprites, key, repere.x, repere.y, w, h);
    out.addChild(image);
    // Le « ! » passe au-dessus du toit.
    cy = image.y - image.height * image.anchor.y + 1.5 * s;
  } else out.addChild(walls, emoji(bloc.icone, s, cx, cy - s / 2));
  if (pnj && !(away && repere.def.absent)) {
    const who = looks.pnj[pnj.sprite];
    if (sprites.has(who)) {
      const image = sprites.make(who);
      // Les pieds de l'image sont une demi-case au-dessus de son ancre.
      image.position.set(isoX(x1, y1), isoY(x1, y1) + s / 6);
      out.addChild(image);
    } else out.addChild(emoji(pnj.icone, s * 0.7, isoX(x1, y1), isoY(x1, y1) - s / 3));
  }
  if (!visited) {
    const badge = new Graphics().circle(cx, cy - 2 * s, s * 0.45).fill(0xffd54a).stroke({ width: 2, color: WRECK_SIDE_COLOR });
    const mark = emoji('!', s * 0.7, cx, cy - 2 * s);
    mark.style.fontWeight = '900';
    out.addChild(badge, mark);
  }
  out.zIndex = repere.x + repere.y + w + h;
  return out;
}

interface Decor {
  sprite: Container;
  x: number;
  y: number;
  nature: boolean;
}

interface Chunk {
  ground: Container;
  decor: Decor[];
  /** Écume animée de ce bloc. */
  foam: Sprite[];
}

/** Durée d'une image d'écume. */
const FOAM_FRAME_MS = 260;

export interface SceneryView {
  readonly ground: Container;
  /** Rectangle visible en pixels écran monde (projetés). */
  setView(minX: number, minY: number, maxX: number, maxY: number): void;
  sync(): void;
  /** Anime l'écume des côtes (horloge en ms). */
  animate(now: number): void;
  destroy(): void;
}

export function createSceneryView(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  terrain: TerrainQuery,
  sprites: SpriteSet,
  looks: Readonly<SpriteLooks>,
  objects: Container,
  island: IslandQuery | null = null,
): SceneryView {
  const { width, height } = world.grid;
  /** États des parcelles lus à la dernière construction des blocs. */
  const parcelStates: ParcelState[] = island ? island.layout.parcels.map((_, i) => island.stateOf(i)) : [];
  /** Case sans rien à dessiner : mer, ou parcelle cachée sous le brouillard opaque. */
  const skipped = (x: number, y: number): boolean => {
    if (!island) return false;
    // Un pont (ouvert, ou ses moignons) se dessine même sur la mer.
    if (island.bridgeAt(x, y) || isStump(world, data, x, y)) return false;
    const p = island.parcelAt(x, y);
    if (p >= 0 && island.layout.parcels[p]!.mer) return !terrain.objectAt?.(x, y);
    // Carte Tiled : hors zone, la mer ; le large est le fond, le reste se dessine.
    if (p < 0 && island.layout.zones !== undefined) {
      const ground = terrain.groundAt?.(x, y) ?? null;
      return (ground === null || ground === 'tiles/water_deep') && !terrain.objectAt?.(x, y);
    }
    return p < 0 || parcelStates[p] === 'cachee';
  };
  const ground = new Container();
  const chunks = new Map<number, Chunk>();
  const chunkCols = Math.ceil(width / CHUNK);
  let lastRevision = world.revision;
  let visits = Object.keys(world.reperes ?? {}).length;
  let era = island ? reachedEra(world, data) : 0;
  const finished = (): number => Object.values(world.projets ?? {}).filter((p) => p.termine).length + Object.keys(world.ponts ?? {}).length;
  let bridges = finished();
  /** Marchand parti, cases épuisées : les blocs sont refaits. */
  const misc = (): string => `${world.marchand?.present}|${world.epuisees ?? 0}`;
  let extra = misc();

  /** Images de chaque indice de gisement ; sans entrée : terre teintée. */
  const deposits = world.depositResources.map((id) => {
    const look = looks.resources[id];
    if (look) return { ground: look.ground, object: look.object, tint: 0xffffff };
    const def = data.resources.find((r) => r.id === id);
    return { ground: 'tiles/dirt', object: undefined, tint: parseColor(def?.color, 0xffffff) };
  });

  /** Eau brute : mer, rivière ou lac. */
  const rawWet = (x: number, y: number): boolean => {
    if (island) {
      const p = island.parcelAt(x, y);
      if (p < 0 || island.layout.parcels[p]!.mer) return true;
    } else if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return terrain.natureAt(x, y) === NATURE_WATER;
  };

  /** Case de rivière étroite dessinée par une image du pack (droite ou coude), sinon `null`. */
  const riverAt = (x: number, y: number): ReturnType<typeof riverTile> => {
    if (!island || terrain.natureAt(x, y) !== NATURE_WATER || terrain.groundAt?.(x, y) !== 'tiles/water_shallow') return null;
    const p = island.parcelAt(x, y);
    if (p < 0 || island.layout.parcels[p]!.mer || island.bridgeAt(x, y) || isStump(world, data, x, y)) return null;
    const river = riverTile((dx, dy) => rawWet(x + dx, y + dy));
    return river !== null && sprites.has(river.key) ? river : null;
  };

  /** Eau pour les rivages : une rivière dessinée porte déjà ses berges. */
  const wet = (x: number, y: number): boolean => rawWet(x, y) && riverAt(x, y) === null;

  const hidden = (d: Decor): boolean =>
    (world.tiles[d.y * width + d.x] ?? TILE_EMPTY) !== TILE_EMPTY ||
    (d.nature && terrain.natureAt(d.x, d.y) === NATURE_NONE);

  const groundSprite = (parent: Container, name: SpriteName, x: number, y: number): Sprite => {
    const s = sprites.make(name);
    // Les tuiles de la série 2 (136 px de large) portent déjà leur débord.
    if (s.texture.width < 130) s.scale.set(s.scale.x * TILE_BLEED, s.scale.y * TILE_BLEED);
    s.position.set(isoX((x + 1) * TILE_SIZE, (y + 1) * TILE_SIZE), isoY((x + 1) * TILE_SIZE, (y + 1) * TILE_SIZE));
    parent.addChild(s);
    return s;
  };

  const build = (cx: number, cy: number): Chunk => {
    const chunk: Chunk = { ground: new Container(), decor: [], foam: [] };
    const water: Array<{ sprite: Sprite; x: number; y: number }> = [];
    const x0 = cx * CHUNK;
    const y0 = cy * CHUNK;
    const x1 = Math.min(width, x0 + CHUNK);
    const y1 = Math.min(height, y0 + CHUNK);
    let drawn = false;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        if (skipped(x, y)) continue;
        drawn = true;
        const deposit = terrain.depositAt(x, y);
        const nature = terrain.natureAt(x, y);
        let name: SpriteName | undefined;
        // Carte Tiled : le sol de la case vient de la carte.
        const soil = terrain.groundAt?.(x, y) ?? null;
        const grassy = soil === null || soil === 'tiles/grass' || soil === 'tiles/grass_2';
        if (soil !== null && nature !== NATURE_WATER) groundSprite(chunk.ground, soil === 'tiles/grass' ? grassKey(x, y) : soil, x, y);
        if (soil === 'tiles/dirt' && deposit === DEPOSIT_NONE && nature !== NATURE_WATER) {
          const stone = dirtStoneKey((dx, dy) => isStoneTile(terrain.groundAt?.(x + dx, y + dy) ?? null));
          if (stone !== null && sprites.has(stone)) groundSprite(chunk.ground, stone, x, y);
        }
        if (grassy && deposit === DEPOSIT_NONE && nature !== NATURE_WATER && !island?.bridgeAt(x, y)) {
          const shore = shoreKey((dx, dy) => wet(x + dx, y + dy));
          if (shore !== null) groundSprite(chunk.ground, shore, x, y);
          else if (soil === 'tiles/grass') {
            const edge = transitionKey((dx, dy) => edgeMatter(terrain.groundAt?.(x + dx, y + dy) ?? null));
            if (edge !== null && sprites.has(edge)) groundSprite(chunk.ground, edge, x, y);
          }
          if (soil === 'tiles/grass' && nature === NATURE_NONE && !island?.geyserAt(x, y)) {
            const key = decorKey(x, y, shore !== null);
            if (key !== null && sprites.has(key)) name = key;
          }
        }
        if (deposit !== DEPOSIT_NONE) {
          const look = deposits[deposit - 1];
          if (sprites.has(look?.ground)) groundSprite(chunk.ground, look.ground, x, y).tint = look.tint;
          if (sprites.has(look?.object)) name = look.object;
        }
        if (island?.geyserAt(x, y)) {
          const key = looks.blocks.geyser;
          if (sprites.has(key)) chunk.ground.addChild(packImage(sprites, key, x, y, 1, 1));
        }
        if (nature === NATURE_WATER) {
          const river = riverAt(x, y);
          const base = groundSprite(chunk.ground, river?.key ?? soil ?? 'tiles/water_shallow', x, y);
          if (river?.flip) base.scale.x = -base.scale.x;
          water.push({ sprite: base, x, y });
          // Écume : eau peu profonde qui touche la terre, une case sur deux.
          if (river === null && soil === 'tiles/water_shallow' && !island?.bridgeAt(x, y) && sprites.has(FOAM_KEYS[0]) && (x * 7 + y * 13) % 2 === 0 && [[0, -1], [-1, 0], [1, 0], [0, 1]].some(([dx, dy]) => !rawWet(x + dx!, y + dy!))) {
            const foam = groundSprite(chunk.ground, FOAM_KEYS[0]!, x, y);
            foam.anchor.set(0.5, 33 / 34);
            chunk.foam.push(foam);
          }
          const lily = soil === 'tiles/water_shallow' ? lilyKey(x, y) : null;
          if (lily !== null && sprites.has(lily) && !island?.bridgeAt(x, y)) {
            const pad = groundSprite(chunk.ground, lily, x, y);
            pad.scale.set(pad.scale.x * 0.6, pad.scale.y * 0.6);
            pad.position.y -= TILE_SIZE / 4;
            water.push({ sprite: pad, x, y });
          }
          // Tablier d'un pont ouvert, ou moignon d'un pont fermé : par-dessus l'eau.
          if (island?.bridgeAt(x, y) || isStump(world, data, x, y)) chunk.ground.addChild(deck(x, y));
          continue;
        }
        if (island?.bridgeAt(x, y)) chunk.ground.addChild(deck(x, y));
        const prop = nature === NATURE_OBSTACLE ? (terrain.objectAt?.(x, y) ?? undefined) : undefined;
        // Récif : en pleine eau, sans la marque d'obstacle.
        if (prop !== undefined && sprites.has(prop)) name = prop;
        else if (nature === NATURE_OBSTACLE) {
          const wreck = island?.wreckAt(x, y) ?? null;
          const repere = island?.repereAt(x, y) ?? null;
          if (wreck !== null || repere !== null) name = undefined;
          // Pont cassé : l'eau reste visible sous ses débris.
          if (repere?.def.repare) water.push({ sprite: groundSprite(chunk.ground, 'tiles/water_shallow', x, y), x, y });
          if (repere !== null && x === repere.x && y === repere.y) {
            const shape = repereShape(repere, sprites, looks, Boolean(world.reperes?.[repere.def.id]), era, world.marchand?.present === false);
            const decor: Decor = { sprite: shape, x, y, nature: true };
            shape.visible = !hidden(decor);
            objects.addChild(shape);
            chunk.decor.push(decor);
          }
          if (wreck !== null && x === wreck.x && y === wreck.y) {
            const key = looks.wrecks[wreck.def.id];
            let hull: Container;
            if (sprites.has(key)) {
              const [w, h] = wreck.def.taille;
              hull = packImage(sprites, key, x, y, w, h);
              hull.zIndex = x + y + w + h;
            } else hull = wreckShape(wreck);
            const decor: Decor = { sprite: hull, x, y, nature: true };
            hull.visible = !hidden(decor);
            objects.addChild(hull);
            chunk.decor.push(decor);
          }
          const image = wreck === null && repere === null ? data.island?.obstacles[island?.obstacleAt(x, y) ?? '']?.image : undefined;
          if (image && sprites.has(`nature/${image}`)) name = `nature/${image}`;
          if (island?.hillAt(x, y)) name = 'nature/boulder';
          const s = TILE_SIZE;
          const mark = new Graphics()
            .poly([
              isoX(x * s, y * s), isoY(x * s, y * s),
              isoX((x + 1) * s, y * s), isoY((x + 1) * s, y * s),
              isoX((x + 1) * s, (y + 1) * s), isoY((x + 1) * s, (y + 1) * s),
              isoX(x * s, (y + 1) * s), isoY(x * s, (y + 1) * s),
            ])
            .fill({ color: OBSTACLE_MARK_COLOR, alpha: OBSTACLE_MARK_ALPHA });
          chunk.ground.addChild(mark);
          chunk.decor.push({ sprite: mark, x, y, nature: true });
        } else if (nature !== NATURE_NONE) name = NATURE_SPRITES[nature];
        if (!name) continue;
        const sprite = sprites.make(name);
        const px = (x + 1) * TILE_SIZE;
        const py = (y + 1) * TILE_SIZE;
        sprite.position.set(isoX(px, py), isoY(px, py));
        sprite.zIndex = x + y + 2;
        if (nature === NATURE_OBSTACLE) sprite.scale.set(sprite.scale.x * OBSTACLE_SCALE, sprite.scale.y * OBSTACLE_SCALE);
        const decor: Decor = { sprite, x, y, nature: nature !== NATURE_NONE };
        sprite.visible = !hidden(decor);
        objects.addChild(sprite);
        chunk.decor.push(decor);
      }
    }
    if (!drawn) {
      ground.addChild(chunk.ground);
      return chunk;
    }
    // Lignes de la grille du bloc.
    const lines = new Graphics();
    for (let x = x0; x <= x1; x += 1) {
      lines.moveTo(isoX(x * TILE_SIZE, y0 * TILE_SIZE), isoY(x * TILE_SIZE, y0 * TILE_SIZE));
      lines.lineTo(isoX(x * TILE_SIZE, y1 * TILE_SIZE), isoY(x * TILE_SIZE, y1 * TILE_SIZE));
    }
    for (let y = y0; y <= y1; y += 1) {
      lines.moveTo(isoX(x0 * TILE_SIZE, y * TILE_SIZE), isoY(x0 * TILE_SIZE, y * TILE_SIZE));
      lines.lineTo(isoX(x1 * TILE_SIZE, y * TILE_SIZE), isoY(x1 * TILE_SIZE, y * TILE_SIZE));
    }
    lines.stroke({ width: 1, pixelLine: true, color: GRID_LINE_COLOR, alpha: GRID_LINE_ALPHA });
    chunk.ground.addChild(lines);
    // L'eau retirée disparaît : mémorisée comme un décor.
    for (const w of water) chunk.decor.push({ sprite: w.sprite, x: w.x, y: w.y, nature: true });
    ground.addChild(chunk.ground);
    return chunk;
  };

  const foamFrames = FOAM_KEYS.filter((k) => sprites.has(k)).map((k) => sprites.texture(k));
  let foamFrame = -1;
  const animate = (now: number): void => {
    if (foamFrames.length === 0) return;
    const frame = Math.floor(now / FOAM_FRAME_MS) % foamFrames.length;
    if (frame === foamFrame) return;
    foamFrame = frame;
    for (const chunk of chunks.values()) {
      for (let i = 0; i < chunk.foam.length; i += 1) (chunk.foam[i] as Sprite).texture = foamFrames[(frame + i) % foamFrames.length] as Texture;
    }
  };

  const drop = (chunk: Chunk): void => {
    for (const d of chunk.decor) d.sprite.destroy({ children: true });
    chunk.ground.destroy({ children: true });
  };

  let view: readonly [number, number, number, number] | null = null;
  const setView = (minX: number, minY: number, maxX: number, maxY: number): void => {
    view = [minX, minY, maxX, maxY];
    // Cases couvertes par les quatre coins de l'écran (grille = losange).
    const gx = (px: number, py: number): number => Math.floor((py + px / 2) / TILE_SIZE);
    const gy = (px: number, py: number): number => Math.floor((py - px / 2) / TILE_SIZE);
    const lx = minX - MARGIN;
    const rx = maxX + MARGIN;
    const ty = minY - MARGIN;
    const by = maxY + MARGIN;
    const cMinX = Math.max(0, Math.floor(gx(lx, ty) / CHUNK));
    const cMaxX = Math.min(chunkCols - 1, Math.floor(gx(rx, by) / CHUNK));
    const cMinY = Math.max(0, Math.floor(gy(rx, ty) / CHUNK));
    const cMaxY = Math.min(Math.ceil(height / CHUNK) - 1, Math.floor(gy(lx, by) / CHUNK));
    const wanted = new Set<number>();
    const side = CHUNK * TILE_SIZE;
    for (let cy = cMinY; cy <= cMaxY; cy += 1) {
      for (let cx = cMinX; cx <= cMaxX; cx += 1) {
        const x = cx * side;
        const y = cy * side;
        if (x - y - side > rx || x + side - y < lx) continue;
        if ((x + y) / 2 > by || (x + y) / 2 + side < ty) continue;
        const key = cy * chunkCols + cx;
        wanted.add(key);
        if (!chunks.has(key)) chunks.set(key, build(cx, cy));
      }
    }
    for (const [key, chunk] of chunks) {
      if (wanted.has(key)) continue;
      drop(chunk);
      chunks.delete(key);
    }
  };

  const sync = (): void => {
    if (world.revision === lastRevision) return;
    lastRevision = world.revision;
    // Une parcelle sort du brouillard (ou y entre) : blocs refaits.
    const seen = Object.keys(world.reperes ?? {}).length;
    let changed = seen !== visits;
    visits = seen;
    const reached = island ? reachedEra(world, data) : 0;
    changed ||= reached !== era;
    era = reached;
    const built = finished();
    changed ||= built !== bridges;
    bridges = built;
    const now = misc();
    changed ||= now !== extra;
    extra = now;
    for (let i = 0; i < parcelStates.length; i += 1) {
      const state = island!.stateOf(i);
      if (state === parcelStates[i]) continue;
      parcelStates[i] = state;
      changed = true;
    }
    if (changed) {
      for (const chunk of chunks.values()) drop(chunk);
      chunks.clear();
      if (view) setView(...view);
      return;
    }
    for (const chunk of chunks.values()) {
      for (const d of chunk.decor) {
        // L'eau reste sous un objet posé : seule sa disparition compte.
        d.sprite.visible = !hidden(d);
      }
    }
  };

  return {
    ground,
    setView,
    sync,
    animate,
    destroy(): void {
      for (const chunk of chunks.values()) drop(chunk);
      chunks.clear();
      ground.destroy({ children: true });
    },
  };
}
