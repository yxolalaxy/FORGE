/**
 * Panneau du mode admin (`?admin`) : or, recherches, île défrichée, commandes
 * clients, outils, énergie illimitée, vitesse.
 * Replié derrière un bouton, à droite, entre le bandeau du haut et le bouton
 * « Nouvelle partie » : il ne recouvre ni la barre d'outils ni le bloc
 * or / marché / énergie. N'écrit jamais le monde : émet des commandes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, WorldState } from '../core/types';
import { TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_TOOLBAR } from './layout';

export interface AdminPanelHandle {
  /** À chaque image : ne touche au DOM que si l'énergie illimitée a changé. */
  update(): void;
  destroy(): void;
}

/** Montants des boutons « + or » (outil de test, pas de l'équilibrage). */
const GOLD_STEPS = [1_000, 100_000] as const;
const SPEEDS = [1, 5, 20] as const;
/** Place laissée en haut au bandeau de recherche (px CSS). */
const TOP_PX = 96;

const FONT = '600 14px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function initAdminPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  emit: (cmd: Command) => void,
  setSpeed: (speed: number) => void,
): AdminPanelHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      flex: '0 0 auto',
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 10px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: FONT,
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      pointerEvents: 'auto',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  // Le conteneur ne capte aucun geste : seuls les boutons et le panneau le font.
  const root = document.createElement('div');
  root.dataset.forgeAdmin = '';
  Object.assign(root.style, {
    position: 'fixed',
    top: `calc(${TOP_PX}px + env(safe-area-inset-top, 0px))`,
    bottom: `calc(${TOOLBAR_HEIGHT_PX + TOUCH_TARGET_PX + 16}px + env(safe-area-inset-bottom, 0px))`,
    right: 'calc(4px + env(safe-area-inset-right, 0px))',
    zIndex: Z_TOOLBAR,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
    pointerEvents: 'none',
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const panel = document.createElement('div');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Actions admin');
  Object.assign(panel.style, {
    display: 'none',
    flexDirection: 'column',
    gap: '6px',
    width: '176px',
    minHeight: '0',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    touchAction: 'pan-y',
    pointerEvents: 'auto',
    padding: '8px',
    boxSizing: 'border-box',
    borderRadius: '12px',
    background: 'rgba(20, 22, 27, 0.92)',
  } satisfies Partial<CSSStyleDeclaration>);

  let open = false;
  const toggle = button('Admin', () => {
    open = !open;
    panel.style.display = open ? 'flex' : 'none';
    toggle.setAttribute('aria-expanded', String(open));
  });
  toggle.setAttribute('aria-expanded', 'false');

  for (const amount of GOLD_STEPS) {
    panel.appendChild(button(`+${amount.toLocaleString('fr-FR')} or`, () => emit({ type: 'adminAddGold', amount })));
  }
  panel.appendChild(button('Tout débloquer', () => emit({ type: 'adminUnlockAll' })));
  panel.appendChild(button('Nouveau passage marchand', () => emit({ type: 'adminMerchant', now: Date.now() })));
  panel.appendChild(button('Événements naturels', () => emit({ type: 'adminEvent', now: Date.now() })));
  panel.appendChild(button('Toutes les recherches', () => emit({ type: 'adminUnlockResearch' })));
  panel.appendChild(button('Défricher toute l’île', () => emit({ type: 'adminClearIsland' })));
  panel.appendChild(button('Nouvelle commande', () => emit({ type: 'adminOrder', action: 'offer' })));
  panel.appendChild(button('Honorer la commande', () => emit({ type: 'adminOrder', action: 'complete' })));
  panel.appendChild(button('Toutes les trouvailles (+1)', () => emit({ type: 'adminAddFinds' })));
  panel.appendChild(button('Finir les projets', () => emit({ type: 'adminCompleteProjects' })));
  const tools = button('', () => emit({ type: 'adminSetTools', enabled: !world.admin?.tools }));
  panel.appendChild(tools);
  const power = button('', () => emit({ type: 'adminSetUnlimitedPower', enabled: !world.admin?.unlimitedPower }));
  panel.appendChild(power);

  const speeds = document.createElement('div');
  Object.assign(speeds.style, { display: 'flex', gap: '4px', flex: '0 0 auto' } satisfies Partial<CSSStyleDeclaration>);
  const speedButtons: HTMLButtonElement[] = [];
  const select = (speed: number): void => {
    SPEEDS.forEach((s, i) => {
      const b = speedButtons[i]!;
      b.setAttribute('aria-pressed', String(s === speed));
      b.style.background = s === speed ? '#ffc54d' : '#f3e3c3';
    });
  };
  for (const s of SPEEDS) {
    const b = button(`×${s}`, () => {
      setSpeed(s);
      select(s);
    });
    b.style.flex = '1 1 0';
    b.style.padding = '0';
    speedButtons.push(b);
    speeds.appendChild(b);
  }
  select(1);
  panel.appendChild(speeds);

  root.appendChild(toggle);
  root.appendChild(panel);
  host.appendChild(root);

  let shown: boolean | null = null;
  let shownTools: boolean | null = null;
  const update = (): void => {
    const given = world.admin?.tools === true;
    if (given !== shownTools) {
      shownTools = given;
      tools.textContent = `Tous les outils : ${given ? 'oui' : 'non'}`;
      tools.setAttribute('aria-pressed', String(given));
    }
    const on = world.admin?.unlimitedPower === true;
    if (on === shown) return;
    shown = on;
    power.textContent = `Énergie illimitée : ${on ? 'oui' : 'non'}`;
    power.setAttribute('aria-pressed', String(on));
  };
  update();

  return {
    update,
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      root.remove();
    },
  };
}
