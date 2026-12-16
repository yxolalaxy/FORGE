/**
 * Fiche d'un splitter : filtre (l'objet choisi part devant, les autres sur les
 * côtés) et rotation. Émet `setSplitterFilter` et `rotate`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { BELT_SPLITTER } from '../core/types';
import type { Command, GameData, WorldState } from '../core/types';
import { TOUCH_TARGET_PX } from './layout';
import { createSheet } from './sheet';

export interface SplitterPanelHandle {
  open(x: number, y: number): void;
  close(): void;
  update(): void;
  destroy(): void;
}

export function initSplitterPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
): SplitterPanelHandle {
  const { panel, button, destroyButtons } = createSheet('Splitter');
  panel.dataset.forgeSplitter = '';
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  let cell: { x: number; y: number } | null = null;
  const LABELS = ['Devant', 'Droite', 'Gauche'];
  const selects = LABELS.map((label, slot) => {
    const select = document.createElement('select');
    Object.assign(select.style, { width: '100%', minHeight: `${TOUCH_TARGET_PX}px`, marginTop: '8px', font: 'inherit' } satisfies Partial<CSSStyleDeclaration>);
    select.dataset.forgeSplitterFilter = String(slot);
    select.setAttribute('aria-label', label);
    const rest = document.createElement('option');
    rest.value = '';
    rest.textContent = `${label} : le reste`;
    select.append(rest);
    for (const it of data.items) {
      const o = document.createElement('option');
      o.value = it.id;
      o.textContent = `${label} : ${it.name}`;
      select.append(o);
    }
    select.onchange = () => {
      if (cell !== null) emit({ type: 'setSplitterFilter', x: cell.x, y: cell.y, slot, item: select.value === '' ? null : select.value });
    };
    return select;
  });
  const rotate = button(() => {
    if (cell !== null) emit({ type: 'rotate', x: cell.x, y: cell.y });
  });
  rotate.textContent = '⟳ Tourner';
  const closeButton = button(() => close());
  closeButton.textContent = 'Fermer';
  panel.append(info, ...selects, rotate, closeButton);
  host.appendChild(panel);

  function close(): void {
    cell = null;
    panel.style.display = 'none';
  }
  const update = (): void => {
    if (cell === null) return;
    const i = cell.y * world.grid.width + cell.x;
    if (world.beltKinds?.[i] !== BELT_SPLITTER) {
      close();
      return;
    }
    const set = world.splitFilters?.[i];
    info.textContent = set === undefined ? 'Splitter : les objets alternent entre les sorties.' : 'Splitter : un objet filtré part par sa sortie, le reste par les sorties « le reste ».';
    selects.forEach((select, slot) => {
      const f = set?.[slot] ?? '';
      if (select.value !== f && document.activeElement !== select) select.value = f;
    });
  };
  return {
    open: (x, y) => {
      cell = { x, y };
      panel.style.display = 'block';
      const i = y * world.grid.width + x;
      selects.forEach((select, slot) => { select.value = world.splitFilters?.[i]?.[slot] ?? ''; });
      update();
    },
    close,
    update,
    destroy: () => {
      destroyButtons();
      panel.remove();
    },
  };
}
