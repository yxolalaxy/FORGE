/**
 * Barre de construction (HTML/CSS en bas d'écran, jouable au pouce).
 * - Barre : « Construire » (menu), Tapis (toujours là), jusqu'à 2 constructions
 *   récentes, Démolir, et « Terminer » en mode construction.
 * - Variantes : tant qu'un tapis, splitter ou souterrain est choisi, une
 *   rangée au-dessus de la barre passe de l'un à l'autre en un appui.
 * - Menu : toutes les constructions sur un seul écran, rangées par catégories ;
 *   un appui choisit et referme.
 * Choisir une construction ouvre le mode construction ; la rappuyer ou
 * « Terminer » en sort (outil `none`). La rotation se fait en tapant la
 * construction posée (src/input) : `setDirection` garde l'outil au même sens.
 * N'émet jamais de commande et ne lit jamais le monde. N'importe ni pixi.js,
 * ni src/render/, ni src/sim/.
 */
import { SPLITTER_ID, TUNNEL_ID } from '../core/types';
import type { Blueprint, BuildTool, Direction, GameData, MachineDef, MachineId } from '../core/types';
import {
  TOOL_BUTTON_HEIGHT_PX,
  TOOLBAR_HEIGHT_PX,
  TOOLBAR_PADDING_PX,
  TOUCH_TARGET_PX,
  STRIP_VAR,
  Z_MENU,
  Z_TOOLBAR,
} from './layout';
import { formatGold } from './market';

export interface ToolbarHandle {
  getTool(): BuildTool;
  /** Sens de la prochaine pose (suit la dernière rotation faite sur la carte). */
  setDirection(dir: Direction): void;
  /** Passe à la pose du plan qui vient d'être copié. */
  startPaste(blueprint: Blueprint): void;
  /** Masque la barre et le menu (vue énergie : elle a ses propres outils). */
  setVisible(visible: boolean): void;
  /** Machines verrouillées (F1.4) : bouton grisé, un appui ne les choisit pas. */
  setLocked(ids: readonly MachineId[]): void;
  /**
   * Prix de chaque machine (0 : gratuit), affiché au survol et sur l'outil
   * choisi ; bouton en rouge si le solde `gold` ne suffit pas.
   */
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
    case 'none':
    case 'tunnel':
    case 'block':
    case 'demolish':
    case 'inspect':
    case 'cable':
    case 'cableErase':
    case 'copy':
      return b.kind === a.kind;
    case 'paste':
      return b.kind === 'paste' && a.blueprint === b.blueprint;
    case 'machine':
      return b.kind === 'machine' && a.machine === b.machine && a.dir === b.dir;
    case 'belt':
    case 'splitter':
      return b.kind === a.kind && a.dir === b.dir;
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
/** Largeur d'un bouton de variante : les trois laissent la place à « ↺ » à 360 px. */
const VARIANT_WIDTH_PX = 92;

const COLOR_BG = 'linear-gradient(#8a5f36, #5f3f22)';
const COLOR_BUTTON = '#f3e3c3';
const COLOR_BUTTON_ACTIVE = '#ffc54d';
const COLOR_TEXT = '#3d2a14';
const COLOR_TEXT_ACTIVE = '#2b1c0a';
const COLOR_TOO_EXPENSIVE = '#a01818';
/** Hauteur réservée à l'image dans un bouton (px CSS). */
const ICON_HEIGHT_PX = 40;

/** Nombre de raccourcis dans la barre : le tapis, puis les constructions récentes. */
export const QUICK_SLOTS = 3;

/** Le tapis et ses variantes : toujours à portée, jamais parmi les récentes. */
const BELT_KEYS: readonly string[] = ['belt', SPLITTER_ID, TUNNEL_ID];

/** Catégories du menu, dans l'ordre d'affichage. */
const CATEGORIES: ReadonlyArray<{ title: string; kinds: ReadonlyArray<MachineDef['kind']> }> = [
  { title: 'Extraction', kinds: ['extractor'] },
  { title: 'Fabrication', kinds: ['crafter'] },
  { title: 'Stockage', kinds: ['storage'] },
  { title: 'Énergie', kinds: ['generator'] },
  { title: 'Commerce et science', kinds: ['seller', 'lab'] },
];

/** Une construction proposée : clé = 'belt', 'block' ou id de machine. */
interface Entry {
  key: string;
  name: string;
  /** Vrai si la pose a un sens (flèche affichée). */
  oriented: boolean;
  /** Id de machine, sinon null (transport). */
  machine: MachineId | null;
  /** Id cité par la recherche qui débloque la construction, sinon null. */
  lock: string | null;
}

export function initToolbar(
  host: HTMLElement,
  data: Readonly<GameData>,
  onToolChange: (tool: BuildTool) => void,
  onLockedPress: () => void = () => {},
  /** Image de chaque bouton : clés 'block', 'belt', 'demolish' ou id de machine. */
  icons: Readonly<Record<string, string>> = {},
): ToolbarHandle {
  let tool: BuildTool = { kind: 'none' };
  /** Orientation de la prochaine pose, conservée d'une construction à l'autre. */
  let dir: Direction = DEFAULT_TOOL_DIRECTION;
  let locked: ReadonlySet<MachineId> = new Set();
  let prices: Readonly<Record<MachineId, number>> = {};
  let balance = 0;

  const transport: Entry[] = [
    { key: 'belt', name: 'Tapis', oriented: true, machine: null, lock: null },
    { key: SPLITTER_ID, name: 'Splitter', oriented: true, machine: null, lock: SPLITTER_ID },
    { key: TUNNEL_ID, name: 'Souterrain\n(glisser)', oriented: false, machine: null, lock: TUNNEL_ID },
    { key: 'block', name: 'Bloc', oriented: false, machine: null, lock: null },
  ];
  const sections: Array<{ title: string; entries: Entry[] }> = [{ title: 'Transport', entries: transport }];
  for (const cat of CATEGORIES) {
    const entries = data.machines
      .filter((d) => cat.kinds.includes(d.kind))
      .map((d): Entry => ({ key: d.id, name: d.emoji ? `${d.emoji} ${d.name}` : d.name, oriented: d.kind === 'extractor' || d.kind === 'crafter' || d.kind === 'storage', machine: d.id, lock: d.id }));
    if (entries.length > 0) sections.push({ title: cat.title, entries });
  }
  sections.push({ title: 'Plans', entries: [{ key: 'copy', name: 'Copier\nune zone', oriented: false, machine: null, lock: null }] });
  const byKey = new Map(sections.flatMap((s) => s.entries).map((e) => [e.key, e]));

  const keyOf = (t: BuildTool): string | null =>
    t.kind === 'machine' ? t.machine : t.kind === 'paste' ? 'copy' : byKey.has(t.kind) ? t.kind : null;
  const toolOf = (e: Entry): BuildTool => {
    if (e.machine !== null) return { kind: 'machine', machine: e.machine, dir };
    if (e.key === SPLITTER_ID) return { kind: 'splitter', dir };
    if (e.key === TUNNEL_ID) return { kind: 'tunnel' };
    if (e.key === 'copy') return { kind: 'copy' };
    return e.key === 'block' ? { kind: 'block' } : { kind: 'belt', dir };
  };
  /** Raccourcis (position stable) et leur ordre d'usage, du plus ancien au plus récent. */
  const quick: string[] = ['belt'];
  const usage: string[] = [];
  const remember = (key: string): void => {
    if (BELT_KEYS.includes(key)) return;
    if (!quick.includes(key)) {
      if (quick.length < QUICK_SLOTS) quick.push(key);
      else quick[quick.indexOf(usage.find((k) => quick.includes(k)) as string)] = key;
    }
    const at = usage.indexOf(key);
    if (at >= 0) usage.splice(at, 1);
    usage.push(key);
  };

  const listeners: Array<{ el: HTMLElement; type: string; fn: () => void }> = [];
  const listen = (el: HTMLElement, type: string, fn: () => void): void => {
    el.addEventListener(type, fn);
    listeners.push({ el, type, fn });
  };
  /** Bouton sous le pointeur (souris, ou doigt posé) : il montre son prix. */
  let hovered: HTMLElement | null = null;
  const makeButton = (parent: HTMLElement, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    Object.assign(b.style, {
      flex: '1 1 0',
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOOL_BUTTON_HEIGHT_PX}px`,
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center 4px',
      backgroundSize: `auto ${ICON_HEIGHT_PX - 4}px`,
      border: '2px solid #3d2a14',
      borderRadius: '12px',
      boxShadow: '0 3px 0 #3d2a14',
      font: '700 12px/1.15 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      color: COLOR_TEXT,
      backgroundColor: COLOR_BUTTON,
      touchAction: 'manipulation',
      whiteSpace: 'pre-line',
      overflowWrap: 'anywhere',
      textAlign: 'center',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    listen(b, 'click', onPress);
    listen(b, 'pointerenter', () => {
      hovered = b;
      refresh();
    });
    listen(b, 'pointerleave', () => {
      if (hovered !== b) return;
      hovered = null;
      refresh();
    });
    parent.appendChild(b);
    return b;
  };
  const setIcon = (b: HTMLButtonElement, key: string): void => {
    const icon = icons[key];
    b.style.backgroundImage = icon ? `url("${icon}")` : 'none';
    b.style.padding = `${icon ? ICON_HEIGHT_PX : 0}px ${BUTTON_SIDE_PADDING_PX}px 4px`;
  };
  const paint = (b: HTMLButtonElement, pressed: boolean): void => {
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.style.backgroundColor = pressed ? COLOR_BUTTON_ACTIVE : COLOR_BUTTON;
    b.style.color = pressed ? COLOR_TEXT_ACTIVE : COLOR_TEXT;
  };
  /** Libellé, prix, verrou et état d'un bouton de construction. */
  const dress = (b: HTMLButtonElement, e: Entry): void => {
    const active = keyOf(tool) === e.key;
    paint(b, active);
    const isLocked = e.lock !== null && locked.has(e.lock);
    const price = e.machine === null ? undefined : prices[e.machine];
    const arrow = active && e.oriented ? ` ${DIRECTION_ARROWS[dir]}` : '';
    const tag = price === undefined || !(active || b === hovered) ? '' : `\n${price === 0 ? 'gratuit' : formatGold(price)}`;
    b.textContent = `${e.name}${isLocked ? ' 🔒' : ''}${arrow}${tag}`;
    setIcon(b, e.key);
    if (price !== undefined && price > balance) b.style.color = COLOR_TOO_EXPENSIVE;
    b.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
    b.style.opacity = isLocked ? '0.55' : '1';
  };

  // --- Menu ----------------------------------------------------------------
  const menu = document.createElement('div');
  menu.dataset.forgeBuildMenu = '';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Construire');
  Object.assign(menu.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: `calc(${TOOLBAR_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`,
    zIndex: Z_MENU,
    display: 'none',
    maxHeight: '65vh',
    overflowY: 'auto',
    padding: `${TOOLBAR_PADDING_PX}px`,
    background: 'rgba(95, 63, 34, 0.97)',
    borderTop: '3px solid #3d2a14',
    boxSizing: 'border-box',
    touchAction: 'pan-y',
    overscrollBehavior: 'contain',
    userSelect: 'none',
    font: '700 13px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#f3e3c3',
  } satisfies Partial<CSSStyleDeclaration>);
  const hint = document.createElement('div');
  hint.textContent = 'Astuce : tape une construction posée pour la tourner.';
  hint.style.fontWeight = '600';
  menu.appendChild(hint);

  let menuOpen = false;
  let visible = true;
  const menuButtons: Array<{ entry: Entry; button: HTMLButtonElement }> = [];

  const select = (next: BuildTool): void => {
    const changed = !sameTool(tool, next);
    tool = next;
    menuOpen = false;
    refresh();
    if (changed) onToolChange({ ...tool });
  };
  const choose = (e: Entry): void => {
    if (e.lock !== null && locked.has(e.lock)) {
      onLockedPress();
      return;
    }
    remember(e.key);
    select(toolOf(e));
  };

  for (const section of sections) {
    const title = document.createElement('div');
    title.textContent = section.title;
    title.style.margin = '8px 0 4px';
    menu.appendChild(title);
    const grid = document.createElement('div');
    Object.assign(grid.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))',
      gap: '6px',
    } satisfies Partial<CSSStyleDeclaration>);
    menu.appendChild(grid);
    for (const entry of section.entries) menuButtons.push({ entry, button: makeButton(grid, () => choose(entry)) });
  }

  // --- Barre ---------------------------------------------------------------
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
    padding: `${TOOLBAR_PADDING_PX}px`,
    paddingLeft: `calc(${TOOLBAR_SIDE_PADDING_PX}px + env(safe-area-inset-left, 0px))`,
    paddingRight: `calc(${TOOLBAR_SIDE_PADDING_PX}px + env(safe-area-inset-right, 0px))`,
    paddingBottom: `calc(${TOOLBAR_PADDING_PX}px + env(safe-area-inset-bottom, 0px))`,
    background: COLOR_BG,
    userSelect: 'none',
    boxSizing: 'border-box',
  } satisfies Partial<CSSStyleDeclaration>);

  const openButton = makeButton(bar, () => {
    menuOpen = !menuOpen;
    refresh();
  });
  openButton.textContent = '🔨\nConstruire';
  openButton.setAttribute('aria-haspopup', 'dialog');
  const quickButtons = Array.from({ length: QUICK_SLOTS }, (_, slot) =>
    makeButton(bar, () => {
      const e = byKey.get(quick[slot] ?? '');
      if (e === undefined) return;
      if (keyOf(tool) === e.key) select({ kind: 'none' });
      else choose(e);
    }),
  );
  const demolishButton = makeButton(bar, () => select(tool.kind === 'demolish' ? { kind: 'none' } : { kind: 'demolish' }));
  demolishButton.textContent = 'Démolir';
  setIcon(demolishButton, 'demolish');
  setIcon(openButton, '');
  const doneButton = makeButton(bar, () => select({ kind: 'none' }));
  doneButton.textContent = '✓\nTerminer';
  setIcon(doneButton, '');

  // --- Variantes du tapis ---------------------------------------------------
  const variants = document.createElement('div');
  variants.setAttribute('role', 'toolbar');
  variants.setAttribute('aria-label', 'Variantes du tapis');
  variants.dataset.forgeBeltVariants = '';
  Object.assign(variants.style, {
    position: 'fixed',
    left: 'calc(4px + env(safe-area-inset-left, 0px))',
    bottom: `calc(${TOOLBAR_HEIGHT_PX + 8}px + env(safe-area-inset-bottom, 0px))`,
    zIndex: Z_TOOLBAR,
    display: 'none',
    gap: `${TOOLBAR_GAP_PX}px`,
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const variantButtons = BELT_KEYS.map((key) => {
    const entry = byKey.get(key) as Entry;
    const button = makeButton(variants, () => choose(entry));
    button.style.flex = '0 0 auto';
    button.style.width = `${VARIANT_WIDTH_PX}px`;
    button.style.minHeight = `${TOUCH_TARGET_PX}px`;
    return { entry, button };
  });

  function refresh(): void {
    const onBelt = BELT_KEYS.includes(keyOf(tool) ?? '');
    variants.style.display = visible && !menuOpen && onBelt ? 'flex' : 'none';
    for (const v of variantButtons) {
      dress(v.button, v.entry);
      // Rangée basse : texte seul.
      v.button.style.backgroundImage = 'none';
      v.button.style.padding = `0 ${BUTTON_SIDE_PADDING_PX}px`;
    }
    // Les indicateurs et les messages remontent au-dessus de la rangée.
    host.style.setProperty?.(STRIP_VAR, variants.style.display === 'none' ? '0px' : `${TOUCH_TARGET_PX + 8}px`);
    menu.style.display = visible && menuOpen ? 'block' : 'none';
    bar.style.display = visible ? 'flex' : 'none';
    for (const m of menuButtons) dress(m.button, m.entry);
    quickButtons.forEach((b, slot) => {
      const e = byKey.get(quick[slot] ?? '');
      b.style.display = e === undefined ? 'none' : 'block';
      if (e !== undefined) dress(b, e);
    });
    paint(openButton, menuOpen);
    openButton.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
    paint(demolishButton, tool.kind === 'demolish');
    paint(doneButton, false);
    doneButton.style.display = tool.kind === 'none' ? 'none' : 'block';
  }

  refresh();
  host.appendChild(menu);
  host.appendChild(variants);
  host.appendChild(bar);

  return {
    getTool: () => ({ ...tool }),
    setDirection: (next) => {
      dir = next;
      if (tool.kind === 'machine' || tool.kind === 'belt' || tool.kind === 'splitter') select({ ...tool, dir });
    },
    startPaste: (blueprint) => select({ kind: 'paste', blueprint }),
    setVisible: (next) => {
      visible = next;
      menuOpen = false;
      refresh();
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
      for (const { el, type, fn } of listeners) el.removeEventListener(type, fn);
      listeners.length = 0;
      menu.remove();
      variants.remove();
      bar.remove();
    },
  };
}
