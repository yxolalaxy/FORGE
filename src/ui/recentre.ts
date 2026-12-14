/**
 * Bouton « recentrer » : ramène la vue sur la maison. À gauche de « Nouvelle partie ».
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_TOOLBAR } from './layout';

export function initRecentre(host: HTMLElement, onPress: () => void): void {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = '⌖';
  b.setAttribute('aria-label', 'Revenir à la maison');
  Object.assign(b.style, {
    position: 'fixed',
    right: `calc(${TOUCH_TARGET_PX + 16}px + env(safe-area-inset-right, 0px))`,
    bottom: `calc(${TOOLBAR_HEIGHT_PX + 8}px + env(safe-area-inset-bottom, 0px))`,
    zIndex: Z_TOOLBAR,
    width: `${TOUCH_TARGET_PX}px`,
    height: `${TOUCH_TARGET_PX}px`,
    border: '0',
    borderRadius: '10px',
    font: '600 22px/1 system-ui, sans-serif',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.94)',
    touchAction: 'manipulation',
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  b.addEventListener('click', onPress);
  host.appendChild(b);
}
