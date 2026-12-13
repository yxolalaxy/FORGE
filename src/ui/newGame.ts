/**
 * Bouton « Nouvelle partie » (F1.5) au-dessus de la barre d'outils, avec
 * confirmation. N'efface rien lui-même : appelle `onConfirm`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_FEEDBACK, Z_TOOLBAR } from './layout';

export interface NewGameHandle {
  destroy(): void;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function initNewGame(host: HTMLElement, onConfirm: () => void): NewGameHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const makeButton = (label: string, background: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 14px',
      margin: '0 4px',
      border: '0',
      borderRadius: '10px',
      font: FONT,
      color: '#e8e8e8',
      background,
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Nouvelle partie');
  Object.assign(dialog.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(300px, calc(100vw - 32px))',
    padding: '20px',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: FONT,
    textAlign: 'center',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.97)',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const question = document.createElement('p');
  question.textContent = 'Effacer la partie en cours et recommencer ?';
  const cancel = makeButton('Annuler', '#8a5f36', () => {
    dialog.style.display = 'none';
  });
  const confirm = makeButton('Effacer', '#aa2828', () => {
    dialog.style.display = 'none';
    onConfirm();
  });
  dialog.appendChild(question);
  dialog.appendChild(cancel);
  dialog.appendChild(confirm);

  const open = makeButton('↺', 'rgba(95, 63, 34, 0.94)', () => {
    dialog.style.display = 'block';
  });
  open.setAttribute('aria-label', 'Nouvelle partie');
  Object.assign(open.style, {
    position: 'fixed',
    right: 'calc(4px + env(safe-area-inset-right, 0px))',
    bottom: `calc(${TOOLBAR_HEIGHT_PX + 8}px + env(safe-area-inset-bottom, 0px))`,
    zIndex: Z_TOOLBAR,
  } satisfies Partial<CSSStyleDeclaration>);

  host.appendChild(open);
  host.appendChild(dialog);

  return {
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      open.remove();
      dialog.remove();
    },
  };
}
