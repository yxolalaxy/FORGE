/**
 * Overlay de debug (F0.3) : FPS, tick, nombre de tuiles.
 * HTML/CSS par-dessus le canvas ; `pointer-events: none` pour ne jamais
 * intercepter les gestes. N'importe ni pixi.js, ni src/render/, ni src/sim/.
 * Lecture seule de `world`.
 */
import { TILE_EMPTY } from '../core/types';
import type { WorldState } from '../core/types';

export interface DebugOverlayHandle {
  destroy(): void;
}

/** Période de mise à jour du texte (ms) : pas à chaque image. */
const DEBUG_UPDATE_MS = 500;

export function initDebugOverlay(
  host: HTMLElement,
  world: Readonly<WorldState>,
): DebugOverlayHandle {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.dataset.forgeDebug = '';
  Object.assign(el.style, {
    position: 'fixed',
    top: 'calc(4px + env(safe-area-inset-top, 0px))',
    left: 'calc(4px + env(safe-area-inset-left, 0px))',
    zIndex: '10',
    padding: '2px 6px',
    font: '11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    color: '#e8e8e8',
    background: 'rgba(0, 0, 0, 0.55)',
    borderRadius: '3px',
    whiteSpace: 'pre',
    pointerEvents: 'none',
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  host.appendChild(el);

  const countTiles = (): number => {
    let n = 0;
    const tiles = world.tiles;
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] !== TILE_EMPTY) n++;
    }
    return n;
  };

  let frames = 0;
  let windowStart = -1;
  let rafId = 0;

  const render = (fps: number): void => {
    el.textContent = `FPS ≈ ${fps}\ntick ${world.tick}\ntuiles ${countTiles()}`;
  };

  const loop = (now: number): void => {
    rafId = requestAnimationFrame(loop);
    if (windowStart < 0) {
      windowStart = now;
      return;
    }
    frames++;
    const elapsed = now - windowStart;
    if (elapsed >= DEBUG_UPDATE_MS) {
      render(Math.round((frames * 1000) / elapsed));
      frames = 0;
      windowStart = now;
    }
  };

  el.textContent = `FPS ≈ …\ntick ${world.tick}\ntuiles ${countTiles()}`;
  rafId = requestAnimationFrame(loop);

  return {
    destroy: () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      rafId = 0;
      el.remove();
    },
  };
}
