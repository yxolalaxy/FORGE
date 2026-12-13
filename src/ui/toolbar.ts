/**
 * Barre d'outils (F1.1, F1.2) : HTML/CSS fixé en bas d'écran, au-dessus du
 * canvas, jouable au pouce. Boutons : Bloc, Tapis, une machine par `MachineDef`
 * (depuis les données), Tourner, Démolir. Tourner règle le sens de l'outil
 * Tapis (case posée seule) comme celui de l'outil machine. Choisit l'outil courant (`BuildTool`, état de
 * vue) et le transmet par `onToolChange` ; n'émet jamais de commande et ne lit
 * jamais le monde. N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { BuildTool, Direction, GameData, MachineId } from '../core/types';
import {
  TOOL_BUTTON_HEIGHT_PX,
  TOOLBAR_PADDING_PX,
  TOUCH_TARGET_PX,
  Z_TOOLBAR,
} from './layout';
import { formatGold } from './market';

export interface ToolbarHandle {
  getTool(): BuildTool;
  /** Masque la barre (vue énergie : elle a ses propres outils). */
  setVisible(visible: boolean): void;
  /** Machines verrouillées (F1.4) : bouton grisé, un appui ne les choisit pas. */
  setLocked(ids: readonly MachineId[]): void;
  /** Prix affiché sous chaque machine (0 : gratuit) ; en rouge si le solde `gold` ne suffit pas. */
  setPrices(prices: Readonly<Record<MachineId, number>>, gold: number): void;
  destroy(): void;
}

/** Orientation par défaut d'une machine ou d'un tapis : 1 = est. */
export const DEFAULT_TOOL_DIRECTION: Direction = 1;

/** Flèche affichée pour chaque côté de sortie (N, E, S, O). */
export const DIRECTION_ARROWS: readonly [string, string, string, string] = ['↑', '→', '↓', '←'];

/** Nom français de chaque côté de sortie, article élidé inclus (lecteurs d'écran). */
const DIRECTION_NAMES: readonly [string, string, string, string] = ['le nord', "l'est", 'le sud', "l'ouest"];

/** Rotation horaire : 0 → 1 → 2 → 3 → 0. */
export function rotateDirection(dir: Direction): Direction {
  return ((dir + 1) % 4) as Direction;
}

/** Vrai si deux outils sont identiques. */
export function sameTool(a: Readonly<BuildTool>, b: Readonly<BuildTool>): boolean {
  switch (a.kind) {
    case 'block':
    case 'demolish':
    case 'inspect':
    case 'cable':
    case 'cableErase':
      return b.kind === a.kind;
    case 'machine':
      return b.kind === 'machine' && a.machine === b.machine && a.dir === b.dir;
    case 'belt':
      return b.kind === 'belt' && a.dir === b.dir;
    default: {
      const never: never = a;
      return never;
    }
  }
}

/** Espacement entre boutons et marges latérales de la barre (px CSS) : compacts pour 360 px. */
const TOOLBAR_GAP_PX = 4;
const TOOLBAR_SIDE_PADDING_PX = 6;
const BUTTON_SIDE_PADDING_PX = 6;

const COLOR_BG = 'linear-gradient(#8a5f36, #5f3f22)';
const COLOR_BUTTON = '#f3e3c3';
const COLOR_BUTTON_ACTIVE = '#ffc54d';
const COLOR_TEXT = '#3d2a14';
const COLOR_TEXT_ACTIVE = '#2b1c0a';
const COLOR_TOO_EXPENSIVE = '#a01818';
/** Hauteur réservée à l'image dans un bouton (px CSS). */
const ICON_HEIGHT_PX = 40;

export function initToolbar(
  host: HTMLElement,
  data: Readonly<GameData>,
  onToolChange: (tool: BuildTool) => void,
  onLockedPress: () => void = () => {},
  /** Image de chaque bouton : clés 'block', 'belt', 'demolish' ou id de machine. */
  icons: Readonly<Record<string, string>> = {},
): ToolbarHandle {
  let tool: BuildTool = { kind: 'block' };
  /** Orientation mémorisée, conservée quand on change de machine. */
  let dir: Direction = DEFAULT_TOOL_DIRECTION;

  const bar = document.createElement('div');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Outils de construction');
  bar.dataset.forgeToolbar = '';
  Object.assign(bar.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: '0',
    zIndex: Z_TOOLBAR,
    display: 'flex',
    gap: `${TOOLBAR_GAP_PX}px`,
    alignItems: 'center',
    justifyContent: 'safe center',
    overflowX: 'auto',
    overflowY: 'hidden',
    padding: `${TOOLBAR_PADDING_PX}px`,
    paddingLeft: `calc(${TOOLBAR_SIDE_PADDING_PX}px + env(safe-area-inset-left, 0px))`,
    paddingRight: `calc(${TOOLBAR_SIDE_PADDING_PX}px + env(safe-area-inset-right, 0px))`,
    paddingBottom: `calc(${TOOLBAR_PADDING_PX}px + env(safe-area-inset-bottom, 0px))`,
    background: COLOR_BG,
    // Défilement horizontal autorisé si beaucoup de machines ; aucun geste
    // ne remonte au canvas (la barre n'en est pas un descendant).
    touchAction: 'pan-x',
    overscrollBehavior: 'contain',
    userSelect: 'none',
    boxSizing: 'border-box',
  } satisfies Partial<CSSStyleDeclaration>);

  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];

  const makeButton = (label: string, onPress: () => void, icon?: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    // Compact pour tenir à 360 px : les boutons partagent la largeur
    // (flex 1 1 auto) et un libellé trop long passe sur deux lignes (le
    // bouton garde sa hauteur de cible tactile) ; défilement horizontal en
    // dernier recours seulement (beaucoup de machines).
    Object.assign(b.style, {
      flex: '1 1 auto',
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOOL_BUTTON_HEIGHT_PX}px`,
      padding: `${icons[icon ?? ''] ? ICON_HEIGHT_PX : 0}px ${BUTTON_SIDE_PADDING_PX}px 4px`,
      backgroundImage: icons[icon ?? ''] ? `url("${icons[icon ?? '']}")` : 'none',
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center 4px',
      backgroundSize: `auto ${ICON_HEIGHT_PX - 4}px`,
      border: '2px solid #3d2a14',
      borderRadius: '12px',
      boxShadow: '0 3px 0 #3d2a14',
      font: '700 13px/1.1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      color: COLOR_TEXT,
      backgroundColor: COLOR_BUTTON,
      touchAction: 'manipulation',
      whiteSpace: 'pre-line',
      overflowWrap: 'normal',
      textAlign: 'center',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    bar.appendChild(b);
    return b;
  };

  const select = (next: BuildTool): void => {
    if (sameTool(tool, next)) return;
    tool = next;
    refresh();
    onToolChange({ ...tool });
  };

  const blockButton = makeButton('Bloc', () => select({ kind: 'block' }), 'block');
  const beltButton = makeButton('Tapis', () => select({ kind: 'belt', dir }), 'belt');

  let locked: ReadonlySet<MachineId> = new Set();
  let prices: Readonly<Record<MachineId, number>> = {};
  let balance = 0;
  const machineButtons: Array<{ id: MachineId; name: string; oriented: boolean; button: HTMLButtonElement }> = [];
  for (const def of data.machines) {
    const id = def.id;
    const button = makeButton(def.name, () => {
      if (locked.has(id)) onLockedPress();
      else select({ kind: 'machine', machine: id, dir });
    }, id);
    // Labo et comptoir n'ont pas de côté de sortie : ni flèche, ni rotation.
    machineButtons.push({ id, name: def.name, oriented: def.kind === 'extractor' || def.kind === 'crafter', button });
  }

  const rotateButton = makeButton('', () => {
    dir = rotateDirection(dir);
    if (tool.kind === 'machine') {
      select({ kind: 'machine', machine: tool.machine, dir });
    } else if (tool.kind === 'belt') {
      select({ kind: 'belt', dir });
    } else {
      refresh();
    }
  });

  const demolishButton = makeButton('Démolir', () => select({ kind: 'demolish' }), 'demolish');

  const setPressed = (b: HTMLButtonElement, pressed: boolean): void => {
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.style.backgroundColor = pressed ? COLOR_BUTTON_ACTIVE : COLOR_BUTTON;
    b.style.color = pressed ? COLOR_TEXT_ACTIVE : COLOR_TEXT;
  };

  function refresh(): void {
    setPressed(blockButton, tool.kind === 'block');
    setPressed(demolishButton, tool.kind === 'demolish');
    const beltActive = tool.kind === 'belt';
    setPressed(beltButton, beltActive);
    beltButton.textContent = beltActive ? `Tapis ${DIRECTION_ARROWS[dir]}` : 'Tapis';
    for (const m of machineButtons) {
      const active = tool.kind === 'machine' && tool.machine === m.id;
      setPressed(m.button, active);
      const isLocked = locked.has(m.id);
      const name = isLocked ? `${m.name} 🔒` : m.name;
      const price = prices[m.id];
      const tag = price === undefined ? '' : `\n${price === 0 ? 'gratuit' : formatGold(price)}`;
      m.button.textContent = `${active && m.oriented ? `${name} ${DIRECTION_ARROWS[dir]}` : name}${tag}`;
      if (price !== undefined && price > balance) m.button.style.color = COLOR_TOO_EXPENSIVE;
      m.button.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
      m.button.style.opacity = isLocked ? '0.55' : '1';
    }
    const arrow = DIRECTION_ARROWS[dir];
    rotateButton.textContent = `Tourner ${arrow}`;
    rotateButton.setAttribute('aria-label', `Tourner (sens vers ${DIRECTION_NAMES[dir]})`);
    // Tourner ne s'applique qu'aux outils machine et Tapis : atténué ailleurs,
    // mais reste pressable pour régler l'orientation à l'avance.
    const rotates =
      tool.kind === 'belt' || machineButtons.some((m) => tool.kind === 'machine' && m.id === tool.machine && m.oriented);
    rotateButton.style.opacity = rotates ? '1' : '0.55';
  }

  refresh();
  host.appendChild(bar);

  return {
    getTool: () => ({ ...tool }),
    setVisible: (visible) => {
      bar.style.display = visible ? 'flex' : 'none';
    },
    setLocked: (ids) => {
      locked = new Set(ids);
      refresh();
    },
    setPrices: (next, gold) => {
      prices = next;
      balance = gold;
      refresh();
    },
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      bar.remove();
    },
  };
}
