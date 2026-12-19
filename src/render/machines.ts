/**
 * Domaine rendu : machines posées. Une vue par MachineState.id dans la couche
 * des objets : image (repos / marche) ou cube de couleur sans image, flèche de
 * sortie au sol et jauges de tampon.
 * - `syncStructure()` : seulement si `world.revision` a changé ;
 * - `update()` : à chaque image, ne touche un objet Pixi que si sa valeur change.
 *
 * Lit `world` et `data`, ne les écrit jamais.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { capacityOf, portOffset, TILE_SIZE, type GameData, type MachineState, type WorldState } from '../core/types';
import { fitFootprint } from '../assets/forgeAssets';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import { fxKeys, type SpriteLooks, type SpriteName, type SpriteSet } from './sprites';
import { drawCube } from './tiles';

/** Corps d'une machine dont la définition (ou la couleur) manque. */
export const MACHINE_FALLBACK_COLOR = 0xc9c2b0;
const ARROW_COLOR = 0xffd54a;
const GAUGE_BACK_COLOR = 0x14161b;
const GAUGE_FILL_COLOR = 0x5fd068;
/** Tampon plein : couleur distincte (production arrêtée). */
const GAUGE_FULL_COLOR = 0xf2b134;
const INPUT_FILL_COLOR = 0x5aa9e6;
/** Durée d'une image d'animation (fumée, étincelles). */
const FX_FRAME_MS = 110;
const GAUGE_W = 24;
const GAUGE_H = 4;

interface MachineView {
  readonly root: Container;
  readonly image: Sprite | null;
  readonly output: Sprite | null;
  readonly input: Sprite | null;
  running: boolean;
  /** Fumée, étincelles ou poussière d'une machine en marche. */
  fx: Sprite | null;
  fxFrames: readonly Texture[];
  level: number;
  dir: number;
  recipe: string | null;
  shownTotal: number;
  shownInput: number;
}

/** Image ramenée dans l'emprise de la machine, posée sur son coin sud. */
function fit(sprite: Sprite, size: number, footprint: readonly [number, number]): void {
  const at = fitFootprint(size, size, footprint);
  sprite.scale.set(sprite.scale.x * at.scale);
  sprite.position.set(at.dx, size * TILE_SIZE + at.dy);
}

/**
 * Flèche au sol pointant vers `dir`, sur la case (cx, cy) de l'emprise ;
 * `tip` et `base` : distances au centre de la case le long de `dir`, en cases.
 */
function arrow(cx: number, cy: number, dir: number, tip: number, base: number, color: number): Graphics {
  const ox = isoX(cx * TILE_SIZE, cy * TILE_SIZE);
  const oy = isoY(cx * TILE_SIZE, cy * TILE_SIZE) + TILE_SIZE / 2;
  const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir] as [number, number];
  const ax = isoX(dx, dy);
  const ay = isoY(dx, dy);
  const t = TILE_SIZE * tip;
  const b = TILE_SIZE * base;
  const side = TILE_SIZE * 0.16;
  return new Graphics()
    .poly([
      ox + ax * t, oy + ay * t,
      ox + ax * b - ay * side * 2, oy + ay * b + (ax * side) / 2,
      ox + ax * b + ay * side * 2, oy + ay * b - (ax * side) / 2,
    ])
    .fill(color)
    .stroke({ width: 1, color: GAUGE_BACK_COLOR });
}

/** Pastille « couleur + emoji » d'un objet, dessinée une fois puis partagée. */
const icons = new Map<string, Texture>();
function iconTexture(color: string, emoji: string): Texture {
  const key = `${color}${emoji}`;
  let texture = icons.get(key);
  if (texture === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#14161b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(32, 32, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '36px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 32, 35);
    icons.set(key, (texture = Texture.from(canvas)));
  }
  return texture;
}

export interface MachinesView {
  syncStructure(): void;
  update(): void;
  destroy(): void;
}

export function createMachinesView(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  sprites: SpriteSet,
  looks: Readonly<SpriteLooks>,
  objects: Container,
): MachinesView {
  const views = new Map<number, MachineView>();
  let lastRevision = -1;

  const imagesOf = (machine: string): readonly [SpriteName, SpriteName] | undefined => {
    const [idle, running] = looks.machines[machine] ?? [];
    return sprites.has(idle) && sprites.has(running) ? [idle, running] : undefined;
  };

  const gauge = (root: Container, y: number, color: number): Sprite => {
    const back = new Sprite(Texture.WHITE);
    back.tint = GAUGE_BACK_COLOR;
    back.position.set(-GAUGE_W / 2, y);
    back.width = GAUGE_W;
    back.height = GAUGE_H;
    const fill = new Sprite(Texture.WHITE);
    fill.tint = color;
    fill.position.set(-GAUGE_W / 2, y);
    fill.width = 0;
    fill.height = GAUGE_H;
    root.addChild(back, fill);
    return fill;
  };

  const create = (m: Readonly<MachineState>): MachineView => {
    const def = data.machines.find((d) => d.id === m.machine);
    // Origine de la vue : coin nord de la case.
    const size = m.size ?? 1;
    const root = new Container();
    root.position.set(isoX(m.x * TILE_SIZE, m.y * TILE_SIZE), isoY(m.x * TILE_SIZE, m.y * TILE_SIZE));
    root.zIndex = m.x + m.y + 2 * size;
    /** Coin nord du centre de l'emprise, relatif à la racine (ordonnée). */
    const middle = ((size - 1) * TILE_SIZE) / 2;

    let image: Sprite | null = null;
    const look = imagesOf(m.machine);
    if (look) {
      image = sprites.make(look[0]);
      fit(image, size, sprites.footprint(look[0]));
      root.addChild(image);
    } else {
      const cube = drawCube(new Graphics(), parseColor(def?.color, MACHINE_FALLBACK_COLOR), 22 / size);
      cube.scale.set(size);
      root.addChild(cube);
    }

    let output: Sprite | null = null;
    let input: Sprite | null = null;
    // Labo, comptoir (F2.1) et générateur (F2.2) : ni côté de sortie, ni tampon de sortie.
    if (def?.renewable) {
      // Source renouvelable : ni combustible, ni jauge.
    } else if (def?.kind === 'generator') {
      input = gauge(root, middle - TILE_SIZE / 2 + GAUGE_H + 1, INPUT_FILL_COLOR); // combustible en réserve
    } else if (def?.kind !== 'lab' && def?.kind !== 'seller') {
      // Flèche au sol, sur le bord de sortie (N, E, S, O) de la case de sortie.
      const [px, py] = portOffset(size, m.dir);
      root.addChild(arrow(px, py, m.dir, 0.62, 0.38, ARROW_COLOR));
      output = gauge(root, middle - TILE_SIZE / 2, GAUGE_FILL_COLOR);
      // Face d'entrée (à l'arrière) : une flèche bleue entrante par case.
      if (def?.kind === 'crafter' || def?.kind === 'storage') {
        const last = size - 1;
        for (let k = 0; k < size; k += 1) {
          const bx = m.dir === 1 ? 0 : m.dir === 3 ? last : k;
          const by = m.dir === 2 ? 0 : m.dir === 0 ? last : k;
          root.addChild(arrow(bx, by, m.dir, -0.38, -0.66, INPUT_FILL_COLOR));
        }
      }
      if (def?.kind === 'crafter') input = gauge(root, middle - TILE_SIZE / 2 + GAUGE_H + 1, INPUT_FILL_COLOR);
    }
    // F2.3 : une pastille par niveau au-dessus du premier.
    const level = m.level ?? 1;
    for (let i = 1; i < Math.min(level, 6); i += 1) {
      root.addChild(
        new Graphics().rect((i - 1) * 9 - (Math.min(level, 6) - 1) * 4.5, middle - TILE_SIZE / 2 - 9, 7, 7).fill(ARROW_COLOR).stroke({ width: 1, color: GAUGE_BACK_COLOR }),
      );
    }
    // Icône de la recette : sortie principale, assez grande pour se lire de loin.
    const made = data.recipes.find((r) => r.id === m.recetteId)?.outputs[0]?.item;
    const item = data.items.find((i) => i.id === made);
    if (item) {
      const icon = new Sprite(sprites.item(item.id) ?? iconTexture(item.color ?? '#c9c2b0', item.emoji ?? ''));
      icon.anchor.set(0.5);
      // Proportions gardées : la cagette reprend l'image de l'entrepôt.
      icon.scale.set((TILE_SIZE * 0.55 * size) / Math.max(icon.texture.width, icon.texture.height));
      icon.position.set(0, (size * TILE_SIZE) / 2);
      root.addChild(icon);
    }
    const fxName = looks.fx?.[m.machine];
    const fxFrames = fxName === undefined ? [] : fxKeys(fxName).filter((k) => sprites.has(k)).map((k) => sprites.texture(k));
    let fx: Sprite | null = null;
    if (fxFrames.length > 0) {
      fx = new Sprite(fxFrames[0]);
      fx.anchor.set(0.5, 1);
      fx.scale.set(0.5 * Math.max(1, size * 0.75));
      fx.position.set(0, (size * TILE_SIZE) / 2 - size * TILE_SIZE * 0.2);
      fx.visible = false;
      root.addChild(fx);
    }
    objects.addChild(root);
    return { root, image, output, input, fx, fxFrames, running: false, level, dir: m.dir, recipe: m.recetteId, shownTotal: -1, shownInput: -1 };
  };

  const syncStructure = (): void => {
    if (world.revision === lastRevision) return;
    lastRevision = world.revision;
    const alive = new Set<number>();
    for (const m of world.machines) {
      alive.add(m.id);
      const old = views.get(m.id);
      if (old && old.level === (m.level ?? 1) && old.dir === m.dir && old.recipe === m.recetteId) continue;
      old?.root.destroy({ children: true });
      views.set(m.id, create(m));
    }
    for (const [id, v] of views) {
      if (alive.has(id)) continue;
      v.root.destroy({ children: true });
      views.delete(id);
    }
  };

  const update = (): void => {
    const clock = Math.floor(performance.now() / FX_FRAME_MS);
    for (const m of world.machines) {
      const v = views.get(m.id);
      if (!v) continue;
      const balance = data.balance.machines[m.machine];
      let total = 0;
      for (const s of m.buffer) total += s.count;

      const look = imagesOf(m.machine);
      if (v.image && look) {
        const def = data.machines.find((d) => d.id === m.machine);
        const running = def?.kind === 'extractor' ? total < (balance?.bufferCapacity ?? 0) : m.progress > 0;
        if (running !== v.running) {
          v.running = running;
          sprites.apply(v.image, look[running ? 1 : 0]);
          fit(v.image, m.size ?? 1, sprites.footprint(look[running ? 1 : 0])); // `apply` remet l'échelle d'origine
        }
      }
      if (v.fx !== null) {
        v.fx.visible = v.running;
        if (v.running) v.fx.texture = v.fxFrames[(clock + m.id) % v.fxFrames.length] as Texture;
      }
      if (v.input) {
        let most = 0;
        let held = 0;
        for (const s of m.input) {
          held += s.count;
          if (s.count > most) most = s.count;
        }
        if (held !== v.shownInput) {
          v.shownInput = held;
          // Machine à recette : la pile la plus remplie, rapportée à sa capacité.
          let full = balance?.inputCapacity ? most / balance.inputCapacity : 0;
          for (const need of data.recipes.find((r) => r.id === m.recetteId)?.inputs ?? []) {
            const have = m.input.find((s) => s.item === need.item)?.count ?? 0;
            full = Math.max(full, have / (need.count * (balance?.inputCycles || 1)));
          }
          v.input.width = GAUGE_W * Math.min(1, full);
        }
      }
      if (v.output && total !== v.shownTotal) {
        v.shownTotal = total;
        const ratio = Math.min(1, total / ((balance && capacityOf(balance, m.level)) || 1));
        v.output.width = GAUGE_W * ratio;
        v.output.tint = ratio >= 1 ? GAUGE_FULL_COLOR : GAUGE_FILL_COLOR;
      }
    }
  };

  return {
    syncStructure,
    update,
    destroy(): void {
      for (const v of views.values()) v.root.destroy({ children: true });
      views.clear();
    },
  };
}
