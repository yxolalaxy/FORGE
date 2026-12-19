/**
 * Bouton « Annuler », dans la colonne d'indicateurs, visible dès qu'il y a
 * quelque chose à défaire. N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { iconText } from './artwork';
import { TOUCH_TARGET_PX } from './layout';

export interface UndoButtonHandle {
  update(): void;
  destroy(): void;
}

export function initUndoButton(hud: HTMLElement, canUndo: () => boolean, onUndo: () => void): UndoButtonHandle {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.forgeUndo = '';
  iconText(b, 'undo', 'Annuler', '↶ ');
  Object.assign(b.style, {
    minWidth: `${TOUCH_TARGET_PX}px`,
    minHeight: `${TOUCH_TARGET_PX}px`,
    padding: '0 14px',
    border: '2px solid #3d2a14',
    borderRadius: '10px',
    font: 'inherit',
    color: '#14161b',
    background: '#f3e3c3',
    touchAction: 'manipulation',
    cursor: 'pointer',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  b.addEventListener('click', onUndo);
  hud.appendChild(b);
  let shown = false;
  return {
    update() {
      const next = canUndo();
      if (next === shown) return;
      shown = next;
      b.style.display = next ? 'block' : 'none';
    },
    destroy() {
      b.removeEventListener('click', onUndo);
      b.remove();
    },
  };
}
