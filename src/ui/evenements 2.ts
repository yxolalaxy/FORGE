/**
 * Bandeau discret des événements régionaux, dans la colonne d'indicateurs :
 * visible seulement pendant un événement. N'importe ni pixi.js, ni src/render/,
 * ni src/sim/ (le texte arrive par `read`).
 */
export interface EventBannerHandle {
  update(): void;
  destroy(): void;
}

export function initEventBanner(hud: HTMLElement, read: () => string): EventBannerHandle {
  const el = document.createElement('div');
  el.dataset.forgeEvents = '';
  Object.assign(el.style, {
    padding: '4px 10px',
    border: '2px solid #3d2a14',
    borderRadius: '10px',
    font: 'inherit',
    fontSize: '13px',
    color: '#14161b',
    background: '#f3e3c3',
    opacity: '0.92',
    display: 'none',
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  hud.appendChild(el);
  let shown = '';
  return {
    update() {
      const next = read();
      if (next === shown) return;
      shown = next;
      el.textContent = next;
      el.style.display = next === '' ? 'none' : 'block';
    },
    destroy() {
      el.remove();
    },
  };
}
