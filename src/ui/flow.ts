/**
 * Panneau de débit (F2.5) : objets fabriqués et utilisés par minute, mesurés
 * sur la dernière minute de jeu. Lit `world.stats` sans l'écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { TICKS_PER_MINUTE, TICK_RATE } from '../core/types';
import type { FlowStats, GameData, ItemId, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_FEEDBACK } from './layout';

/** Relevé des compteurs à un instant. */
export interface FlowSample extends FlowStats {
  tick: number;
}

export interface FlowRow {
  item: ItemId;
  name: string;
  /** Objets par minute. */
  made: number;
  used: number;
}

/** Débits entre deux relevés, pour les objets déjà fabriqués ou utilisés, dans l'ordre des données. */
export function flowRows(first: Readonly<FlowSample>, last: Readonly<FlowSample>, data: Readonly<GameData>): FlowRow[] {
  const span = last.tick - first.tick;
  const rate = (a: number | undefined, b: number | undefined): number =>
    span > 0 ? Math.round((((b ?? 0) - (a ?? 0)) * TICKS_PER_MINUTE) / span) : 0;
  return data.items
    .filter((i) => (last.made[i.id] ?? 0) + (last.used[i.id] ?? 0) > 0)
    .map((i) => ({ item: i.id, name: i.name, made: rate(first.made[i.id], last.made[i.id]), used: rate(first.used[i.id], last.used[i.id]) }));
}

export interface FlowHandle {
  update(): void;
  destroy(): void;
}

export function initFlowPanel(
  host: HTMLElement,
  hud: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  onItem: (item: ItemId) => void,
): FlowHandle {
  const style: Partial<CSSStyleDeclaration> = {
    minHeight: `${TOUCH_TARGET_PX}px`,
    padding: '0 14px',
    border: '2px solid #3d2a14',
    borderRadius: '10px',
    font: '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#14161b',
    background: '#e8a33d',
    touchAction: 'manipulation',
    cursor: 'pointer',
  };
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, style);
    b.addEventListener('click', onPress);
    return b;
  };

  const panel = document.createElement('div');
  panel.dataset.forgeFlow = '';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Débit');
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(340px, calc(100vw - 32px))',
    maxHeight: '70vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: '16px',
    boxSizing: 'border-box',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: style.font as string,
    color: '#f3e3c3',
    background: 'rgba(95, 63, 34, 0.97)',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const title = document.createElement('div');
  title.textContent = 'Débit par minute — fabriqué / utilisé. Touche un objet pour sa fiche.';
  const list = document.createElement('div');
  const close = button('Fermer', () => (panel.style.display = 'none'));
  close.style.width = '100%';
  close.style.marginTop = '8px';
  panel.appendChild(title);
  panel.appendChild(list);
  panel.appendChild(close);

  const samples: FlowSample[] = [];
  const rows = new Map<ItemId, HTMLButtonElement>();
  const render = (): void => {
    const first = samples[0];
    const last = samples[samples.length - 1];
    if (first === undefined || last === undefined) return;
    for (const r of flowRows(first, last, data)) {
      let row = rows.get(r.item);
      if (row === undefined) {
        row = button('', () => onItem(r.item));
        Object.assign(row.style, { display: 'block', width: '100%', marginTop: '6px', textAlign: 'left' });
        rows.set(r.item, row);
        list.appendChild(row);
      }
      row.textContent = `${r.name} : +${r.made} / −${r.used}`;
    }
  };

  const open = button('📊 Débit', () => {
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    render();
  });
  hud.appendChild(open);
  host.appendChild(panel);

  return {
    update() {
      const previous = samples[samples.length - 1];
      if (previous !== undefined && world.tick - previous.tick < TICK_RATE) return;
      samples.push({ tick: world.tick, made: { ...world.stats?.made }, used: { ...world.stats?.used } });
      while (samples.length > 2 && world.tick - (samples[1] as FlowSample).tick >= TICKS_PER_MINUTE) samples.shift();
      if (panel.style.display !== 'none') render();
    },
    destroy() {
      open.remove();
      panel.remove();
    },
  };
}
