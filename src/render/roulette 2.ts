/**
 * Domaine rendu : la roulette d'ouverture des boîtes. Une bande de tuiles défile
 * dans un cadre de survie (planches, rivets, métal) sous une aiguille de
 * manomètre, ralentit comme une machine qui perd sa pression, frôle de meilleurs
 * lots puis s'arrête sur le lot déjà décidé par la simulation, dans l'éclat de
 * sa rareté. Plein écran, hors caméra, masquée hors ouverture.
 * Images : `symbol(emoji)` (data/sprites.json `symbols`) ; sans image, le symbole.
 *
 * N'importe que des types de ../core/types (ni src/input, ni src/sim).
 */
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { needleAngle, progress, type RouletteSpin, type RouletteTile } from './rouletteMath';

const WOOD = [0x6b4626, 0x7a5230, 0x5e3d20] as const;
const WOOD_DARK = 0x3d2814;
const METAL = 0x6c747d;
const METAL_LIGHT = 0xaab2ba;
const METAL_DARK = 0x3a4047;
const SLOT_BG = 0x16181d;
const TILE_BG = 0x2a2e37;
const GAUGE_FACE = 0xe9dfc4;
const NEEDLE = 0xb3261e;
const WHITE = 0xffffff;

export interface RouletteHandle {
  readonly layer: Container;
  /** Joue les roulettes à la suite ; `done` est appelé une seule fois, à la fin ou après `skip`. */
  play(spins: readonly RouletteSpin[], done: () => void): void;
  /** Passe : saute toutes les roulettes restantes. */
  skip(): void;
  active(): boolean;
  resize(width: number, height: number): void;
  /** À chaque image. */
  sync(nowMs: number): void;
  destroy(): void;
}

export function createRouletteView(symbol: (emoji: string) => Texture | undefined): RouletteHandle {
  const layer = new Container();
  layer.visible = false;
  const backdrop = new Graphics();
  const frame = new Graphics();
  const strip = new Container();
  const mask = new Graphics();
  const overlay = new Graphics();
  const gauge = new Graphics();
  const burst = new Graphics();
  const caption = new Text({ text: '', style: { fill: WHITE, fontSize: 22, fontWeight: '700', align: 'center', fontFamily: 'system-ui, sans-serif', stroke: { color: 0x000000, width: 4 } } });
  caption.anchor.set(0.5, 0);
  const counter = new Text({ text: '', style: { fill: METAL_LIGHT, fontSize: 14, fontWeight: '600', fontFamily: 'system-ui, sans-serif' } });
  counter.anchor.set(0.5, 1);
  strip.mask = mask;
  layer.addChild(backdrop, frame, strip, mask, overlay, burst, gauge, caption, counter);

  let width = 0;
  let height = 0;
  /** Tuiles visibles, impair (lu dans le spin courant). */
  let visible = 5;
  let cell = 80;
  let win = { x: 0, y: 0, w: 0, h: 0 };
  let spins: readonly RouletteSpin[] = [];
  let index = 0;
  let startedAt = 0;
  let phase: 'run' | 'hold' | 'idle' = 'idle';
  let finish: (() => void) | null = null;
  let pendingStart = false;

  /** Cadre : planches clouées de rivets, bandes de métal, fenêtre en creux. */
  const drawFrame = (): void => {
    const frameW = Math.min(width - 24, 560);
    cell = frameW / visible;
    const plank = cell * 0.42;
    const winH = cell * 1.25;
    const totalH = winH + plank * 2;
    const x = (width - frameW) / 2;
    const y = Math.max(plank * 2 + cell, height * 0.46 - totalH / 2);
    win = { x: x + 8, y: y + plank, w: frameW - 16, h: winH };
    backdrop.clear().rect(0, 0, width, height).fill({ color: 0x050607, alpha: 0.86 });
    frame.clear();
    // Planches haute et basse (veines pseudo-aléatoires fixes).
    const board = (by: number): void => {
      frame.roundRect(x, by, frameW, plank, 4).fill(WOOD[0]).stroke({ color: WOOD_DARK, width: 2 });
      const rows = 3;
      for (let r = 0; r < rows; r += 1) {
        frame.rect(x + 2, by + (plank / rows) * r + 1, frameW - 4, plank / rows - 2).fill(WOOD[(r + 1) % 3]!);
      }
      for (let g = 0; g < 14; g += 1) {
        const gx = x + ((g * 53) % Math.max(1, frameW - 30)) + 10;
        const gy = by + 4 + ((g * 17) % Math.max(1, plank - 8));
        frame.moveTo(gx, gy).lineTo(gx + 14 + (g % 4) * 6, gy).stroke({ color: WOOD_DARK, width: 1, alpha: 0.5 });
      }
    };
    board(y);
    board(y + plank + winH);
    // Montants de métal latéraux.
    for (const mx of [x - 6, x + frameW - 8]) {
      frame.roundRect(mx, y - 6, 14, totalH + 12, 4).fill(METAL).stroke({ color: METAL_DARK, width: 2 });
      frame.rect(mx + 3, y - 2, 3, totalH + 4).fill({ color: METAL_LIGHT, alpha: 0.5 });
    }
    // Fenêtre en creux.
    frame.rect(win.x, win.y, win.w, win.h).fill(SLOT_BG).stroke({ color: METAL_DARK, width: 3 });
    // Rivets : aux coins de chaque planche et le long des montants.
    const rivet = (rx: number, ry: number): void => {
      frame.circle(rx, ry, 4.2).fill(METAL_DARK);
      frame.circle(rx, ry, 3.2).fill(METAL);
      frame.circle(rx - 1, ry - 1, 1.2).fill(METAL_LIGHT);
    };
    for (const by of [y + plank / 2, y + plank + winH + plank / 2]) {
      for (let k = 0; k < 7; k += 1) rivet(x + 22 + ((frameW - 44) * k) / 6, by);
    }
    for (const mx of [x + 1, x + frameW - 1]) for (let k = 0; k < 4; k += 1) rivet(mx, y + (totalH * (k + 0.5)) / 4);
    mask.clear().rect(win.x, win.y, win.w, win.h).fill(WHITE);
    // Fenêtre : ombre portée en haut et en bas, repère central.
    overlay.clear();
    overlay.rect(win.x, win.y, win.w, 10).fill({ color: 0x000000, alpha: 0.45 });
    overlay.rect(win.x, win.y + win.h - 10, win.w, 10).fill({ color: 0x000000, alpha: 0.45 });
    const cx = win.x + win.w / 2;
    overlay.moveTo(cx, win.y).lineTo(cx, win.y + win.h).stroke({ color: NEEDLE, width: 2, alpha: 0.9 });
    // Flèche de métal qui pointe la tuile gagnante.
    overlay.poly([cx - 12, win.y - plank * 0.15, cx + 12, win.y - plank * 0.15, cx, win.y + 14]).fill(METAL_LIGHT).stroke({ color: METAL_DARK, width: 2 });
    caption.position.set(width / 2, win.y + win.h + plank + 16);
    caption.style.fontSize = Math.max(16, Math.min(24, width / 18));
    caption.style.wordWrap = true;
    caption.style.wordWrapWidth = width - 40;
    counter.position.set(width / 2, y - 8 - cell * 1.1);
  };

  /** Manomètre : cadran, graduations, aiguille (redessiné à chaque image : quelques traits). */
  const drawGauge = (u: number, nowMs: number, rim: number): void => {
    const r = Math.min(cell * 0.62, 56);
    const gx = win.x + win.w - r - 6;
    const gy = win.y - r * 0.2 - cell * 0.62 - 4;
    gauge.clear();
    gauge.circle(gx, gy, r + 6).fill(METAL_DARK);
    gauge.circle(gx, gy, r + 3).fill(rim).stroke({ color: METAL, width: 3 });
    gauge.circle(gx, gy, r).fill(GAUGE_FACE);
    const sweep = (Math.PI * 2) / 3;
    for (let k = 0; k <= 10; k += 1) {
      const a = -sweep / 2 + (sweep * k) / 10 - Math.PI / 2;
      const inner = r * (k % 5 === 0 ? 0.68 : 0.8);
      gauge.moveTo(gx + Math.cos(a) * inner, gy + Math.sin(a) * inner).lineTo(gx + Math.cos(a) * r * 0.92, gy + Math.sin(a) * r * 0.92).stroke({ color: 0x3a2f20, width: k % 5 === 0 ? 2 : 1 });
    }
    // Zone rouge : fin de course (basse pression).
    gauge.arc(gx, gy, r * 0.86, -Math.PI / 2 - sweep / 2, -Math.PI / 2 - sweep / 2 + sweep * 0.18).stroke({ color: NEEDLE, width: 4 });
    const a = needleAngle(u, nowMs) - Math.PI / 2;
    gauge.moveTo(gx - Math.cos(a) * r * 0.15, gy - Math.sin(a) * r * 0.15).lineTo(gx + Math.cos(a) * r * 0.82, gy + Math.sin(a) * r * 0.82).stroke({ color: NEEDLE, width: 3 });
    gauge.circle(gx, gy, 5).fill(METAL_DARK);
    gauge.circle(gx, gy, 2).fill(METAL_LIGHT);
  };

  const tileNode = (t: RouletteTile): Container => {
    const node = new Container();
    const g = new Graphics();
    const pad = 5;
    g.roundRect(pad, pad, cell - pad * 2, win.h - pad * 2, 10).fill(TILE_BG).stroke({ color: t.couleur, width: 3 });
    g.roundRect(pad + 3, win.h - pad - 10, cell - pad * 2 - 6, 5, 2).fill({ color: t.couleur, alpha: 0.85 });
    node.addChild(g);
    const tex = symbol(t.icone);
    if (tex !== undefined) {
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.scale.set(Math.min((cell * 0.6) / tex.width, (cell * 0.6) / tex.height));
      s.position.set(cell / 2, win.h * 0.42);
      node.addChild(s);
    } else {
      const icon = new Text({ text: t.icone, style: { fontSize: Math.floor(cell * 0.46), fontFamily: 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' } });
      icon.anchor.set(0.5);
      icon.position.set(cell / 2, win.h * 0.42);
      node.addChild(icon);
    }
    const label = new Text({ text: t.label, style: { fill: WHITE, fontSize: Math.max(11, Math.floor(cell * 0.17)), fontWeight: '700', fontFamily: 'system-ui, sans-serif' } });
    label.anchor.set(0.5);
    label.position.set(cell / 2, win.h * 0.78);
    node.addChild(label);
    return node;
  };

  const buildStrip = (spin: RouletteSpin): void => {
    for (const c of strip.removeChildren()) c.destroy({ children: true });
    spin.tiles.forEach((t, i) => {
      const n = tileNode(t);
      n.x = i * cell;
      n.y = win.y;
      strip.addChild(n);
    });
    caption.text = '';
    counter.text = spins.length > 1 ? `Lot ${index + 1} / ${spins.length}` : '';
  };

  const startSpin = (nowMs: number): void => {
    const spin = spins[index];
    if (spin === undefined) return;
    pendingStart = false;
    startedAt = nowMs;
    phase = 'run';
    burst.clear();
    buildStrip(spin);
  };

  const end = (): void => {
    phase = 'idle';
    layer.visible = false;
    spins = [];
    for (const c of strip.removeChildren()) c.destroy({ children: true });
    const f = finish;
    finish = null;
    f?.();
  };

  /** Éclat de rareté : anneau qui s'étend, rayons, fenêtre qui s'embrase. */
  const drawBurst = (t: RouletteTile, k: number): void => {
    burst.clear();
    const cx = win.x + win.w / 2;
    const cy = win.y + win.h / 2;
    const fade = 1 - k;
    burst.rect(win.x, win.y, win.w, win.h).fill({ color: t.couleur, alpha: 0.28 * fade });
    const rays = 8 + t.rang * 3;
    for (let i = 0; i < rays; i += 1) {
      const a = (i / rays) * Math.PI * 2 + k * 0.6;
      const r0 = cell * (0.4 + k * 0.8);
      const r1 = r0 + cell * (0.3 + t.rang * 0.12);
      burst.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0).lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1).stroke({ color: t.couleur, width: 3 + t.rang, alpha: fade });
    }
    burst.circle(cx, cy, cell * (0.5 + k * 1.3)).stroke({ color: t.couleur, width: 4, alpha: fade });
  };

  return {
    layer,
    play(next, done) {
      if (next.length === 0) {
        done();
        return;
      }
      spins = next;
      index = 0;
      finish = done;
      visible = next[0]!.visibles;
      layer.visible = true;
      pendingStart = true;
      drawFrame();
    },
    skip() {
      if (phase !== 'idle' || pendingStart) end();
    },
    active: () => phase !== 'idle' || pendingStart,
    resize(w, h) {
      width = w;
      height = h;
      if (phase !== 'idle') {
        drawFrame();
        if (spins[index] !== undefined) buildStrip(spins[index]!);
      }
    },
    sync(nowMs) {
      if (!layer.visible) return;
      if (pendingStart) startSpin(nowMs);
      const spin = spins[index];
      if (spin === undefined) return;
      const rim = spin.tiles[spin.stop]!.couleur;
      const elapsed = nowMs - startedAt;
      if (phase === 'run') {
        const u = Math.min(1, elapsed / spin.dureeMs);
        // Centre de la fenêtre = tuile `stop` à u = 1.
        strip.x = win.x + win.w / 2 - cell / 2 - progress(u) * spin.stop * cell;
        drawGauge(u, nowMs, METAL);
        if (u >= 1) {
          phase = 'hold';
          startedAt = nowMs;
          caption.text = spin.tiles[spin.stop]!.nom;
          caption.tint = WHITE;
        }
      } else if (phase === 'hold') {
        const k = Math.min(1, elapsed / Math.max(1, spin.pauseMs));
        drawGauge(1, nowMs, rim);
        drawBurst(spin.tiles[spin.stop]!, k);
        if (k >= 1) {
          index += 1;
          if (index >= spins.length) end();
          else startSpin(nowMs);
        }
      }
    },
    destroy() {
      layer.destroy({ children: true });
    },
  };
}
