/**
 * Domaine rendu : le port de pêche, un monde à part derrière le mini port.
 * Petite carte (data/peche.json `carte`) en losanges : eau qui miroite au
 * crépuscule, ponton de planches (`roches`), lanternes qui vacillent, mouettes
 * qui tournent, et aux mouillages les engins par tier (filet, casier,
 * chalutier) qui se balancent sur la houle. Plein écran, hors caméra : cadré
 * dans le haut de l'écran comme la mine. Lit le monde sans l'écrire.
 *
 * N'importe que des types de ../core/types (ni src/input, ni src/sim).
 */
import { Container, Graphics } from 'pixi.js';
import type { GameData, GemmesDef, WorldState } from '../core/types';
import type { MineViewHandle } from './mine';

const SKY = 0x14223a;
const WATER = [0x1d4766, 0x1f4c6c, 0x1b4260] as const;
const SHIMMER = 0x8fc7e8;
const PLANK = 0x8a6a45;
const PLANK_DARK = 0x6b4f31;
const POST = 0x4a3520;
const LANTERN = 0xffc766;
const LANTERN_CORE = 0xfff3c4;
const ROPE = 0xd9c79a;
const FLOAT = 0xe2553f;
const HULL = 0xd8d2c4;
const HULL_STRIPE = 0x2f6fa8;
const GULL = 0xf2f2f2;
const EMPTY_SLOT = 0x9fc3d8;
const MAP_SCREEN_SHARE = 0.55;
/** Hauteur du ponton, en hauteur de losange. */
const DECK_LIFT = 0.3;
/** Mouettes : nombre, rayon de leur ronde (en largeurs de losange). */
const GULLS = 4;
const GULL_RADIUS = 2.6;

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return h;
}

export function createPortView(world: Readonly<WorldState>, data: Readonly<GameData>): MineViewHandle {
  const def: GemmesDef | undefined = data.peche;
  const layer = new Container();
  layer.visible = false;
  const backdrop = new Graphics();
  const scene = new Container();
  const ground = new Graphics();
  const shimmer = new Graphics();
  const boats = new Container({ sortableChildren: true });
  const lights = new Container();
  const birds = new Container();
  scene.addChild(ground, shimmer, boats, lights, birds);
  layer.addChild(backdrop, scene);

  const TW = 64;
  const TH = 32;
  const sx = (x: number, y: number): number => ((x - y) * TW) / 2;
  const sy = (x: number, y: number): number => ((x + y) * TH) / 2;
  const diamond = (g: Graphics, x: number, y: number, color: number, lift = 0): void => {
    const cx = sx(x, y);
    const cy = sy(x, y) - lift;
    g.poly([cx, cy, cx + TW / 2, cy + TH / 2, cx, cy + TH, cx - TW / 2, cy + TH / 2]).fill(color);
  };

  const flames: Array<{ glow: Graphics; phase: number }> = [];
  const slots: Array<{ node: Container; baseY: number; tier: number; full: boolean; catchMark: Graphics }> = [];
  const gulls: Graphics[] = [];
  /** Reflets de l'eau : cases d'eau (centre), redessinés à chaque image. */
  const ripples: Array<{ x: number; y: number; phase: number }> = [];
  let centerX = 0;
  let centerY = 0;

  if (def) {
    const { largeur: W, hauteur: H } = def.carte;
    const deck = new Set(def.carte.roches.map(([x, y]) => y * W + x));
    const lift = TH * DECK_LIFT;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (deck.has(y * W + x)) continue;
        diamond(ground, x, y, WATER[hash(x, y) % WATER.length]!);
        if (hash(x, y) % 3 === 0) ripples.push({ x: sx(x, y), y: sy(x, y) + TH / 2, phase: (hash(x, y) % 628) / 100 });
      }
    }
    // Ponton : planches surélevées et pieux, de l'arrière vers l'avant.
    for (let s = 0; s < W + H; s += 1) {
      for (let x = 0; x < W; x += 1) {
        const y = s - x;
        if (y < 0 || y >= H || !deck.has(y * W + x)) continue;
        const cx = sx(x, y);
        const cy = sy(x, y);
        ground.rect(cx - 2, cy + TH - lift, 4, lift + 6).fill(POST);
        ground.poly([cx - TW / 2, cy + TH / 2 - lift, cx, cy + TH - lift, cx, cy + TH, cx - TW / 2, cy + TH / 2]).fill(PLANK_DARK);
        ground.poly([cx + TW / 2, cy + TH / 2 - lift, cx, cy + TH - lift, cx, cy + TH, cx + TW / 2, cy + TH / 2]).fill(POST);
        diamond(ground, x, y, (x + y) % 2 ? PLANK : PLANK_DARK + 0x101008, lift);
        // Lignes des planches.
        ground.moveTo(cx - TW / 4, cy + TH / 4 - lift).lineTo(cx + TW / 4, cy + (3 * TH) / 4 - lift).stroke({ color: PLANK_DARK, width: 1, alpha: 0.6 });
      }
    }

    const light = (x: number, y: number, tall: boolean): void => {
      const px = sx(x, y);
      const py = sy(x, y) + TH / 2 - (deck.has(y * W + x) ? lift : 0);
      const post = new Graphics();
      const h = TH * (tall ? 1.8 : 1.3);
      post.rect(-1.5, -h, 3, h).fill(POST);
      post.rect(-5, -h - 9, 10, 10).fill(LANTERN);
      post.rect(-2.5, -h - 6.5, 5, 5).fill(LANTERN_CORE);
      post.position.set(px, py);
      const glow = new Graphics();
      for (let k = 4; k >= 1; k -= 1) glow.circle(0, 0, (TW * 1.6 * k) / 4).fill({ color: LANTERN, alpha: 0.06 });
      glow.blendMode = 'add';
      glow.position.set(px, py - h - 4);
      lights.addChild(glow, post);
      flames.push({ glow, phase: (hash(x, y) % 1000) / 159 });
    };
    for (const [x, y] of def.carte.torches) light(x, y, false);
    for (const [x, y] of def.carte.lampes) light(x, y, true);

    for (const [x, y] of def.carte.emplacements) {
      const node = new Container();
      const baseY = sy(x, y) + TH / 2;
      node.position.set(sx(x, y), baseY);
      node.zIndex = x + y;
      boats.addChild(node);
      slots.push({ node, baseY, tier: -1, full: false, catchMark: new Graphics() });
    }
    for (let k = 0; k < GULLS; k += 1) {
      const g = new Graphics();
      g.moveTo(-7, 0).quadraticCurveTo(-3, -5, 0, 0).quadraticCurveTo(3, -5, 7, 0).stroke({ color: GULL, width: 2 });
      birds.addChild(g);
      gulls.push(g);
    }
    centerX = sx(W / 2, H / 2);
    centerY = sy(W / 2, H / 2) - TH * 3;
  }

  /** Engin d'un tier (1 filet, 2 casier, 3+ chalutier) ou bouée de mouillage libre (0). */
  const drawGear = (node: Container, mark: Graphics, tier: number, full: boolean): void => {
    for (const c of node.removeChildren()) if (c !== mark) c.destroy();
    const g = new Graphics();
    if (tier === 0) {
      g.ellipse(0, 0, TW * 0.28, TH * 0.28).stroke({ color: EMPTY_SLOT, width: 2, alpha: 0.6 });
      g.circle(0, -4, 4).fill(EMPTY_SLOT);
    } else if (tier === 1) {
      // Filet : ronde de flotteurs reliés par une corde.
      g.ellipse(0, 0, TW * 0.32, TH * 0.32).stroke({ color: ROPE, width: 2 });
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        g.circle(Math.cos(a) * TW * 0.32, Math.sin(a) * TH * 0.32, 2.5).fill(FLOAT);
      }
      g.moveTo(-TW * 0.2, 0).lineTo(TW * 0.2, 0).moveTo(0, -TH * 0.2).lineTo(0, TH * 0.2).stroke({ color: ROPE, width: 1, alpha: 0.6 });
    } else if (tier === 2) {
      // Casier : cage de bois sous une bouée.
      g.rect(-TW * 0.18, -TH * 0.35, TW * 0.36, TH * 0.4).fill({ color: PLANK_DARK, alpha: 0.85 });
      for (let k = -2; k <= 2; k += 1) g.moveTo((k * TW) / 14, -TH * 0.35).lineTo((k * TW) / 14, TH * 0.05).stroke({ color: ROPE, width: 1 });
      g.moveTo(0, -TH * 0.35).lineTo(0, -TH * 0.9).stroke({ color: ROPE, width: 1.5 });
      g.circle(0, -TH * 0.95, 5).fill(FLOAT);
    } else {
      // Chalutier : coque, cabine, mât et filet tendu.
      const L = TW * (0.32 + 0.05 * (tier - 3));
      g.poly([-L, -8, L, -8, L * 0.75, 6, -L * 0.8, 6]).fill(HULL);
      g.rect(-L, -6, 2 * L, 3).fill(HULL_STRIPE);
      g.rect(-L * 0.3, -22, L * 0.55, 14).fill(HULL);
      g.rect(-L * 0.22, -19, L * 0.18, 6).fill(LANTERN_CORE);
      g.rect(L * 0.4, -38, 2, 30).fill(POST);
      g.moveTo(L * 0.41, -36).lineTo(L * 1.2, 2).stroke({ color: ROPE, width: 1 });
    }
    if (full) g.circle(0, -TH * 1.4, 4).fill(0xff5a4a);
    node.addChild(g, mark);
  };

  let width = 1;
  let height = 1;
  const resize = (w: number, h: number): void => {
    width = Math.max(1, w);
    height = Math.max(1, h);
    backdrop.clear().rect(0, 0, width, height).fill(SKY);
    if (!def) return;
    const { largeur: W, hauteur: H } = def.carte;
    const mapW = ((W + H) * TW) / 2;
    const mapH = ((W + H) * TH) / 2 + TH * 4;
    const room = height * MAP_SCREEN_SHARE;
    const scale = Math.min((width * 0.94) / mapW, (room * 0.9) / mapH);
    scene.scale.set(scale);
    const midX = sx(W / 2, H / 2);
    const midY = sy(W / 2, H / 2);
    scene.position.set(width / 2 - midX * scale, room / 2 + TH * 2 - midY * scale);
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
        const wobble = Math.sin(t * 5.1 + f.phase) * 0.5 + Math.sin(t * 9.7 + f.phase * 1.7) * 0.5;
        f.glow.alpha = 0.85 + wobble * 0.08;
      }
      // Miroitement : petits traits clairs qui vont et viennent.
      shimmer.clear();
      for (const r of ripples) {
        const a = 0.5 + 0.5 * Math.sin(t * 1.6 + r.phase);
        const dx = Math.sin(t * 0.7 + r.phase) * 6;
        shimmer.moveTo(r.x - 8 + dx, r.y).lineTo(r.x + 8 + dx, r.y).stroke({ color: SHIMMER, width: 1.5, alpha: 0.15 + 0.35 * a });
      }
      // Mouettes : rondes décalées au-dessus du port, ailes qui battent.
      for (let k = 0; k < gulls.length; k += 1) {
        const g = gulls[k]!;
        const a = t * (0.35 + 0.07 * k) + (k * Math.PI * 2) / gulls.length;
        g.position.set(centerX + Math.cos(a) * TW * GULL_RADIUS, centerY + Math.sin(a) * TH * GULL_RADIUS * 0.6 - k * 6);
        g.scale.set(Math.cos(a) < 0 ? -1 : 1, 0.6 + 0.4 * Math.abs(Math.sin(t * 6 + k)));
      }
      const st = world.peche;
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
          s.catchMark.clear();
          // Prise en attente : un poisson qui saute à côté de l'engin.
          s.catchMark.ellipse(0, 0, 5, 2.5).fill(SHIMMER).poly([-5, 0, -9, -3, -9, 3]).fill(SHIMMER);
          drawGear(s.node, s.catchMark, tier, full);
        }
        // Houle : l'engin se balance.
        s.node.y = s.baseY + Math.sin(t * 1.8 + i) * 2;
        s.node.rotation = tier >= 3 ? Math.sin(t * 1.3 + i) * 0.04 : 0;
        s.catchMark.visible = n > 0;
        if (n > 0) {
          const jump = (t * 0.8 + i * 0.37) % 1;
          s.catchMark.position.set(TW * 0.3, -Math.sin(jump * Math.PI) * TH * 0.8);
        }
      }
    },
    destroy(): void {
      layer.destroy({ children: true });
    },
  };
}
