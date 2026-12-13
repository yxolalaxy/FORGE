/** Style commun des fiches en bas d'écran (machine, parcelle). */
import { TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_FEEDBACK } from './layout';

export function createSheet(label: string) {
  const panel = document.createElement('div');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', label);
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    bottom: `calc(${TOOLBAR_HEIGHT_PX + TOUCH_TARGET_PX + 16}px + env(safe-area-inset-bottom, 0px))`,
    transform: 'translateX(-50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(300px, calc(100vw - 32px))',
    padding: '12px',
    boxSizing: 'border-box',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.97)',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    Object.assign(b.style, {
      width: '100%',
      minHeight: `${TOUCH_TARGET_PX}px`,
      marginTop: '8px',
      whiteSpace: 'pre-line',
      padding: '0 10px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: 'inherit',
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };
  const destroyButtons = (): void => {
    for (const { el, fn } of listeners) el.removeEventListener('click', fn);
    listeners.length = 0;
  };
  return { panel, button, destroyButtons };
}
