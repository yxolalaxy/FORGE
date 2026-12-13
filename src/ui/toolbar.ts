/**
 * Barre d'outils (F1.1, F1.2) : HTML/CSS fixé en bas d'écran, au-dessus du
 * canvas, jouable au pouce. Boutons : Bloc, Tapis, une machine par `MachineDef`
 * (depuis les données), Tourner, Démolir. Tourner règle le sens de l'outil
 * Tapis (case posée seule) comme celui de l'outil machine. Choisit l'outil courant (`BuildTool`, état de
 * vue) et le transmet par `onToolChange` ; n'émet jamais de commande et ne lit
 * jamais le monde. N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { BuildTool, Direction, GameData, MachineId } from '../core/types';
import { TOOLBAR_PADDING_PX, TOUCH_TARGET_PX, Z_TOOLBAR } from './layout';

export interface ToolbarHandle {
  getTool(): BuildTool;
  /** Machines verrouillées (F1.4) : bouton grisé, un appui ne les choisit pas. */
  setLocked(ids: readonly MachineId[]): void;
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

const COLOR_BG = 'rgba(20, 22, 27, 0.92)';
const COLOR_BUTTON = '#2a2e37';
const COLOR_BUTTON_ACTIVE = '#e8a33d';
const COLOR_TEXT = '#e8e8e8';
const COLOR_TEXT_ACTIVE = '#14161b';

export function initToolbar(
  host: HTMLElement,
  data: Readonly<GameData>,
  onToolChange: (tool: BuildTool) => void,
  onLockedPress: () => void = () => {},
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

  const makeButton = (label: string, onPress: () => void): HTMLButtonElement => {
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
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: `0 ${BUTTON_SIDE_PADDING_PX}px`,
      border: '0',
      borderRadius: '10px',
      font: '600 14px/1.1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      color: COLOR_TEXT,
      background: COLOR_BUTTON,
      touchAction: 'manipulation',
      whiteSpace: 'normal',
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

  const blockButton = makeButton('Bloc', () => select({ kind: 'block' }));
  const beltButton = makeButton('Tapis', () => select({ kind: 'belt', dir }));

  let locked: ReadonlySet<MachineId> = new Set();
  const machineButtons: Array<{ id: MachineId; name: string; oriented: boolean; button: HTMLButtonElement }> = [];
  for (const def of data.machines) {
    const id = def.id;
    const button = makeButton(def.name, () => {
      if (locked.has(id)) onLockedPress();
      else select({ kind: 'machine', machine: id, dir });
    });
    // Le labo n'a pas de côté de sortie : ni flèche, ni rotation.
    machineButtons.push({ id, name: def.name, oriented: def.kind !== 'lab', button });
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

  const demolishButton = makeButton('Démolir', () => select({ kind: 'demolish' }));

  const setPressed = (b: HTMLButtonElement, pressed: boolean): void => {
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.style.background = pressed ? COLOR_BUTTON_ACTIVE : COLOR_BUTTON;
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
      m.button.textContent = active && m.oriented ? `${name} ${DIRECTION_ARROWS[dir]}` : name;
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
    setLocked: (ids) => {
      locked = new Set(ids);
      refresh();
    },
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      bar.remove();
    },
  };
}
