/**
 * Arbre des compétences (F2) : écran plein, défilable au doigt. Un nœud par
 * recherche (colonnes par branche, lignes par profondeur), liens vers les
 * prérequis, et fiche du nœud touché. La disposition se déduit des données :
 * ajouter un nœud dans data/research.json suffit.
 * N'écrit jamais le monde : émet `selectResearch`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { RESEARCH_BRANCHES, SPLITTER_ID, TUNNEL_ID, discountedCount, isResearchHidden } from '../core/types';
import type { Command, GameData, ResearchBranch, ResearchDef, ResearchId, ResearchState, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export type ResearchStatus = 'done' | 'active' | 'available' | 'locked';

export function researchStatus(state: Readonly<ResearchState>, def: Readonly<ResearchDef>): ResearchStatus {
  if (state.done.includes(def.id)) return 'done';
  if (!def.requires.every((id) => state.done.includes(id))) return 'locked';
  return state.active === def.id ? 'active' : 'available';
}

/** Déblocages qui ne sont pas des machines. */
const TRANSPORT_NAMES: Readonly<Record<string, string>> = { [SPLITTER_ID]: 'Splitter', [TUNNEL_ID]: 'Tapis souterrain' };

/** Objets demandés par la recherche `id`, avec ce qui a déjà été livré. */
export function costLines(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  id: ResearchId,
): Array<{ name: string; got: number; need: number }> {
  const got = world.research.progress[id] ?? [];
  return (data.balance.research[id] ?? []).map((s) => ({
    name: data.items.find((i) => i.id === s.item)?.name ?? s.item,
    got: got.find((d) => d.item === s.item)?.count ?? 0,
    need: discountedCount(world, id, s.count),
  }));
}

export interface TreeLayout {
  nodes: Array<{ id: ResearchId; col: number; row: number }>;
  /** Branches présentes, de gauche à droite, avec leurs colonnes. */
  branches: Array<{ branch: ResearchBranch; col: number; span: number }>;
  columns: number;
  rows: number;
}

/** Ligne = plus long chemin de prérequis ; colonne = branche, puis ordre du fichier. */
export function treeLayout(research: readonly ResearchDef[]): TreeLayout {
  const byId = new Map(research.map((r) => [r.id, r]));
  const depths = new Map<ResearchId, number>();
  const depth = (id: ResearchId): number => {
    let d = depths.get(id);
    if (d === undefined) {
      d = Math.max(0, ...(byId.get(id)?.requires ?? []).map((need) => depth(need) + 1));
      depths.set(id, d);
    }
    return d;
  };
  const out: TreeLayout = { nodes: [], branches: [], columns: 0, rows: 0 };
  for (const branch of RESEARCH_BRANCHES) {
    const used: number[] = [];
    let span = 0;
    for (const r of research) {
      if (r.branch !== branch) continue;
      const row = depth(r.id);
      const k = used[row] ?? 0;
      used[row] = k + 1;
      span = Math.max(span, k + 1);
      out.rows = Math.max(out.rows, row + 1);
      out.nodes.push({ id: r.id, col: out.columns + k, row });
    }
    if (span > 0) out.branches.push({ branch, col: out.columns, span });
    out.columns += span;
  }
  return out;
}

export const BRANCH_NAMES: Readonly<Record<ResearchBranch, string>> = {
  production: 'Production',
  energie: 'Énergie',
  commerce: 'Commerce',
};

const STATUS_NAMES: Readonly<Record<ResearchStatus, string>> = {
  done: 'Acquise',
  active: 'En cours',
  available: 'Disponible',
  locked: 'Verrouillée',
};
const STATUS_MARKS: Readonly<Record<ResearchStatus, string>> = {
  done: '✓ ',
  active: '▶ ',
  available: '',
  locked: '🔒 ',
};
const STATUS_STYLES: Readonly<Record<ResearchStatus, Partial<CSSStyleDeclaration>>> = {
  done: { background: '#8fe388', color: '#14161b', opacity: '1' },
  active: { background: '#ffc54d', color: '#2b1c0a', opacity: '1' },
  available: { background: '#f3e3c3', color: '#3d2a14', opacity: '1' },
  locked: { background: '#4a4d55', color: '#e8e8e8', opacity: '0.7' },
};

/** Dimensions (px CSS) : trois colonnes tiennent sur un écran de 360 px. */
const CELL_W = 112;
const CELL_H = 124;
const NODE_W = 100;
const NODE_H = 92;
const HEADER_H = 28;
const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export interface ResearchTreeHandle {
  open(): void;
  /** Réaffiche l'état des nœuds et la fiche, si l'écran est ouvert. */
  refresh(): void;
  destroy(): void;
}

export function initResearchTree(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
): ResearchTreeHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration> = {}) => {
    const e = document.createElement(tag);
    Object.assign(e.style, style);
    return e;
  };
  const button = (label: string, onPress: () => void, style: Partial<CSSStyleDeclaration>): HTMLButtonElement => {
    const b = el('button', {
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: FONT,
      touchAction: 'manipulation',
      cursor: 'pointer',
      ...style,
    });
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  const screen = el('div', {
    position: 'fixed',
    top: '0',
    left: '0',
    right: '0',
    bottom: '0',
    zIndex: Z_SCREEN,
    display: 'none',
    flexDirection: 'column',
    boxSizing: 'border-box',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    font: FONT,
    color: '#e8e8e8',
    background: '#1d2027',
    userSelect: 'none',
  });
  screen.dataset.forgeTree = '';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-label', 'Arbre des compétences');

  const header = el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 12px' });
  const title = el('span');
  title.textContent = 'Compétences';
  const close = button('Fermer', () => {
    screen.style.display = 'none';
    visible = false;
  }, { padding: '0 14px', background: '#e8a33d', color: '#14161b' });
  header.appendChild(title);
  header.appendChild(close);

  // Défilement au doigt dans les deux sens (le body bloque les gestes ailleurs).
  const scroll = el('div', {
    flex: '1 1 0',
    minHeight: '0',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    touchAction: 'pan-x pan-y',
  });
  const layout = treeLayout(data.research);
  const board = el('div', {
    position: 'relative',
    width: `${layout.columns * CELL_W}px`,
    height: `${HEADER_H + layout.rows * CELL_H}px`,
    margin: '0 auto',
  });
  for (const b of layout.branches) {
    const label = el('div', {
      position: 'absolute',
      left: `${b.col * CELL_W}px`,
      top: '4px',
      width: `${b.span * CELL_W}px`,
      textAlign: 'center',
      color: '#ffd54a',
    });
    label.textContent = BRANCH_NAMES[b.branch];
    board.appendChild(label);
  }

  const center = new Map(
    layout.nodes.map((n) => [n.id, { x: n.col * CELL_W + CELL_W / 2, y: HEADER_H + n.row * CELL_H + CELL_H / 2 }]),
  );
  // Liens d'abord : les nœuds passent par-dessus.
  const links: Array<{ from: ResearchId; to: ResearchId; line: HTMLElement }> = [];
  for (const def of data.research) {
    const to = center.get(def.id)!;
    for (const need of def.requires) {
      const from = center.get(need);
      if (from === undefined) continue;
      const line = el('div', {
        position: 'absolute',
        left: `${from.x}px`,
        top: `${from.y - 2}px`,
        width: `${Math.hypot(to.x - from.x, to.y - from.y)}px`,
        height: '4px',
        transformOrigin: '0 50%',
        transform: `rotate(${Math.atan2(to.y - from.y, to.x - from.x)}rad)`,
      });
      line.dataset.forgeLink = `${need}>${def.id}`;
      board.appendChild(line);
      links.push({ from: need, to: def.id, line });
    }
  }

  let selected: ResearchId | null = null;
  let visible = false;

  const nodes: Array<{ def: ResearchDef; node: HTMLButtonElement; name: HTMLElement }> = [];
  for (const def of data.research) {
    const c = center.get(def.id)!;
    const node = button('', () => {
      selected = def.id;
      refresh();
    }, {
      position: 'absolute',
      left: `${c.x - NODE_W / 2}px`,
      top: `${c.y - NODE_H / 2}px`,
      width: `${NODE_W}px`,
      height: `${NODE_H}px`,
      padding: '4px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '2px',
      font: '600 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    });
    node.dataset.forgeNode = def.id;
    const symbol = el('span', { fontSize: '32px', lineHeight: '1.1' });
    symbol.textContent = def.symbol;
    symbol.setAttribute('aria-hidden', 'true');
    const name = el('span');
    node.appendChild(symbol);
    node.appendChild(name);
    board.appendChild(node);
    nodes.push({ def, node, name });
  }
  scroll.appendChild(board);

  const sheet = el('div', {
    flex: '0 0 auto',
    maxHeight: '40%',
    overflowY: 'auto',
    touchAction: 'pan-y',
    padding: '10px 16px',
    background: 'rgba(95, 63, 34, 0.97)',
    whiteSpace: 'pre-line',
  });
  const info = el('div');
  info.dataset.forgeNodeInfo = '';
  const start = button('Rechercher', () => {
    if (selected !== null) emit({ type: 'selectResearch', research: selected });
  }, { marginTop: '8px', width: '100%', background: '#e8a33d', color: '#14161b' });
  sheet.appendChild(info);
  sheet.appendChild(start);

  screen.appendChild(header);
  screen.appendChild(scroll);
  screen.appendChild(sheet);
  host.appendChild(screen);

  const hidden = (id: ResearchId): boolean => isResearchHidden(world, data, id);
  const nameOf = (id: ResearchId): string => (hidden(id) ? '??? (à découvrir sur l’île)' : (data.research.find((r) => r.id === id)?.name ?? id));

  const describe = (def: ResearchDef, status: ResearchStatus): string => {
    const machines = def.unlocks.map((id) => data.machines.find((m) => m.id === id)?.name ?? TRANSPORT_NAMES[id] ?? id);
    const next = data.research.filter((r) => r.requires.includes(def.id) && !hidden(r.id)).map((r) => r.name);
    const lines = [`${def.symbol} ${def.name} — ${BRANCH_NAMES[def.branch]} · ${STATUS_NAMES[status]}`];
    if (def.unlocksLevel !== undefined) lines.push(`Débloque : niveau ${def.unlocksLevel} des machines`);
    else lines.push(machines.length > 0 ? `Débloque : ${machines.join(', ')}` : 'Aucune machine : ouvre la suite');
    if (next.length > 0) lines.push(`Mène à : ${next.join(', ')}`);
    const missing = def.requires.filter((id) => !world.research.done.includes(id));
    if (missing.length > 0) lines.push(`Il faut d’abord : ${missing.map(nameOf).join(', ')}`);
    const cost = costLines(world, data, def.id);
    const fragment = world.fragments?.[def.id];
    if (fragment !== undefined) lines.push(`📜 Fragment de plan : coût −${fragment} %`);
    if (status === 'done') lines.push(`Coût : ${cost.map((c) => `${c.name} ${c.need}`).join(' · ')}`);
    else lines.push(`À livrer au labo : ${cost.map((c) => `${c.name} ${c.got}/${c.need}`).join(' · ')}`);
    return lines.join('\n');
  };

  function refresh(): void {
    if (!visible) return;
    const state = world.research;
    for (const { def, node, name } of nodes) {
      const status = researchStatus(state, def);
      node.style.display = hidden(def.id) ? 'none' : 'flex';
      Object.assign(node.style, STATUS_STYLES[status]);
      node.style.outline = def.id === selected ? '3px solid #ffffff' : 'none';
      node.setAttribute('aria-label', `${def.name} : ${STATUS_NAMES[status]}`);
      name.textContent = `${STATUS_MARKS[status]}${def.name}`;
    }
    for (const { from, to, line } of links) {
      line.style.display = hidden(from) || hidden(to) ? 'none' : 'block';
      line.style.background = state.done.includes(from) ? '#8fe388' : '#5a5e68';
    }
    const def = data.research.find((r) => r.id === selected);
    if (def === undefined) return;
    const status = researchStatus(state, def);
    info.textContent = describe(def, status);
    start.style.display = status === 'available' ? 'block' : 'none';
  }

  return {
    open: () => {
      const state = world.research;
      selected =
        state.active ??
        data.research.find((r) => !hidden(r.id) && researchStatus(state, r) === 'available')?.id ??
        data.research[0]?.id ??
        null;
      visible = true;
      screen.style.display = 'flex';
      refresh();
    },
    refresh,
    destroy: () => {
      for (const { el: b, fn } of listeners) b.removeEventListener('click', fn);
      listeners.length = 0;
      screen.remove();
    },
  };
}
