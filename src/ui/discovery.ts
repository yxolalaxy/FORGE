/**
 * Fiche découverte (F2.5) : s'ouvre la première fois qu'un objet est produit,
 * et se relit depuis le panneau de débit. Lit `world.market` (un objet coté est
 * un objet découvert). N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { GameData, ItemId, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export interface DiscoveryHandle {
  /** Affiche la fiche d'un objet (sans effet s'il n'en a pas). */
  show(item: ItemId): void;
  /** À chaque image : ouvre la fiche d'un objet tout juste découvert. */
  update(): void;
  destroy(): void;
}

export function initDiscovery(host: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>): DiscoveryHandle {
  const panel = document.createElement('div');
  panel.dataset.forgeDiscovery = '';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Découverte');
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_SCREEN,
    width: 'min(340px, calc(100vw - 32px))',
    maxHeight: '70vh',
    overflowY: 'auto',
    padding: '16px',
    boxSizing: 'border-box',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: '600 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#3d2a14',
    background: '#f3e3c3',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const text = document.createElement('div');
  text.style.whiteSpace = 'pre-line';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Continuer';
  Object.assign(close.style, {
    width: '100%',
    minHeight: `${TOUCH_TARGET_PX}px`,
    marginTop: '12px',
    border: '2px solid #3d2a14',
    borderRadius: '10px',
    font: 'inherit',
    color: '#14161b',
    background: '#e8a33d',
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  panel.appendChild(text);
  panel.appendChild(close);
  host.appendChild(panel);

  const known = new Set<ItemId>(Object.keys(world.market.quotes));
  const queue: ItemId[] = [];
  let open = false;

  const show = (item: ItemId): void => {
    const def = data.items.find((i) => i.id === item);
    if (def?.discovery === undefined) return;
    text.textContent = `📖 ${def.name}\n\n${def.discovery.join('\n\n')}`;
    panel.style.display = 'block';
    open = true;
  };
  const onClose = (): void => {
    open = false;
    panel.style.display = 'none';
  };
  close.addEventListener('click', onClose);

  return {
    show,
    update() {
      for (const item of data.items) {
        if (known.has(item.id) || world.market.quotes[item.id] === undefined) continue;
        known.add(item.id);
        queue.push(item.id);
      }
      while (!open && queue.length > 0) show(queue.shift() as ItemId);
    },
    destroy() {
      close.removeEventListener('click', onClose);
      panel.remove();
    },
  };
}
