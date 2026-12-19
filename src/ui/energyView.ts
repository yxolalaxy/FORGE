/**
 * Vue énergie : bouton de bascule dans la colonne d'indicateurs, barre d'outils
 * des câbles (à la place de la barre de construction) et fiche du réseau
 * touché. N'écrit jamais le monde : les câbles passent par les gestes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { machineCovers } from '../core/types';
import type { GameData, PowerQuery, TileCoord, WorldState } from '../core/types';
import { iconText } from './artwork';
import { TOOL_BUTTON_HEIGHT_PX, TOOLBAR_HEIGHT_PX, TOOLBAR_PADDING_PX, TOUCH_TARGET_PX, Z_TOOLBAR } from './layout';
import { formatGold } from './market';

export type EnergyViewMode = 'inspect' | 'cable' | 'cableErase';

export interface EnergyViewHandle {
  /** Case touchée dans la vue : la fiche décrit son réseau. */
  inspect(tile: TileCoord): void;
  isOpen(): boolean;
  /** À chaque image : ne touche au DOM que si la fiche change. */
  update(): void;
  destroy(): void;
}

/** Fiche du réseau (et de la machine) de la case `tile`. */
export function networkText(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  power: PowerQuery,
  tile: TileCoord,
): string {
  const nameOf = (id: string): string => data.machines.find((d) => d.id === id)?.name ?? id;
  const m = world.machines.find((o) => machineCovers(o, tile.x, tile.y));
  const net = power.networkAt(tile.x, tile.y);
  const lines: string[] = [];
  if (m !== undefined) lines.push(nameOf(m.machine));
  if (net === null) {
    lines.push(m === undefined ? 'Aucun câble ici' : 'Non reliée : tire un câble depuis une source');
  } else {
    lines.push(net.source === null ? 'Réseau sans source' : `Réseau : ${nameOf(net.source)}`);
    lines.push(`Demande ${net.demandKw} kW · offre ${net.capacityKw} kW`);
    if (net.demandKw > net.suppliedKw) {
      lines.push(`Ralenti à ${Math.floor((net.suppliedKw * 100) / net.demandKw)} %`);
    }
  }
  return lines.join('\n');
}

export function initEnergyView(
  host: HTMLElement,
  hud: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  power: PowerQuery,
  /** Appelée à chaque changement de mode ; null : vue fermée. */
  onMode: (mode: EnergyViewMode | null) => void,
): EnergyViewHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 10px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: '700 13px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      whiteSpace: 'pre-line',
      color: '#14161b',
      background: '#f3e3c3',
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  const bar = document.createElement('div');
  bar.dataset.forgeEnergyBar = '';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Outils de la vue énergie');
  Object.assign(bar.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: '0',
    zIndex: Z_TOOLBAR,
    display: 'none',
    gap: '6px',
    alignItems: 'stretch',
    justifyContent: 'center',
    minHeight: `${TOOLBAR_HEIGHT_PX}px`,
    boxSizing: 'border-box',
    padding: `${TOOLBAR_PADDING_PX}px`,
    paddingBottom: `calc(${TOOLBAR_PADDING_PX}px + env(safe-area-inset-bottom, 0px))`,
    background: 'linear-gradient(#4a4d55, #2b2e35)',
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const card = document.createElement('div');
  card.dataset.forgeNetwork = '';
  card.setAttribute('role', 'status');
  Object.assign(card.style, {
    position: 'fixed',
    // Sous le bandeau de recherche : ne recouvre pas les indicateurs du bas.
    left: '50%',
    top: 'calc(96px + env(safe-area-inset-top, 0px))',
    transform: 'translateX(-50%)',
    zIndex: Z_TOOLBAR,
    width: 'max-content',
    maxWidth: 'min(280px, calc(100vw - 8px))',
    padding: '8px 12px',
    borderRadius: '10px',
    font: '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    whiteSpace: 'pre-line',
    color: '#e8e8e8',
    background: 'rgba(20, 22, 27, 0.9)',
    pointerEvents: 'none',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  let mode: EnergyViewMode | null = null;
  let tile: TileCoord | null = null;
  let shown = '';

  const update = (): void => {
    if (mode === null) return;
    const text = tile === null ? 'Touche un câble ou une machine' : networkText(world, data, power, tile);
    if (text === shown) return;
    shown = text;
    card.textContent = text;
  };

  const modes: Array<{ mode: EnergyViewMode; button: HTMLButtonElement }> = [];
  const setMode = (next: EnergyViewMode | null): void => {
    mode = next;
    for (const m of modes) {
      m.button.setAttribute('aria-pressed', String(m.mode === next));
      m.button.style.background = m.mode === next ? '#ffc54d' : '#f3e3c3';
    }
    const open = next !== null;
    if (!open) tile = null;
    bar.style.display = open ? 'flex' : 'none';
    card.style.display = open ? 'block' : 'none';
    toggle.style.display = open ? 'none' : 'block';
    shown = '';
    onMode(next);
    update();
  };

  const price = data.balance.economy.cableCost;
  for (const [id, label] of [
    ['inspect', 'Voir'],
    ['cable', `Câble\n${price === 0 ? 'gratuit' : `${formatGold(price)} / case`}`],
    ['cableErase', 'Retirer'],
  ] as const) {
    const b = button(label, () => setMode(id));
    b.style.flex = '1 1 0';
    b.style.minHeight = `${TOOL_BUTTON_HEIGHT_PX}px`;
    b.dataset.forgeEnergyMode = id;
    modes.push({ mode: id, button: b });
    bar.appendChild(b);
  }
  const quit = button('Quitter', () => setMode(null));
  quit.style.flex = '1 1 0';
  quit.style.background = '#e8a33d';
  bar.appendChild(quit);

  const toggle = button('', () => setMode('inspect'));
  iconText(toggle, 'energy_view', 'Vue énergie', '⚡ ');
  toggle.style.background = '#e8a33d';
  hud.appendChild(toggle);
  host.appendChild(card);
  host.appendChild(bar);

  return {
    inspect: (next) => {
      tile = { x: next.x, y: next.y };
      update();
    },
    isOpen: () => mode !== null,
    update,
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      toggle.remove();
      card.remove();
      bar.remove();
    },
  };
}
