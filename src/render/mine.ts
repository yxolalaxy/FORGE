/**
 * Domaine rendu : la mine de gemmes, un monde à part sous la grotte.
 * Petite carte souterraine (data/gemmes.json `carte`) en losanges, dans le
 * noir : roche, entrée éclairée, torches et lampes qui vacillent, foreuses
 * aux emplacements (couleur du tier, éclats quand elles ont des gemmes).
 * Plein écran, hors caméra : la carte est cadrée dans le haut de l'écran
 * (le bas reste à l'écran HTML de la mine). Lit le monde sans l'écrire.
 *
 * N'importe que des types de ../core/types (ni src/input, ni src/sim).
 */
import { Container, Graphics } from 'pixi.js';
import type { GameData, GemmesDef, WorldState } from '../core/types';

const DARK = 0x0b0a0f;
const FLOOR = [0x2b2620, 0x312b24, 0x27221d] as const;
const ROCK_TOP = 0x4a4350;
const ROCK_LEFT = 0x2e2934;
const ROCK_RIGHT = 0x38323f;
const DAYLIGHT = 0xd8c690;
const FLAME = 0xffa53a;
const FLAME_CORE = 0xfff0a8;
const LAMP = 0xffd27a;
const WOOD = 0x6b4626;
const METAL = 0x5d6670;
/** Couleur du corps des foreuses, par tier (au-delà : la dernière). */
const TIER_COLORS = [0x8a6a3b, 0x7a7f88, 0x4f7fbf, 0x9fd8ff] as const;
const EMPTY_SLOT = 0x6a625a;
/** Part de la hauteur d'écran laissée à la carte (le reste : l'écran HTML). */
const MAP_SCREEN_SHARE = 0.55;
/** Hauteur des blocs de roche, en hauteur de losange. */
const ROCK_LIFT = 0.9;

export interface MineViewHandle {
  readonly layer: Container;
  setVisible(visible: boolean): void;
  resize(width: number, height: number): void;
  /** À chaque image, mine ouverte : flammes et foreuses. */
  sync(nowMs: number): void;
  destroy(): void;
}

/** Hachage entier d'une case (variantes du sol, phases des flammes). */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return h;
}

export function createMineView(world: Readonly<WorldState>, data: Readonly<GameData>): MineViewHandle {
  const def: GemmesDef | undefined = data.gemmes;
  const layer = new Container();
  layer.visible = false;
  const backdrop = new Graphics();
  const scene = new Container();
  const ground = new Graphics();
  const drills = new Container({ sortableChildren: true });
  const lights = new Container();
  scene.addChild(ground, drills, lights);
  layer.addChild(backdrop, scene);

  // Unités de la carte : losange de 2 × 1 (agrandi par `scene.scale`).
  const TW = 64;
  const TH = 32;
  const sx = (x: number, y: number): number => ((x - y) * TW) / 2;
  const sy = (x: number, y: number): number => ((x + y) * TH) / 2;
  const diamond = (g: Graphics, x: number, y: number, color: number, lift = 0): void => {
    const cx = sx(x, y);
    const cy = sy(x, y) - lift;
    g.poly([cx, cy, cx + TW / 2, cy + TH / 2, cx, cy + TH, cx - TW / 2, cy + TH / 2]).fill(color);
  };

  const flames: Array<{ glow: Graphics; fire: Graphics; phase: number; lamp: boolean }> = [];
  const slots: Array<{ node: Container; tier: number; full: boolean; shown: number; sparkle: Graphics }> = [];

  if (def) {
    const { largeur: W, hauteur: H } = def.carte;
    const rock = new Set(def.carte.roches.map(([x, y]) => y * W + x));
    const [ex, ey] = def.carte.entree;
    // Sol d'abord, puis la roche, de l'arrière vers l'avant.
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (rock.has(y * W + x)) continue;
        diamond(ground, x, y, x === ex && y === ey ? DAYLIGHT : FLOOR[hash(x, y) % FLOOR.length]!);
      }
    }
    const lift = TH * ROCK_LIFT;
    for (let s = 0; s < W + H; s += 1) {
      for (let x = 0; x < W; x += 1) {
        const y = s - x;
        if (y < 0 || y >= H || !rock.has(y * W + x)) continue;
        const cx = sx(x, y);
        const cy = sy(x, y);
        ground.poly([cx - TW / 2, cy + TH / 2 - lift, cx, cy + TH - lift, cx, cy + TH, cx - TW / 2, cy + TH / 2]).fill(ROCK_LEFT);
        ground.poly([cx + TW / 2, cy + TH / 2 - lift, cx, cy + TH - lift, cx, cy + TH, cx + TW / 2, cy + TH / 2]).fill(ROCK_RIGHT);
        diamond(ground, x, y, ROCK_TOP, lift);
      }
    }
    // Lumière du jour à l'entrée.
    const day = new Graphics();
    day.circle(sx(ex, ey), sy(ex, ey) + TH / 2, TW * 1.6).fill({ color: DAYLIGHT, alpha: 0.12 });
    day.blendMode = 'add';
    lights.addChild(day);

    const light = (x: number, y: number, lamp: boolean): void => {
      const glow = new Graphics();
      const radius = TW * (lamp ? 2.2 : 1.8);
      for (let k = 4; k >= 1; k -= 1) glow.circle(0, 0, (radius * k) / 4).fill({ color: lamp ? LAMP : FLAME, alpha: 0.07 });
      glow.blendMode = 'add';
      const fire = new Graphics();
      if (lamp) {
        fire.rect(-1, -TH * 1.6, 2, TH * 0.9).fill(METAL);
        fire.circle(0, -TH * 0.6, 6).fill(LAMP);
        fire.circle(0, -TH * 0.6, 3).fill(FLAME_CORE);
      } else {
        fire.rect(-2, -TH * 0.5, 4, TH * 0.6).fill(WOOD);
        fire.ellipse(0, -TH * 0.65, 5, 9).fill(FLAME);
        fire.ellipse(0, -TH * 0.6, 2.5, 5).fill(FLAME_CORE);
      }
      const px = sx(x, y);
      const py = sy(x, y) + TH / 2 - (rock.has(y * W + x) ? lift : 0);
      glow.position.set(px, py - TH * 0.5);
      fire.position.set(px, py);
      lights.addChild(glow, fire);
      flames.push({ glow, fire, phase: (hash(x, y) % 1000) / 159, lamp });
    };
    for (const [x, y] of def.carte.torches) light(x, y, false);
    for (const [x, y] of def.carte.lampes) light(x, y, true);

    for (const [x, y] of def.carte.emplacements) {
      const node = new Container();
      node.position.set(sx(x, y), sy(x, y) + TH / 2);
      node.zIndex = x + y;
      const sparkle = new Graphics();
      drills.addChild(node);
      slots.push({ node, tier: -1, full: false, shown: 0, sparkle });
    }
  }

  /** Corps d'une foreuse (tier ≥ 1) ou marque d'emplacement libre (tier 0). */
  const drawDrill = (node: Container, sparkle: Graphics, tier: number, full: boolean): void => {
    for (const c of node.removeChildren()) if (c !== sparkle) c.destroy();
    const g = new Graphics();
    if (tier === 0) {
      g.ellipse(0, 0, TW * 0.3, TH * 0.3).stroke({ color: EMPTY_SLOT, width: 2, alpha: 0.8 });
      g.moveTo(-6, 0).lineTo(6, 0).moveTo(0, -4).lineTo(0, 4).stroke({ color: EMPTY_SLOT, width: 2 });
    } else {
      const body = TIER_COLORS[Math.min(tier, TIER_COLORS.length) - 1]!;
      const h = TH * (0.9 + tier * 0.25);
      // Chevalement : deux montants et une traverse.
      g.rect(-TW * 0.22, -h, 4, h).fill(WOOD);
      g.rect(TW * 0.22 - 4, -h, 4, h).fill(WOOD);
      g.rect(-TW * 0.24, -h - 4, TW * 0.48, 5).fill(WOOD);
      // Moteur, puis la mèche plantée dans la roche.
      g.roundRect(-TW * 0.16, -h * 0.75, TW * 0.32, h * 0.4, 4).fill(body);
      g.poly([-5, -h * 0.35, 5, -h * 0.35, 0, 0]).fill(METAL);
      if (full) g.circle(0, -h - 10, 4).fill(0xff5a4a);
    }
    node.addChild(g, sparkle);
  };

  let width = 1;
  let height = 1;
  const resize = (w: number, h: number): void => {
    width = Math.max(1, w);
    height = Math.max(1, h);
    backdrop.clear().rect(0, 0, width, height).fill(DARK);
    if (!def) return;
    const { largeur: W, hauteur: H } = def.carte;
    const mapW = ((W + H) * TW) / 2;
    const mapH = ((W + H) * TH) / 2 + TH * 2;
    const room = height * MAP_SCREEN_SHARE;
    const scale = Math.min((width * 0.94) / mapW, (room * 0.9) / mapH);
    scene.scale.set(scale);
    // Centre de la carte au milieu de la zone du haut.
    const midX = sx(W / 2, H / 2);
    const midY = sy(W / 2, H / 2);
    scene.position.set(width / 2 - midX * scale, room / 2 + TH - midY * scale);
  };

  return {
    layer,
    setVisible(visible: boolean): void {
      layer.visible = visible;
    },
    resize,
    sync(nowMs: number): void {
      if (!layer.visible || !def) return;
      const t = nowMs / 1000;
      for (const f of flames) {
        // Vacillement : deux sinus désaccordés, plus calme pour les lampes.
        const wobble = Math.sin(t * 7.3 + f.phase) * 0.5 + Math.sin(t * 12.9 + f.phase * 2.1) * 0.5;
        const amp = f.lamp ? 0.04 : 0.12;
        f.glow.alpha = 0.85 + wobble * amp;
        f.glow.scale.set(1 + wobble * amp * 0.5);
        f.fire.scale.y = 1 + wobble * amp;
      }
      const st = world.gemmes;
      for (let i = 0; i < slots.length; i += 1) {
        const s = slots[i]!;
        const d = st?.foreuses[i] ?? null;
        let n = 0;
        if (d) for (const id in d.stock) n += d.stock[id] ?? 0;
        const cap = d ? (def.balance.tiers[d.tier - 1]?.capacite ?? 0) : 0;
        const full = d !== null && n >= cap;
        const tier = d?.tier ?? 0;
        if (tier !== s.tier || full !== s.full) {
          s.tier = tier;
          s.full = full;
          drawDrill(s.node, s.sparkle, tier, full);
        }
        // Éclats des gemmes en attente : clignotent au rythme du temps.
        s.sparkle.visible = n > 0;
        const stars = Math.min(n, 5);
        if (stars > 0 && stars !== s.shown) {
          s.shown = stars;
          s.sparkle.clear();
          for (let k = 0; k < stars; k += 1) {
            const a = (k / 5) * Math.PI * 2;
            s.sparkle.star(Math.cos(a) * TW * 0.3, Math.sin(a) * TH * 0.3 - 4, 4, 4, 1.5).fill(0xe8f6ff);
          }
        }
        if (n > 0) s.sparkle.alpha = 0.55 + 0.45 * Math.sin(t * 3 + i);
      }
    },
    destroy(): void {
      layer.destroy({ children: true });
    },
  };
}
